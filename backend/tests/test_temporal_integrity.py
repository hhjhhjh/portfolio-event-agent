from datetime import date
from unittest.mock import Mock
import json

import pytest

from backend.temporal import analysis_inputs, assess_candidates, filing_window, TemporalDataError
from backend import rag
from backend.analysis import analyze, review_rag
from backend.llm import Generation


def event(**extra):
    return {"id":"2026-06-05:MSFT","ticker":"MSFT","date":date(2026,6,5),
            "holding_weight":.1,"contribution":20,"ret":2,"mkt_ret":1,"abn_ret":1,
            "event_status":"ready","candidate_doc_ids":["0001193125-26-258667"], **extra}


def test_analysis_prices_and_event_allowlist_do_not_mutate_chart_data():
    row=event(ret_d1=999999, future_note="FUTURE_SECRET")
    chart=[{"date":"2026-06-04","value":100},{"date":"2026-06-05","value":102},
           {"date":"2026-06-08","value":987654}]
    safe,prices=analysis_inputs(row,chart)
    assert len(chart)==3 and len(prices)==2
    assert "ret_d1" not in safe and "future_note" not in safe and "candidate_doc_ids" not in safe
    assert row["ret_d1"]==999999
    assert prices[-1]["date"]=="2026-06-05"
    with pytest.raises(TemporalDataError):analysis_inputs(row,[{"date":"unknown","value":1}])


@pytest.mark.parametrize("day,cutoff",[(date(2026,6,5),"2026-06-05T13:30:00+00:00"),
    (date(2026,1,29),"2026-01-29T14:30:00+00:00")])
def test_window_uses_new_york_daylight_saving(day,cutoff):
    from datetime import datetime, timezone
    start,end=filing_window(day)
    assert end.astimezone(timezone.utc)==datetime.fromisoformat(cutoff)
    assert start.hour==0


@pytest.mark.parametrize("accepted,eligible",[("2026-06-05T09:29:59-04:00",True),
    ("2026-06-05T09:30:00-04:00",False),("2026-06-05T10:36:56-04:00",False),
    ("2026-05-29T00:00:00-04:00",True),("2026-05-28T23:59:59-04:00",False),
    (None,False),("2026-06-04T16:00:00",False)])
def test_candidates_obey_exact_boundaries_and_reject_unknown_timezone(accepted,eligible):
    report=assess_candidates(event(),{"0001193125-26-258667":{"ticker":"MSFT","accepted_at":accepted}})
    assert bool(report["eligible_doc_ids"]) is eligible


def test_missing_mismatched_and_invalid_candidates_are_distinct():
    assert assess_candidates(event(candidate_doc_ids=[]),{})["status"]=="no_candidates"
    assert assess_candidates(event(),{})["issues"][0]["reason"]=="missing_filing"
    assert assess_candidates(event(),{"0001193125-26-258667":{"ticker":"OTHER","accepted_at":"2026-06-04T16:00:00-04:00"}})["issues"][0]["reason"]=="ticker_mismatch"
    assert assess_candidates(event(candidate_doc_ids='not-json'),{})["status"]=="invalid_candidates"
    assert assess_candidates(event(candidate_doc_ids=[{"id":"wrong"}]),{})["status"]=="invalid_candidates"


def test_rag_prompt_enforces_its_own_price_boundary():
    prompt=rag.build_prompt(event(ret_d1=999999,future_note="FUTURE_SECRET"),
        [{"date":"2026-06-05","value":102},{"date":"2026-06-08","value":987654}],[])
    assert "102" in prompt and "987654" not in prompt and "ret_d1" not in prompt
    assert "FUTURE_SECRET" not in prompt


