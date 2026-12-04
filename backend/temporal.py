"""Time contracts shared by prompts, repositories, CLI and the CSV audit."""
import json
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

NEW_YORK = ZoneInfo("America/New_York")
ANALYSIS_EVENT_FIELDS = frozenset({"id", "ticker", "date", "event_status", "quarter",
    "holding_weight", "contribution", "contrib_bp", "ret", "mkt_ret", "abn_ret"})
CONTRACT_VERSION = "event-close-prefiling-v2"


class TemporalDataError(ValueError):
    pass


def event_day(value):
    if isinstance(value, datetime):
        return value.astimezone(NEW_YORK).date() if value.tzinfo else value.date()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value))
    except (ValueError, TypeError):
        raise TemporalDataError("사건 날짜 또는 가격 날짜가 올바르지 않습니다.") from None


def filing_window(day):
    day = event_day(day)
    return (datetime.combine(day - timedelta(days=7), time(), NEW_YORK),
            datetime.combine(day, time(9, 30), NEW_YORK))


def accepted_time(value):
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return value if isinstance(value, datetime) and value.tzinfo is not None and value.utcoffset() is not None else None


def analysis_inputs(event, chart_prices):
    """Copy only approved event fields and prices through the event's trading day."""
    day = event_day(event["date"])
    safe = {key: value for key, value in event.items() if key in ANALYSIS_EVENT_FIELDS}
    prices = [{"date": row["date"], "value": row["value"]} for row in chart_prices
              if event_day(row["date"]) <= day]
    return safe, prices


def candidate_ids(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except (TypeError, ValueError):
            raise TemporalDataError("후보 공시 ID는 JSON 배열이어야 합니다.") from None
    if value is None:
        return []
    if not isinstance(value, (list, tuple)) or any(type(v) not in (str, int) or not str(v).strip() for v in value):
        raise TemporalDataError("후보 공시 ID는 비어 있지 않은 ID 배열이어야 합니다.")
    return list(dict.fromkeys(str(v).strip() for v in value))


def assess_candidates(event, metadata):
    start, end = filing_window(event["date"])
    result = {"status": "no_candidates", "eligible_doc_ids": [], "candidate_count": 0,
              "issues": [], "window_start": start.isoformat(), "window_end_exclusive": end.isoformat()}
    try:
        ids = candidate_ids(event.get("candidate_doc_ids"))
    except TemporalDataError:
        return {**result, "status": "invalid_candidates", "issues": [{"doc_id": None, "reason": "invalid_candidates"}]}
    result["candidate_count"] = len(ids)
    for doc_id in ids:
        row = metadata.get(doc_id)
        reason = None
        stamp = accepted_time(row.get("accepted_at")) if row else None
        if row is None:
            reason = "missing_filing"
        elif row.get("ticker") != event["ticker"]:
            reason = "ticker_mismatch"
        elif stamp is None:
            reason = "unverified_time"
        elif not start <= stamp < end:
            reason = "outside_window"
        if reason:
            result["issues"].append({"doc_id": doc_id, "reason": reason,
                "accepted_at": stamp.isoformat() if stamp else None})
        else:
            result["eligible_doc_ids"].append(doc_id)
    if ids:
        result["status"] = "eligible" if result["eligible_doc_ids"] else "ineligible"
    return result


def candidate_scope(db, event):
    try:
        ids = candidate_ids(event.get("candidate_doc_ids"))
    except TemporalDataError:
        ids = []
    return assess_candidates(event, db.filing_metadata(ids) if ids else {})


def evidence_reason(scope, chunks):
    if chunks:
        return "available"
    if scope["status"] in ("no_candidates", "invalid_candidates"):
        return scope["status"]
    if not scope["eligible_doc_ids"]:
        reasons = {issue["reason"] for issue in scope["issues"]}
        return "missing_filings" if reasons == {"missing_filing"} else "ineligible_filings"
    return "no_search_results"


def temporal_context(event, chart_prices):
    start, end = filing_window(event["date"])
    _, prices = analysis_inputs(event, chart_prices)
    day = event_day(event["date"])
    return {"contract_version": CONTRACT_VERSION, "timezone": "America/New_York",
            "analysis_as_of": day.isoformat(), "analysis_basis": "event_day_close",
            "window_start": start.isoformat(), "window_end_exclusive": end.isoformat(),
            "analysis_price_start": str(min((event_day(p["date"]) for p in prices), default=day)) if prices else None,
            "analysis_price_end": str(max((event_day(p["date"]) for p in prices), default=day)) if prices else None,
            "analysis_price_count": len(prices), "chart_price_count": len(chart_prices),
            "post_event_price_count": len(chart_prices)-len(prices),
            "limitation": "13F 공개 보유 내역에 기초한 추정이며 모든 데이터의 엄밀한 시점 정합성을 보증하지 않습니다."}
