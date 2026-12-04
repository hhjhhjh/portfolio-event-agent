"""Read seven local CSV exports and emit aggregates, hashes and integrity findings.

No network, database connection, ingestion or export copying is performed.
Usage: python scripts/audit_data.py /path/to/exports --output /tmp/audit.json
"""
import argparse
import csv
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.sec_metadata import verification_metadata
from backend.temporal import assess_candidates, accepted_time, filing_window

TABLES = ("holdings", "events", "filings", "prices", "text_chunks", "table_chunks", "labels")
REQUIRED = {
    "holdings": {"accession", "quarter", "period", "filed", "ticker", "weight"},
    "events": {"event_id", "ticker", "reaction_date", "quarter", "weight", "ret", "contrib_bp", "candidate_doc_ids", "event_status"},
    "filings": {"doc_id", "ticker", "accepted_et"},
    "prices": {"ticker", "date", "adj_close"},
    "text_chunks": {"chunk_id", "doc_id", "embedding"},
    "table_chunks": {"chunk_id", "doc_id", "embedding"},
    "labels": {"event_id", "cause_doc_id"},
}


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def duplicate_count(rows, keys):
    return sum(n - 1 for n in Counter(tuple(r[k] for k in keys) for r in rows).values() if n > 1)


def number(value):
    return float(value) if value not in (None, "", "null") else None