def test_baseline_and_reviewer_receive_no_future_prices_or_event_fields():
    chart=[{"date":"2026-06-05","value":102},{"date":"2026-06-08","value":987654}]
    generate=Mock(side_effect=[Generation("관측 수치입니다.","mock"),Generation('{"verdict":"PASS","cause_type":"unknown"}',"mock")])
    result=analyze(event(ret_d1=999999,future_note="FUTURE_SECRET"),chart,[],generate)
    assert len(result["prices"])==2 and len(result["chart_prices"])==2 and len(result["analysis_prices"])==1
    for call in generate.call_args_list:
        assert all(term not in call.args[0] for term in ("987654","ret_d1","FUTURE_SECRET"))
    review=Mock(return_value=Generation('{"verdict":"PASS","reason":""}',"mock"))
    review_rag(event(ret_d1=999999),chart,[],{"summary":"요약","cause_type":"unknown","cited_chunk_ids":[]},review)
    assert all(term not in review.call_args.args[0] for term in ("987654","ret_d1"))


def temporal_database(accepted="2026-06-04T16:00:00-04:00"):
    from copy import deepcopy
    db = Mock()
    row = event(ret_d1=999999, future_note="FUTURE_SECRET")
    db.event.side_effect = lambda _: deepcopy(row)
    db.prices.return_value = [{"date": "2026-06-05", "value": 102}, {"date": "2026-06-08", "value": 987654}]
    db.filing_metadata.return_value = {row["candidate_doc_ids"][0]: {"ticker": "MSFT", "accepted_at": accepted}}
    db.filing_evidence.return_value = []
    db.holding_context.return_value = {"status": "unverified"}
    db.search_chunks.return_value = [{"chunk_id": "chunk", "doc_id": row["candidate_doc_ids"][0],
        "document_key": "8-K", "section_title": "Results", "content": "Revenue was $12.4 billion.",
        "source_url": "https://www.sec.gov/example", "score": .8}]
    return db


def test_graph_sanitizes_draft_review_and_rewrite_while_retaining_chart():
    from backend.graph import run_graph
    db = temporal_database()
    answer = Generation('{"cause_type":"filing","points":[{"text":"매출은 $12.4 billion입니다","cite":1}]}', "mock")
    review = Generation('{"verdict":"FAIL","reason":"확인 필요"}', "mock")
    generate = Mock(side_effect=[answer, review, answer, review])
    result = run_graph(db, Mock(return_value=[1.] + [0.] * 1023), generate, "2026-06-05:MSFT")
    assert generate.call_count == 4
    assert len(result["chart_prices"]) == 2 and len(result["analysis_prices"]) == 1
    assert result["temporal_context"]["post_event_price_count"] == 1
    for call in generate.call_args_list:
        assert all(term not in call.args[0] for term in ("987654", "999999", "ret_d1", "FUTURE_SECRET"))


@pytest.mark.parametrize("mode", ["baseline", "rag", "qa"])
def test_msft_intraday_filing_is_excluded_by_all_service_modes(mode):
    from backend.config import Settings
    from backend.services.analysis import run_analysis, ask_question
    db = temporal_database("2026-06-05T10:36:56-04:00")
    generate = Mock(side_effect=[Generation("가격 변동이 관측됐습니다.", "mock"),
        Generation('{"verdict":"PASS","cause_type":"unknown"}', "mock")])
    embed = Mock()
    if mode == "qa":
        result = ask_question(db, Settings(), "2026-06-05:MSFT", "매출은?", generate_text=generate, embed_text=embed)
    else:
        result = run_analysis(db, Settings(), "2026-06-05:MSFT", mode, generate_text=generate, embed_text=embed)
    assert result["candidate_integrity"]["eligible_doc_ids"] == []
    assert result["candidate_integrity"]["issues"][0]["reason"] == "outside_window"
    db.search_chunks.assert_not_called()
    embed.assert_not_called()
    if mode == "baseline":
        db.filing_evidence.assert_called_once_with([])
    else:
        generate.assert_not_called()


