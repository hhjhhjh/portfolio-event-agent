"""Workspace contracts and preservation checks for the imported pipeline."""
from copy import deepcopy
from datetime import date
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from backend.config import Settings
from backend.web import create_workspace


@pytest.fixture
def demo():
    with TestClient(create_workspace(Settings(app_mode="demo"))) as client:
        yield client


def test_demo_never_constructs_external_dependencies(demo, monkeypatch):
    monkeypatch.setattr("backend.db.Database.from_url", Mock(side_effect=AssertionError("DB")))
    monkeypatch.setattr("backend.llm.generate", Mock(side_effect=AssertionError("LLM")))
    monkeypatch.setattr("backend.llm.embed", Mock(side_effect=AssertionError("embedding")))
    assert demo.get("/api/v1/health").json()["mode"] == "demo"
    rows = demo.get("/api/v1/events").json()
    assert rows["total"] >= 3
    event_id = rows["items"][0]["id"]
    assert demo.get(f"/api/v1/events/{event_id}").status_code == 200
    assert demo.get(f"/api/v1/events/{event_id}/prices").status_code == 200
    assert demo.get(f"/api/v1/events/{event_id}/filings").status_code == 200
    for mode in ("rag", "baseline"):
        result = demo.post(f"/api/v1/events/{event_id}/analyze", json={"mode": mode}).json()
        assert result["source"] == "synthetic_fixture"
        assert result["execution_mode"] == "demo"
    answer = demo.post(f"/api/v1/events/{event_id}/qa", json={"question": "범위 밖의 질문"}).json()
    assert answer["answerable"] is False
    assert answer["supported"] is False


def test_filters_pagination_and_missing_values(demo):
    rows = demo.get("/api/v1/events?limit=1&sort=ret").json()
    assert len(rows["items"]) == 1
    assert rows["total"] >= 3
    assert demo.get("/api/v1/events?start_date=2026-12-31").json()["total"] == 0
    assert demo.get("/api/v1/events?start_date=2026-12-31").json()["dataset_start_date"] == "2026-09-02"
    assert demo.get("/api/v1/events?limit=101").status_code == 422
    assert demo.get("/api/v1/events?start_date=2026-12-31&end_date=2026-01-01").status_code == 422
    assert demo.get("/api/v1/events/not-found").status_code == 404


def test_models_inputs_and_failures(demo):
    event_id = demo.get("/api/v1/events").json()["items"][0]["id"]
    assert demo.post(f"/api/v1/events/{event_id}/analyze", json={"provider": "invalid"}).status_code == 422
    assert demo.post(f"/api/v1/events/{event_id}/analyze", json={"model": "unknown"}).status_code == 422
    for question in ("", " ", "x" * 301):
        assert demo.post(f"/api/v1/events/{event_id}/qa", json={"question": question}).status_code == 422


def test_evaluation_is_derived_from_archived_csv(demo):
    data = demo.get("/api/v1/evaluation/summary").json()
    assert data["events"] == 76
    baseline = next(r for r in data["systems"] if r["system"] == "baseline+gemini-3.5-flash-lite")
    rag = next(r for r in data["systems"] if r["system"] == "rag+gemini-3.5-flash-lite")
    assert baseline["specificity_n"] == 35
    assert baseline["filing_numbers_mean"] == pytest.approx(0.31, abs=0.005)
    assert rag["specificity_n"] == 36
    assert rag["num_matched"] == rag["num_total"] == 145
    assert data["qa"][0]["answered"] == 12
    assert data["qa"][0]["answerable"] == 24
    assert data["qa"][0]["correct_abstentions"] == 18
    assert demo.get("/api/v1/evaluation/results?failures_only=true").json()["total"] > 0


def test_live_does_not_fall_back_to_demo():
    with TestClient(create_workspace(Settings(app_mode="live"))) as client:
        assert client.get("/api/v1/health").status_code == 503
        assert client.get("/api/v1/events").status_code == 503


