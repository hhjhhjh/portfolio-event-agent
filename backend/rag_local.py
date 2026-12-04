"""서버를 켜지 않고 분석 한 건을 돌리는 실행기. 화면(frontend/app.py)과 평가(eval/)가 같이 쓴다.

서버(main.py 의 analyze_event)와 같은 순서로 같은 함수를 부른다. 다른 점은 모델을 호출할 때마다 고를 수 있다는 것뿐이다.
    python -m backend.rag_local 2026-08-27:NVDA
    python -m backend.rag_local 2026-08-27:NVDA gemini gemini-flash-latest
    python -m backend.rag_local 2026-08-27:NVDA ollama qwen2.5:7b baseline
    python -m backend.rag_local --gemini-models
"""
import json
import sys
from dataclasses import replace
from functools import lru_cache, partial

from backend import rag
from backend.analysis import analyze, analyze_rag
from backend.config import Settings
from backend.db import Database
from backend.llm import embed, generate


@lru_cache(maxsize=1)
def _backend() -> tuple[Settings, Database]:
    settings = Settings.from_environment()
    return settings, Database.from_url(settings)


def list_gemini_models(settings: Settings) -> list[str]:
    """지금 API 키로 쓸 수 있는 Gemini 모델 이름 목록 (글 생성이 되는 것만). 키가 없으면 빈 목록"""
    if not settings.gemini_api_key:
        return []
    from google import genai
    with genai.Client(vertexai=False, api_key=settings.gemini_api_key) as client:
        names = []
        for model in client.models.list():
            actions = getattr(model, "supported_actions", None) or []
            name = (model.name or "").removeprefix("models/")
            if "generateContent" in actions and "gemini" in name and not any(x in name for x in ("embedding", "tts", "image", "audio", "live")):
                names.append(name)
    return sorted(names)


def run(event_id: str, provider: str | None = None, model: str | None = None, mode: str = "rag") -> dict:
    """Shared live analysis; rag7d preserves historical evaluation conditions."""
    from backend.services.analysis import run_analysis, selected_settings
    settings, db = _backend()
    settings = selected_settings(settings, provider, model)
    return run_analysis(db, settings, event_id, mode,
                        generate_text=partial(generate, settings), embed_text=partial(embed, settings=settings))


def ask(event_id: str, question: str, provider: str | None = None, model: str | None = None) -> dict:
    """Independent disclosure question; history is never passed to the model."""
    from backend.services.analysis import ask_question, selected_settings
    settings, db = _backend()
    settings = selected_settings(settings, provider, model)
    return ask_question(db, settings, event_id, question,
                        generate_text=partial(generate, settings), embed_text=partial(embed, settings=settings))


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("사용법: python -m backend.rag_local <event_id> [ollama|gemini] [모델 이름] [rag|baseline]\n"
                         "       python -m backend.rag_local --gemini-models      (쓸 수 있는 Gemini 모델 목록)")
    if sys.argv[1] == "--gemini-models":
        names = list_gemini_models(Settings.from_environment())
        print("\n".join(names) if names else "backend/.env 에 GEMINI_API_KEY 가 없습니다.")
        return
    if len(sys.argv) > 2 and sys.argv[2] == "--ask":          # python -m backend.rag_local <event_id> --ask "질문" [ollama|gemini] [모델]
        answer = ask(sys.argv[1], sys.argv[3], *sys.argv[4:6])
        print("\n[질문]", answer["question"], "\n\n[답변]\n" + answer["answer"], "\n\n[모델]", answer["model"], "| 수치 대조", answer["number_check"])
        for n, item in enumerate(answer["evidence"], 1):
            print(f"  [{n}] {'인용' if item['cited'] else '    '} {item['score']:.3f} | {item['document_key']} | {item['section_title'][:40]}")
        return
    result = run(sys.argv[1], *sys.argv[2:5])
    event = result["event"]
    print("\n[사건]", event["id"], "| 방식:", result["mode"], "| 질문:", result.get("query", "-"))
    for line in rag.event_facts(event): print("  ", line)
    print("\n[원인 유형]", result["cause_type"], "| 근거 상태:", result["evidence_status"], "| 모델:", result["model"])
    print("\n[브리핑]\n" + result["analysis"])
    if result.get("trace"): print("\n[실행 경로]\n  " + "\n  → ".join(result["trace"]))
    review = result.get("review") or {}
    if review: print("\n[검토]", review.get("verdict"), review.get("reason") or "")
    check = result.get("number_check") or {}
    if check.get("total"): print(f"\n[수치 대조] 브리핑의 숫자 {check['total']}개 중 {check['matched']}개가 인용 조각·사건 수치와 일치")
    print("\n[근거 조각]")
    for n, item in enumerate(result["evidence"], 1):
        mark = "인용" if item["cited"] else "    "
        print(f"  [{n}] {mark} {item['score']:.3f} | {item['document_key']} | {item['section_title'][:40]}")
        print("        " + item["excerpt"][:160].replace("\n", " "))
    print("\n" + json.dumps({k: result[k] for k in ("mode", "cause_type", "evidence_status", "model")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
