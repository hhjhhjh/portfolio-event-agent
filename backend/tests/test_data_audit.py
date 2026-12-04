import csv
import hashlib
import json

import pytest

from scripts.audit_data import REQUIRED, audit


@pytest.fixture
def exports(tmp_path):
    rows = {name: [] for name in REQUIRED}
    rows["holdings"] = [{"accession": "unknown", "quarter": "2026Q1", "period": "2026-03-31", "filed": "2026-05-01", "ticker": "MSFT", "weight": ".1"}]
    rows["events"] = [{"event_id": "2026-06-05:MSFT", "ticker": "MSFT", "reaction_date": "2026-06-05", "quarter": "2026Q1", "weight": ".1", "ret": ".02", "contrib_bp": "20", "candidate_doc_ids": '["late", "missing"]', "event_status": "ready"}]
    rows["filings"] = [{"doc_id": "late", "ticker": "MSFT", "accepted_et": "2026-06-05T10:36:56-04:00"}]
    rows["prices"] = [{"ticker": "MSFT", "date": "2026-06-04", "adj_close": "100"}, {"ticker": "MSFT", "date": "2026-06-05", "adj_close": "102"}]
    rows["text_chunks"] = [{"chunk_id": "c", "doc_id": "late", "embedding": "[0.1,0.2]"}]
    rows["labels"] = [{"event_id": "2026-06-05:MSFT", "cause_doc_id": "late"}]
    for name, items in rows.items():
        with (tmp_path / f"{name}_rows.csv").open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=sorted(REQUIRED[name]))
            writer.writeheader()
            writer.writerows(items)
    return tmp_path


def test_audit_derives_counts_checks_timing_and_leaves_inputs_unchanged(exports):
    before = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in exports.iterdir()}
    report = audit(exports)
    assert report["row_counts"]["events"] == 1
    assert report["total_rows"] == 7
    assert report["candidate_connections"] == {"eligible": 0, "outside_window": 1, "missing_filing": 1}
    assert report["holdings_checks"]["weights_matched"] == 1
    assert report["holdings_checks"]["contributions_matched"] == 1
    assert report["embeddings"]["text_chunks"]["dimensions"] == {"2": 1}
    assert "[0.1,0.2]" not in json.dumps(report)
    assert before == {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in exports.iterdir()}
    assert report == audit(exports)


def test_audit_fails_on_missing_export_or_required_column(exports):
    path = exports / "filings_rows.csv"
    path.write_text("doc_id,ticker\nlate,MSFT\n")
    with pytest.raises(ValueError, match="accepted_et"):
        audit(exports)
    path.unlink()
    with pytest.raises(FileNotFoundError):
        audit(exports)


def test_audit_reports_unknown_same_day_13f_and_weight_mismatch(exports):
    path = exports / "holdings_rows.csv"
    path.write_text(path.read_text().replace("2026-05-01", "2026-06-05").replace(",.1\n", ",.2\n"))
    report = audit(exports)
    assert report["same_filed_day_events"][0]["status"] == "unverified"
    assert report["same_filed_day_events"][0]["accepted_at"] is None
    assert report["weight_issues"]
