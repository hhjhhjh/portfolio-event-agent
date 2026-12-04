"""Read-only archive projection. Never run or relabel an experiment here."""
import csv
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[2]


def rows(name):
    with (ROOT / "eval" / "output" / name).open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def integer(row, name):
    return int(row.get(name) or 0)


def yes(row, name):
    return row.get(name) == "True"


def summary():
    analyses, questions = rows("eval_rows.csv"), rows("qa_rows.csv")
    systems, qa = [], []
    for system in sorted({r["system"] for r in analyses}):
        group = [r for r in analyses if r["system"] == system]
        positive = [r for r in group if r["group"] == "pos"]
        specificity = [r for r in positive if r["status"] == "ok" and r["filing_numbers"] != ""]
        systems.append({"system": system, "runs": len(group), "positive": len(positive),
            "specificity_n": len(specificity),
            "filing_numbers_mean": mean(float(r["filing_numbers"]) for r in specificity) if specificity else None,
            "num_total": sum(integer(r, "num_total") for r in group),
            "num_matched": sum(integer(r, "num_matched") for r in group),
            "citations": sum(integer(r, "cited_total") for r in positive),
            "cited_gold": sum(integer(r, "cited_gold") for r in positive),
            "review_fail": (sum(r["review"] == "FAIL" for r in group)
                            if any(r["review"] in ("PASS", "FAIL") for r in group) else None),
            "missing_responses": sum(r["status"] != "ok" for r in group),
            "seconds_median": median(float(r["seconds"]) for r in group if r["seconds"]),
            "groups": [{"group": kind, "runs": sum(r["group"] == kind for r in group),
                        "cause_matches": sum(r["group"] == kind and r["gold_cause"] == r["cause_type"] for r in group)}
                       for kind in sorted({r["group"] for r in group})]})
    for model in sorted({r["model"] for r in questions}):
        group = [r for r in questions if r["model"] == model]
        answerable = [r for r in group if r["kind"] == "answerable"]
        other = [r for r in group if r["kind"] != "answerable"]
        qa.append({"model": model, "questions": len(group), "answerable": len(answerable),
            "answered": sum(yes(r, "answerable") for r in answerable), "must_abstain": len(other),
            "correct_abstentions": sum(not yes(r, "answerable") for r in other),
            "num_total": sum(integer(r, "num_total") for r in group),
            "num_matched": sum(integer(r, "num_matched") for r in group),
            "types": [{"type": kind, "total": sum(r["type"] == kind for r in answerable),
                       "answered": sum(r["type"] == kind and yes(r, "answerable") for r in answerable)}
                      for kind in sorted({r["type"] for r in answerable})]})
    return {"source": "original_fine_archive", "events": len({r["event_id"] for r in analyses}),
            "systems": systems, "qa": qa,
            "limitations": ["기존 팀 프로젝트에서 저장한 평가이며 이번 작업에서 재실행하지 않았습니다.",
                "본 평가는 LangGraph 재작성과 미래 주가 차단·공시 적격성 통일 이전의 저장 결과입니다.",
                "평가 라벨은 자동 생성된 초안이며 사람이 확정한 정답이 아닙니다.",
                "후보 공시 필터와 평가 라벨은 같은 후보 데이터에 의존하므로 독립적인 검색 성능 검증이 아닙니다.",
                "금액·비율의 인용 일치는 전체 분석의 정확도를 뜻하지 않습니다.",
                "합성 데모 데이터와 평가 CSV는 분리되어 있으며 평가 라벨은 서비스 검색에 사용하지 않습니다."]}


def result_page(kind, system, failures_only, limit, offset):
    data = rows("qa_rows.csv" if kind == "qa" else "eval_rows.csv")
    if system:
        data = [r for r in data if r.get("system", r.get("model")) == system]
    if failures_only:
        if kind == "qa":
            data = [r for r in data if (r["kind"] == "answerable") != yes(r, "answerable")
                    or (yes(r, "answerable") and not yes(r, "cited_has_keyword"))]
        else:
            data = [r for r in data if r["status"] != "ok" or r["review"] == "FAIL"
                    or r["cause_type"] != r["gold_cause"]]
    return {"items": data[offset:offset+limit], "total": len(data), "source": "original_fine_archive"}
