"""Default React + FastAPI application, sharing time guards with the legacy API."""
from contextlib import asynccontextmanager
from datetime import date
from hashlib import sha256
from pathlib import Path
from time import monotonic
from typing import Annotated, Literal

from fastapi import APIRouter, Body, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import SQLAlchemyError

from backend.config import Settings
from backend.db import Database, DatabaseConfigurationError, DatabaseSchemaError
from backend.llm import LLMConfigurationError, LLMError, public_error_details
from backend.schemas import (AnalysisRequest, AnalysisResponse, EventPage, EventRow,
    PricesResponse, QuestionRequest, QuestionResponse, HealthResponse, ModelsResponse,
    FilingsResponse, EvaluationSummary, EvaluationResults)
from backend.services import evaluation
from backend.services.analysis import (EventNotFound, EventNotReady, ask_question,
    load_event, run_analysis, selected_settings, validation_status)
from backend.services.demo import DemoRepository
from backend.services.requests import DuplicateRequest, RequestGate
from backend.temporal import candidate_scope, evidence_reason, temporal_context, filing_window, TemporalDataError

FRONTEND = Path(__file__).resolve().parents[1] / "frontend" / "dist"


def model_options(settings):
    if settings.app_mode == "demo":
        return [{"provider": "demo", "models": ["synthetic-demo"], "configured": True}]
    options = [{"provider": provider, "models": list(dict.fromkeys(filter(None,
        [default] + [name.strip() for name in allowed.split(",")]))), "configured": configured}
        for provider, default, allowed, configured in (
            ("ollama", settings.ollama_model, settings.allowed_ollama_models, bool(settings.ollama_model)),
            ("gemini", settings.gemini_model, settings.allowed_gemini_models,
             bool(settings.gemini_api_key and settings.gemini_model)))]
    return sorted(options, key=lambda option: option["provider"] != settings.llm_provider)