def audit(directory):
    csv.field_size_limit(sys.maxsize)
    paths = {name: Path(directory) / f"{name}_rows.csv" for name in TABLES}
    before = {name: digest(path) for name, path in paths.items()}
    tables = {}
    for name, path in paths.items():
        with path.open(newline="", encoding="utf-8-sig") as stream:
            reader = csv.DictReader(stream)
            missing = REQUIRED[name] - set(reader.fieldnames or [])
            if missing:
                raise ValueError(f"{name}: missing required columns: {', '.join(sorted(missing))}")
            tables[name] = list(reader)
    events, holdings, prices = (tables[n] for n in ("events", "holdings", "prices"))
    filings = {r["doc_id"]: {"ticker": r["ticker"], "accepted_at": r["accepted_et"]} for r in tables["filings"]}
    verified = verification_metadata()
    connections = Counter()
    candidate_issues = []
    event_scopes = Counter()
    candidate_total = 0
    for row in events:
        event = {"ticker": row["ticker"], "date": row["reaction_date"], "candidate_doc_ids": row["candidate_doc_ids"]}
        scope = assess_candidates(event, filings)
        event_scopes[scope["status"]] += 1
        candidate_total += scope["candidate_count"]
        connections["eligible"] += len(scope["eligible_doc_ids"])
        for issue in scope["issues"]:
            connections[issue["reason"]] += 1
            record = {"event_id": row["event_id"], **issue}
            public = verified["missing_candidates"].get(issue["doc_id"])
            if issue["reason"] == "missing_filing" and public:
                secondary = assess_candidates({**event, "candidate_doc_ids": [issue["doc_id"]]}, {issue["doc_id"]: public})
                eligible = bool(secondary["eligible_doc_ids"])
                record["sec_check"] = {**public, "time_eligible": eligible,
                    "disposition": "additional_investigation" if eligible else "outside_window"}
            candidate_issues.append(record)

    quarters = {}
    by_quarter = defaultdict(list)
    for row in holdings:
        by_quarter[row["quarter"]].append(row)
    for quarter, rows in sorted(by_quarter.items()):
        accession = sorted({r["accession"] for r in rows})
        quarters[quarter] = {"rows": len(rows), "periods": sorted({r["period"] for r in rows}),
            "filed_dates": sorted({r["filed"] for r in rows}), "accessions": accession,
            "sec_acceptance": [{"accession": a, **verified["holdings"].get(a, {"status": "unverified"})} for a in accession]}

    price_series = defaultdict(dict)
    for row in prices:
        price_series[row["ticker"]][row["date"]] = number(row["adj_close"])
    daily_returns = {}
    for ticker, series in price_series.items():
        days = sorted(series)
        for previous, day in zip(days, days[1:]):
            if series[previous] and series[day] is not None:
                daily_returns[ticker, day] = series[day] / series[previous] - 1
    checks = Counter()
    weight_issues, contribution_issues, same_day, quarter_issues = [], [], [], []
    for event in events:
        if event["event_status"] != "ready":
            checks["not_ready"] += 1
            continue
        day, ticker = event["reaction_date"], event["ticker"]
        rows = by_quarter.get(event["quarter"], [])
        applicable = [q for q, rs in by_quarter.items() if all(r["filed"] <= day for r in rs)]
        latest = max(applicable, key=lambda q: max(r["filed"] for r in by_quarter[q])) if applicable else None
        if latest != event["quarter"]:
            quarter_issues.append({"event_id": event["event_id"], "selected": event["quarter"], "latest_filed": latest})
        classes = {"GOOG", "GOOGL"} if ticker == "GOOGL" else {ticker}
        selected = [r for r in rows if r["ticker"] in classes]
        expected = sum(number(r["weight"]) or 0 for r in selected)
        weight = number(event["weight"])
        if selected and weight is not None and abs(expected - weight) <= 1e-6:
            checks["weights_matched"] += 1
        else:
            weight_issues.append({"event_id": event["event_id"], "recorded": weight, "recomputed": expected})
        if ticker == "GOOGL":
            checks["alphabet_combined_events"] += 1
        available = selected and all((r["ticker"], day) in daily_returns for r in selected)
        expected_bp = sum((number(r["weight"]) or 0) * daily_returns[r["ticker"], day] * 10000 for r in selected) if available else None
        contribution = number(event["contrib_bp"])
        if expected_bp is None or contribution is None:
            checks["contributions_unverified"] += 1
        elif abs(expected_bp - contribution) <= .011:
            checks["contributions_matched"] += 1
        else:
            contribution_issues.append({"event_id": event["event_id"], "recorded_bp": contribution, "recomputed_bp": expected_bp})
        for accession in sorted({r["accession"] for r in selected if r["filed"] == day}):
            public = verified["holdings"].get(accession, {})
            stamp = accepted_time(public.get("accepted_at"))
            # Before open is enough to establish disclosure before that day's close, including half days.
            before_open = bool(stamp and stamp < filing_window(day)[1])
            same_day.append({"event_id": event["event_id"], "accession": accession,
                "accepted_at": public.get("accepted_at"), "verified_before_open": before_open,
                "source_url": public.get("source_url"), "status": "verified_before_event" if before_open else "unverified"})

    foreign_keys = {}
    embedding_stats = {}
    event_ids = {e["event_id"] for e in events}
    for name in ("text_chunks", "table_chunks"):
        rows = tables[name]
        foreign_keys[f"{name}_missing_filings"] = sum(r["doc_id"] not in filings for r in rows)
        dimensions, models, versions = Counter(), Counter(), Counter()
        for row in rows:
            try:
                vector = json.loads(row["embedding"]) if row["embedding"] else None
                dimension = str(len(vector)) if isinstance(vector, list) else "missing_or_invalid"
            except (ValueError, TypeError):
                dimension = "missing_or_invalid"
            dimensions[dimension] += 1
            models[row.get("embedding_model") or "unknown"] += 1
            versions[row.get("chunk_version") or "unknown"] += 1
        embedding_stats[name] = {"dimensions": dict(dimensions), "models": dict(models), "versions": dict(versions)}
    foreign_keys["labels_missing_events"] = sum(r["event_id"] not in event_ids for r in tables["labels"])
    foreign_keys["labels_missing_filings"] = sum(bool(r["cause_doc_id"]) and r["cause_doc_id"] not in filings for r in tables["labels"])
    event_prices = {(r["ticker"], r["date"]) for r in prices}
    foreign_keys["ready_events_missing_event_price"] = sum(r["event_status"] == "ready" and (r["ticker"], r["reaction_date"]) not in event_prices for r in events)
    chunk_docs = {r["doc_id"] for name in ("text_chunks", "table_chunks") for r in tables[name]}
    foreign_keys["filings_without_chunks"] = len(set(filings) - chunk_docs)
    keys = {"holdings": ("accession", "ticker", "cusip", "title_of_class"), "events": ("event_id",),
        "filings": ("doc_id",), "prices": ("ticker", "date"), "text_chunks": ("chunk_id",),
        "table_chunks": ("chunk_id",), "labels": ("event_id",)}
    duplicates = {n: duplicate_count(tables[n], tuple(k for k in ks if k in tables[n][0])) if tables[n] else 0 for n, ks in keys.items()}
    after = {name: digest(path) for name, path in paths.items()}
    if before != after:
        raise RuntimeError("CSV inputs changed during the audit; do not use this report.")
    return {"audit_version": 1, "input_sha256": before, "inputs_unchanged": True,
        "row_counts": {n: len(rs) for n, rs in tables.items()}, "total_rows": sum(map(len, tables.values())),
        "event_status": dict(Counter(r["event_status"] for r in events)),
        "event_date_range": [min((r["reaction_date"] for r in events), default=None), max((r["reaction_date"] for r in events), default=None)],
        "price_date_range": [min((r["date"] for r in prices), default=None), max((r["date"] for r in prices), default=None)],
        "tickers": sorted({r["ticker"] for r in events}), "duplicates": duplicates,
        "candidate_connections": dict(connections), "candidate_total": candidate_total,
        "candidate_event_status": dict(event_scopes), "candidate_issues": candidate_issues,
        "quarters": quarters, "same_filed_day_events": same_day,
        "holdings_checks": dict(checks), "quarter_selection_issues": quarter_issues,
        "weight_issues": weight_issues, "contribution_issues": contribution_issues,
        "foreign_keys": foreign_keys, "embeddings": embedding_stats,
        "labels": {key: dict(Counter(r.get(key) or "unknown" for r in tables["labels"])) for key in ("split", "label_method", "review_status")},
        "sec_verification_checked_on": verified["checked_on"],
        "limitations": ["CSV snapshot only; no collection/import logs or live portfolio positions.",
            "SEC index metadata establishes identity and timing, not causation or ingestion failure stage.",
            "Contribution tolerance 0.011 bp; weight tolerance 0.000001; Alphabet combines GOOG and GOOGL adjusted-close returns."]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.output and (args.output.resolve() == args.directory.resolve() or args.directory.resolve() in args.output.resolve().parents):
        parser.error("Write the report outside the read-only export directory.")
    try:
        report = audit(args.directory)
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        parser.exit(1, f"Audit failed: {error}\n")
    rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(rendered, encoding="utf-8")
    else:
        print(rendered, end="")


if __name__ == "__main__":
    main()