@pytest.mark.parametrize("mode", ["baseline", "rag", "qa", "rag7d"])
def test_cli_uses_shared_guards_and_rag7d_keeps_its_separate_candidate_rule(monkeypatch, mode):
    from backend import rag_local
    from backend.config import Settings
    db = temporal_database("2026-06-05T10:36:56-04:00")
    monkeypatch.setattr(rag_local, "_backend", lambda: (Settings(), db))
    text = ('{"cause_type":"filing","points":[{"text":"매출은 $12.4 billion입니다","cite":1}]}'
            if mode == "rag7d" else "관측 수치입니다.")
    generate = Mock(side_effect=[Generation(text, "mock"), Generation('{"verdict":"PASS","cause_type":"unknown","reason":""}', "mock")])
    monkeypatch.setattr(rag_local, "generate", generate)
    monkeypatch.setattr(rag_local, "embed", Mock(return_value=[1.] + [0.] * 1023))
    result = rag_local.ask("2026-06-05:MSFT", "매출은?") if mode == "qa" else rag_local.run("2026-06-05:MSFT", mode=mode)
    if mode == "rag7d":
        db.search_chunks.assert_called_once()  # SQL still enforces the seven-day time window.
        db.filing_metadata.assert_not_called()
    else:
        assert result["candidate_integrity"]["eligible_doc_ids"] == []
    for call in generate.call_args_list:
        assert all(term not in call.args[1] for term in ("987654", "ret_d1", "FUTURE_SECRET"))


def test_versioned_and_legacy_http_expose_chart_and_strict_candidate_status():
    from fastapi.testclient import TestClient
    from backend.config import Settings
    from backend.web import create_workspace
    from backend.main import create_app, get_embed, get_generate
    db = temporal_database("2026-06-05T10:36:56-04:00")
    generate, embed = Mock(), Mock()
    with TestClient(create_workspace(Settings(app_mode="live"), database=db, generate_text=generate, embed_text=embed)) as client:
        result = client.post("/api/v1/events/2026-06-05:MSFT/analyze", json={}).json()
        assert result["evidence_reason"] == "ineligible_filings"
        assert len(result["prices"]) == 2 and len(result["analysis_prices"]) == 1
        assert client.get("/api/v1/events/2026-06-05:MSFT/filings").json()["items"] == []
    app = create_app(Settings(), database=db)
    app.dependency_overrides[get_embed] = lambda: embed
    app.dependency_overrides[get_generate] = lambda: generate
    with TestClient(app) as client:
        result = client.post("/events/2026-06-05:MSFT/analyze").json()
        assert result["candidate_integrity"]["eligible_doc_ids"] == []
    generate.assert_not_called()
    embed.assert_not_called()


@pytest.mark.parametrize("metrics", [{"ret": 2, "mkt_ret": 1.5, "abn_ret": .5}, {"ret": 2, "mkt_ret": 1, "abn_ret": 1}])
def test_abstention_does_not_claim_missing_or_unretrieved_filings_do_not_exist(metrics):
    summary = rag.no_evidence_result(event(**metrics))["summary"]
    assert "공시가 없습니다" not in summary and "공시(8-K)가 없어" not in summary
    assert "누락" in summary and "확인하지 못했습니다" in summary


@pytest.mark.parametrize("accession,filed,status", [("0001193125-25-278769", "2025-11-13", "verified_before_event"), ("unknown", "2025-11-13", "unverified_same_day"), ("unknown", "2025-11-12", "filed_date_only")])
def test_holdings_uses_verified_acceptance_and_keeps_unknown_same_day_unverified(accession, filed, status):
    from sqlalchemy import create_engine
    from backend.config import Settings
    from backend.db import Database
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE holdings (ticker TEXT, quarter TEXT, period DATE, filed DATE, accession TEXT, weight FLOAT)")
        connection.exec_driver_sql("INSERT INTO holdings VALUES (?, ?, ?, ?, ?, ?)", [("GOOGL", "2025Q3", "2025-09-30", filed, accession, .02), ("GOOG", "2025Q3", "2025-09-30", filed, accession, .03)])
    try:
        result = Database(engine, Settings(database_schema=None)).holding_context({"date": "2025-11-13", "ticker": "GOOGL", "quarter": "2025Q3", "holding_weight": .05})
        assert result["status"] == status
        assert result["weight_basis"] == "alphabet_combined"
        assert bool(result["accepted_at"]) == (accession != "unknown")
    finally:
        engine.dispose()