def create_workspace(settings=None, *, database=None, generate_text=None, embed_text=None):
    settings = settings or Settings.from_environment(default_mode="demo")
    if settings.app_mode not in ("demo", "live"):
        raise ValueError("APP_MODE must be demo or live")

    @asynccontextmanager
    async def lifespan(app):
        app.state.database = database
        app.state.configuration_error = False
        if settings.app_mode == "live" and database is None and settings.database_url:
            try:
                app.state.database = Database.from_url(settings)
            except DatabaseConfigurationError:
                app.state.configuration_error = True
        yield
        if database is None and app.state.database is not None:
            app.state.database.engine.dispose()

    app = FastAPI(title="Portfolio Event Agent", version="1.0.0", lifespan=lifespan,
                  docs_url="/docs" if settings.api_docs == "true" else None,
                  openapi_url="/openapi.json" if settings.api_docs == "true" else None,
                  redoc_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=[s.strip() for s in settings.cors_origins.split(",") if s.strip()],
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
    demo = DemoRepository() if settings.app_mode == "demo" else None
    gate = RequestGate()

    def repository():
        if demo:
            return demo
        if app.state.database is None:
            raise HTTPException(503, "Live 데이터베이스 설정을 확인하세요. 데모로 자동 전환하지 않습니다.")
        return app.state.database

    def event_row(event_id, *, ready=False):
        return demo.event(event_id) if demo else load_event(repository(), event_id, ready=ready)

    def request_settings(body):
        provider = body.provider or ("demo" if demo else settings.llm_provider)
        option = next((r for r in model_options(settings) if r["provider"] == provider), None)
        if option is not None and not option["configured"]:
            raise HTTPException(503, "선택한 LLM의 서버 설정이 필요합니다.")
        model = body.model or (option["models"][0] if option and option["models"] else "")
        if option is None or model not in option["models"]:
            raise HTTPException(422, "지원하지 않는 Provider 또는 모델입니다. /models 설정을 확인하세요.")
        if not option["configured"]:
            raise HTTPException(503, "선택한 LLM의 서버 설정이 필요합니다.")
        return selected_settings(settings, provider, model), provider, model

    @app.exception_handler(EventNotFound)
    async def not_found(request, error):
        return JSONResponse(status_code=404, content={"detail": "이벤트를 찾을 수 없습니다."})

    @app.exception_handler(EventNotReady)
    async def not_ready(request, error):
        return JSONResponse(status_code=409, content={"detail": "이벤트 계산이 완료되어야 분석할 수 있습니다."})

    @app.exception_handler(DuplicateRequest)
    async def duplicate(request, error):
        return JSONResponse(status_code=409, content={"detail": "동일한 요청을 처리 중입니다. 완료 후 다시 시도하세요."})

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, error):
        # Pydantic's default error includes user input. Do not echo it.
        return JSONResponse(status_code=422, content={"detail": "입력값의 형식과 길이를 확인하세요."})

    @app.exception_handler(SQLAlchemyError)
    @app.exception_handler(DatabaseSchemaError)
    @app.exception_handler(TemporalDataError)
    async def database_error(request, error):
        return JSONResponse(status_code=503, content={"detail": "DB 조회 또는 컬럼 설정을 확인하세요."})

    @app.exception_handler(LLMConfigurationError)
    async def model_configuration(request, error):
        return JSONResponse(status_code=503, content={"detail": "LLM 및 임베딩 서버 설정을 확인하세요."})

    @app.exception_handler(TimeoutError)
    async def timed_out(request, error):
        return JSONResponse(status_code=504, content={"detail": "분석 요청 시간이 초과되었습니다."})

    @app.exception_handler(LLMError)
    async def model_error(request, error):
        return JSONResponse(status_code=502, content=public_error_details(error, "LLM 응답을 생성하거나 검증하지 못했습니다."))

    api = APIRouter()

    @api.get("/health", response_model=HealthResponse)
    def health():
        status = "not_required" if demo else "not_configured"
        if not demo and app.state.configuration_error:
            status = "configuration_error"
        if not demo and app.state.database is not None:
            try:
                status = "ok" if app.state.database.ping() else "unavailable"
            except SQLAlchemyError:
                status = "unavailable"
        return JSONResponse(status_code=200 if status in ("ok", "not_required") else 503,
            content={"server": "ok", "database": status, "mode": settings.app_mode,
                     "source": "synthetic_fixture" if demo else "database"})

    @api.get("/models", response_model=ModelsResponse)
    def models():
        return {"mode": settings.app_mode, "providers": model_options(settings),
                "embedding": None if demo else "Ollama bge-m3 (1024 dimensions)",
                "notice": "설정 목록이며 연결 성공 여부를 보장하지 않습니다."}

    @api.get("/events", response_model=EventPage)
    def events(ticker: Annotated[str | None, Query(min_length=1, max_length=32)] = None,
               start_date: date | None = None, end_date: date | None = None,
               sort: Literal["date", "ret", "contribution"] = "date", direction: Literal["asc", "desc"] = "desc",
               limit: Annotated[int, Query(ge=1, le=100)] = 20,
               offset: Annotated[int, Query(ge=0)] = 0):
        if start_date and end_date and start_date > end_date:
            raise HTTPException(422, "시작일은 종료일보다 늦을 수 없습니다.")
        return repository().event_page(ticker, start_date, end_date, sort, direction, limit, offset)

    @api.get("/events/{event_id}", response_model=EventRow)
    def event(event_id: str):
        return event_row(event_id)

    @api.get("/events/{event_id}/prices", response_model=PricesResponse)
    def prices(event_id: str):
        if demo:
            return demo.prices(event_id)
        row = event_row(event_id)
        return {"stock": repository().prices(row["ticker"], row["date"]),
                "market": repository().prices("IVV", row["date"]),
                "event_date": row["date"], "source": "database"}

    @api.get("/events/{event_id}/filings", response_model=FilingsResponse)
    def filings(event_id: str):
        row = event_row(event_id)
        start, end = (stamp.isoformat() for stamp in filing_window(row["date"]))
        scope = None if demo else candidate_scope(repository(), row)
        items = demo.filings(event_id) if demo else [
            {"id": f.id, "title": f.title, "url": f.url}
            for f in repository().filing_evidence(scope["eligible_doc_ids"])]
        return {"items": items, "window_start": start, "window_end_exclusive": end,
                "timezone": "America/New_York", "candidate_restricted": True,
                "candidate_integrity": scope, "evidence_reason": "synthetic_fixture" if demo else evidence_reason(scope, items),
                "holding_context": {"status": "synthetic"} if demo else repository().holding_context(row),
                "temporal_context": temporal_context(row, demo.prices(event_id)["stock"] if demo else repository().prices(row["ticker"], row["date"])),
                "questions": [r["question"] for r in demo.data["questions"].get(event_id, [])] if demo else
                    ["다음 분기 매출 전망은?", "영업이익은 얼마였는가?", "배당은 얼마로 결정되었는가?", "자사주 매입 및 주주환원 계획은?"]}

    def metadata(result, started, provider, model):
        if not demo and result.get("evidence"):
            details = repository().filing_metadata(list(dict.fromkeys(
                item["doc_id"] for item in result["evidence"])))
            result = {**result, "evidence": [{**item, **details.get(item["doc_id"], {})}
                                             for item in result["evidence"]]}
        if result.get("event"):
            result = {**result, "holding_context": {"status": "synthetic"} if demo else repository().holding_context(result["event"])}
        return {**result, "execution_mode": settings.app_mode,
                "source": "synthetic_fixture" if demo else "live_analysis",
                "provider": provider, "requested_model": model,
                "elapsed_seconds": round(monotonic() - started, 3),
                "validation_status": validation_status(result),
                "rewritten": any("재작성" in step for step in result.get("trace", []))}

    @api.post("/events/{event_id}/analyze", response_model=AnalysisResponse)
    def analyze(event_id: str, body: AnalysisRequest = Body(default_factory=AnalysisRequest),
                mode: Literal["rag", "baseline"] | None = None):
        if mode is not None:
            if "mode" in body.model_fields_set and body.mode != mode:
                raise HTTPException(422, "본문과 쿼리의 분석 방식이 다릅니다.")
            body = body.model_copy(update={"mode": mode})
        started = monotonic()
        selected, provider, model = request_settings(body)
        event_row(event_id, ready=True)
        with gate.claim((event_id, "analysis", provider, model, body.mode)):
            result = demo.analyze(event_id, body.mode) if demo else run_analysis(repository(), selected,
                event_id, body.mode, generate_text=generate_text, embed_text=embed_text)
        return metadata(result, started, provider, model)

    @api.post("/events/{event_id}/qa", response_model=QuestionResponse)
    def qa(event_id: str, body: QuestionRequest):
        started = monotonic()
        selected, provider, model = request_settings(body)
        event_row(event_id, ready=True)
        digest = sha256(body.question.encode()).hexdigest()
        with gate.claim((event_id, "qa", provider, model, digest)):
            result = demo.ask(event_id, body.question) if demo else ask_question(repository(), selected,
                event_id, body.question, generate_text=generate_text, embed_text=embed_text)
        return metadata(result, started, provider, model)

    @api.get("/evaluation/summary", response_model=EvaluationSummary)
    def evaluation_summary():
        return evaluation.summary()

    @api.get("/evaluation/results", response_model=EvaluationResults)
    def evaluation_results(kind: Literal["analysis", "qa"] = "analysis", system: str | None = None,
                           failures_only: bool = False,
                           limit: Annotated[int, Query(ge=1, le=100)] = 20,
                           offset: Annotated[int, Query(ge=0)] = 0):
        return evaluation.result_page(kind, system, failures_only, limit, offset)

    app.include_router(api, prefix="/api/v1")
    @app.get("/events", response_model=list[EventRow], deprecated=True)
    def legacy_events(ticker: Annotated[str | None, Query(min_length=1, max_length=32)] = None,
                      limit: Annotated[int, Query(ge=1, le=100)] = 20,
                      offset: Annotated[int, Query(ge=0)] = 0):
        return events(ticker=ticker, limit=limit, offset=offset)["items"]

    app.include_router(api, include_in_schema=False)
    if (FRONTEND / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=FRONTEND / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path and path != "evaluation" and not path.startswith(("analysis/", "disclosures/")):
            raise HTTPException(404, "경로를 찾을 수 없습니다.")
        if not (FRONTEND / "index.html").is_file():
            raise HTTPException(503, "React 빌드가 필요합니다. frontend에서 npm run build를 실행하세요.")
        return FileResponse(FRONTEND / "index.html")

    return app


app = create_workspace()