def test_live_analysis_uses_graph_and_request_scoped_settings():
    db = Mock()
    db.holding_context.return_value = {"status": "unverified"}
    event = {"id": "event", "ticker": "ABC", "date": date(2026, 1, 29), "event_status": "ready",
             "candidate_doc_ids": [], "holding_weight": .1, "contribution": 2, "contrib_bp": 2,
             "ret": 1, "mkt_ret": None, "abn_ret": None}
    db.event.side_effect = lambda _: deepcopy(event)
    db.prices.return_value = []
    db.search_chunks.return_value = []
    db.filing_evidence.return_value = []
    db.filing_metadata.return_value = {}
    generate, embed = Mock(), Mock(return_value=[1.] + [0.] * 1023)
    with TestClient(create_workspace(Settings(app_mode="live"), database=db,
                                     generate_text=generate, embed_text=embed)) as client:
        result = client.post("/api/v1/events/event/analyze", json={"mode": "rag"})
        assert result.status_code == 200
        assert "모델을 부르지 않고 보류" in " ".join(result.json()["trace"])
        assert result.json()["validation_status"] == "insufficient"
        generate.assert_not_called()
        db.search_chunks.assert_not_called()
        embed.assert_not_called()


def test_duplicate_inflight_request_is_rejected_and_lock_is_released():
    from backend.services.requests import RequestGate, DuplicateRequest
    gate = RequestGate()
    with gate.claim("same"):
        with pytest.raises(DuplicateRequest):
            with gate.claim("same"):
                pass
    with gate.claim("same"):
        pass


def live_database():
    db = Mock()
    db.holding_context.return_value = {"status": "unverified"}
    row = {"id": "event", "ticker": "ABC", "date": date(2026, 1, 29), "event_status": "ready",
           "candidate_doc_ids": ["doc"], "holding_weight": .062489, "contribution": 54.6,
           "contrib_bp": 54.6, "ret": 8.7379, "mkt_ret": .6626, "abn_ret": 8.0753}
    db.event.side_effect = lambda _: deepcopy(row)
    db.prices.return_value = []
    db.filing_evidence.return_value = []
    db.filing_metadata.return_value = {"doc": {"ticker": "ABC", "title": "ABC results", "accepted_at": "2026-01-28T16:00:00-05:00", "filing_type": "8-K"}}
    db.search_chunks.return_value = [{"chunk_id": "chunk", "doc_id": "doc", "document_key": "8-K",
        "section_title": "Results", "content": "Quarterly revenue was $12.4 billion.",
        "source_url": "https://www.sec.gov/example", "score": .8}]
    return db, row


def test_live_qa_reuses_actual_parser_and_candidate_window():
    from backend.llm import Generation
    db, row = live_database()
    generate = Mock(return_value=Generation('{"answerable":true,"points":[{"text":"매출은 $12.4 billion입니다","cite":1}]}', "mock"))
    embed = Mock(return_value=[1.] + [0.] * 1023)
    with TestClient(create_workspace(Settings(), database=db, generate_text=generate, embed_text=embed)) as client:
        result = client.post("/api/v1/events/event/qa", json={"question": "매출은?"})
        assert result.status_code == 200
        assert result.json()["answerable"] is True
        assert result.json()["number_check"] == {"total": 1, "matched": 1}
        assert result.json()["evidence"][0]["cited"] is True
        assert result.json()["evidence"][0]["accepted_at"] == "2026-01-28T16:00:00-05:00"
        db.search_chunks.assert_called_once_with("ABC", row["date"], embed.return_value, 30)
        scope = client.get("/api/v1/events/event/filings").json()
        assert scope["window_start"] == "2026-01-22T00:00:00-05:00"
        assert scope["window_end_exclusive"] == "2026-01-29T09:30:00-05:00"


def test_live_failed_review_is_exposed_after_one_rewrite():
    from backend.llm import Generation
    db, row = live_database()
    answer = Generation('{"cause_type":"filing","points":[{"text":"매출은 $12.4 billion입니다","cite":1}]}', "mock")
    review = Generation('{"verdict":"FAIL","reason":"추가 검토 필요"}', "mock")
    generate = Mock(side_effect=[answer, review, answer, review])
    with TestClient(create_workspace(Settings(), database=db, generate_text=generate,
        embed_text=Mock(return_value=[1.] + [0.] * 1023))) as client:
        result = client.post("/api/v1/events/event/analyze", json={"mode": "rag"})
        assert result.status_code == 200
        assert result.json()["review"]["verdict"] == "FAIL"
        assert result.json()["validation_status"] == "fail"
        assert result.json()["rewritten"] is True
        assert generate.call_count == 4


@pytest.mark.parametrize("error,status", [(TimeoutError("sensitive input"), 504)])
def test_live_timeout_is_sanitized(error, status):
    db, _ = live_database()
    with TestClient(create_workspace(Settings(), database=db, generate_text=Mock(),
        embed_text=Mock(side_effect=error))) as client:
        result = client.post("/api/v1/events/event/analyze", json={})
        assert result.status_code == status
        assert "sensitive input" not in result.text


