"""One implementation for live HTTP and CLI analysis; no environment mutation."""
from dataclasses import replace
from functools import partial

from backend import rag
from backend.analysis import analyze, analyze_rag
from backend.llm import generate, embed


class EventNotFound(Exception):
    pass


class EventNotReady(Exception):
    pass


def load_event(db, event_id, *, ready=False):
    row = db.event(event_id)
    if row is None:
        raise EventNotFound
    row = dict(row)
    if ready and row["event_status"] != "ready":
        raise EventNotReady
    return row


def selected_settings(settings, provider=None, model=None):
    provider = provider or settings.llm_provider
    return replace(settings, llm_provider=provider, **(
        {"gemini_model" if provider == "gemini" else "ollama_model": model} if model else {}))


def run_analysis(db, settings, event_id, mode="rag", *, generate_text=None, embed_text=None):
    load_event(db, event_id, ready=True)
    generate_text = generate_text or partial(generate, settings)
    embed_text = embed_text or partial(embed, settings=settings)
    if mode == "rag":
        from backend.graph import run_graph
        return run_graph(db, embed_text, generate_text, event_id)
    event = load_event(db, event_id, ready=True)
    candidate_ids = event.pop("candidate_doc_ids")
    prices = db.prices(event["ticker"], event["date"])
    if mode == "baseline":
        result = analyze(event, prices, db.filing_evidence(candidate_ids), generate_text)
        return {**result, "review": {"verdict": "PASS", "reason": ""}}
    if mode != "rag7d":
        raise ValueError("Unsupported analysis mode")
    # Historical evaluation path: no candidate restriction and no graph rewrite.
    query = rag.build_query(event)
    chunks = db.search_chunks(event["ticker"], event["date"], embed_text(query), rag.TOP_K)
    filings = db.filing_evidence(list(dict.fromkeys(c["doc_id"] for c in chunks)))
    return {**analyze_rag(event, prices, chunks, filings, generate_text, rag), "query": query}


def ask_question(db, settings, event_id, question, *, generate_text=None, embed_text=None):
    event = load_event(db, event_id, ready=True)
    generate_text = generate_text or partial(generate, settings)
    embed_text = embed_text or partial(embed, settings=settings)
    candidate_ids = event.pop("candidate_doc_ids")
    chunks = rag.select_chunks(db.search_chunks(event["ticker"], event["date"],
        embed_text(f"{event['ticker']} {question}"), rag.SEARCH_K), candidate_ids)
    if not chunks:
        return {"question": question, "answerable": False, "model": None, "evidence": [],
                "number_check": {"total": 0, "matched": 0},
                "answer": "이 사건에는 급변일 개장 전에 새로 접수된 공시가 없어 답할 근거가 없습니다."}
    prompt = rag.build_qa_prompt(event, question, chunks)
    draft = generate_text(prompt, schema=rag.QA_SCHEMA)
    parsed = rag.parse_qa(draft.text, chunks, event)
    if parsed["dropped"]:
        note = ("\n\n[다시 작성] 이전 답의 숫자가 인용한 발췌와 달랐습니다: " + " / ".join(parsed["dropped_texts"])[:400]
                + "\n금액은 발췌에 적힌 표기 그대로 옮기고, 그 숫자가 실제로 적힌 발췌 번호를 cite에 쓰세요.\n")
        draft = generate_text(prompt + note, schema=rag.QA_SCHEMA)
        retried = rag.parse_qa(draft.text, chunks, event)
        if retried["answerable"] or not parsed["answerable"]:
            parsed = retried
    cited = set(parsed["cited_chunk_ids"])
    return {"question": question, "answerable": parsed["answerable"], "answer": parsed["answer"], "model": draft.model,
            "number_check": parsed["number_check"], "dropped": parsed["dropped"],
            "dropped_texts": parsed.get("dropped_texts", []),
            "evidence": [{"chunk_id": c["chunk_id"], "doc_id": c["doc_id"], "document_key": c["document_key"],
                          "section_title": c["section_title"], "excerpt": rag.excerpt(c, 600), "source_url": c["source_url"],
                          "score": c["score"], "cited": c["chunk_id"] in cited} for c in chunks]}


def validation_status(result):
    if result.get("evidence_status") == "insufficient" or result.get("answerable") is False:
        return "insufficient"
    check = result.get("number_check")
    if (result.get("review") or {}).get("verdict") == "FAIL" or (check and check["matched"] < check["total"]):
        return "fail"
    if (result.get("review") or {}).get("verdict") == "PASS":
        return "pass"
    return "no_numbers" if check is not None and check["total"] == 0 else "unavailable"