@pytest.mark.parametrize("upstream_status", [429, 503, 400, 403])
def test_live_provider_failure_exposes_safe_status_and_actionable_message(upstream_status):
    from backend.llm import LLMError
    db, _ = live_database()
    error = LLMError("private upstream payload", provider="gemini", upstream_status=upstream_status)
    with TestClient(create_workspace(Settings(), database=db, generate_text=Mock(side_effect=error),
        embed_text=Mock(return_value=[1.] + [0.] * 1023))) as client:
        result = client.post("/api/v1/events/event/analyze", json={})
        assert result.status_code == 502
        body = result.json()
        assert body["provider"] == "gemini" and body["upstream_status"] == upstream_status
        assert "private upstream payload" not in result.text
        assert "Gemini" in body["detail"]


def test_request_model_selection_never_mutates_shared_settings():
    from backend.services.analysis import selected_settings
    original = Settings(llm_provider="ollama", ollama_model="local", gemini_model="cloud")
    request = selected_settings(original, "gemini", "different")
    assert request.llm_provider == "gemini"
    assert request.gemini_model == "different"
    assert original.llm_provider == "ollama"
    assert original.gemini_model == "cloud"


def test_model_defaults_and_unmeasured_reviews_are_preserved(demo):
    from backend.web import model_options
    settings = Settings(llm_provider="gemini", gemini_model="z-default", gemini_api_key="test-placeholder",
                        allowed_gemini_models=" a-allowed, z-default ")
    options = model_options(settings)
    assert options[0]["provider"] == "gemini"
    assert options[0]["models"] == ["z-default", "a-allowed"]
    summary = demo.get("/api/v1/evaluation/summary").json()
    assert next(r for r in summary["systems"] if r["system"].startswith("baseline+"))["review_fail"] is None
    assert next(r for r in summary["systems"] if r["system"] == "rag7d_gate+gemini-3.5-flash-lite")["citations"] == 44


def test_legacy_root_events_and_query_mode_are_compatible(demo):
    rows = demo.get("/events").json()
    assert isinstance(rows, list)
    result = demo.post(f"/events/{rows[0]['id']}/analyze?mode=baseline")
    assert result.status_code == 200
    assert result.json()["mode"] == "baseline"
    assert demo.post(f"/api/v1/events/{rows[0]['id']}/analyze?mode=baseline", json={"mode": "rag"}).status_code == 422


def test_demo_startup_ignores_configured_external_services(monkeypatch):
    for target in ("backend.db.Database.from_url", "backend.llm.generate", "backend.llm.embed"):
        monkeypatch.setattr(target, Mock(side_effect=AssertionError("External service called")))
    with TestClient(create_workspace(Settings(app_mode="demo", database_url="must-not-be-opened"))) as client:
        rows = client.get("/api/v1/events").json()["items"]
        assert client.post(f"/api/v1/events/{rows[0]['id']}/analyze", json={}).status_code == 200


def test_preserved_pipeline_and_evaluation_files_match_import_manifest():
    import hashlib
    import json
    from pathlib import Path
    root = Path(__file__).resolve().parents[2]
    manifest = json.loads((root / "docs/original/source-manifest.json").read_text())
    unchanged = ["backend/import_v2.py", "backend/vectors.py", "frontend/app.py"]
    unchanged += [name for name in manifest["files"] if name.startswith(("eval/", "dev_data/", "backend/sql/"))]
    for name in unchanged:
        assert hashlib.sha256((root / name).read_bytes()).hexdigest() == manifest["files"][name], name


def test_filing_metadata_reads_available_acceptance_timestamp_from_database():
    import json
    from sqlalchemy import create_engine
    from backend.db import Database
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE filings (doc_id TEXT, title TEXT, url TEXT, accepted_et DATETIME, form_type TEXT)")
        connection.exec_driver_sql("INSERT INTO filings VALUES (?, ?, ?, ?, ?)",
            ("doc", "8-K", "https://www.sec.gov/example", "2026-01-28T16:00:00-05:00", "8-K"))
    settings = Settings(database_schema=None, database_columns=json.dumps({
        "filings": {"id": "doc_id", "title": "title", "url": "url"}}))
    try:
        data = Database(engine, settings).filing_metadata(["doc"])
        assert data["doc"]["accepted_at"] == "2026-01-28T16:00:00-05:00"
        assert data["doc"]["filing_type"] == "8-K"
    finally:
        engine.dispose()
