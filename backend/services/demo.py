"""Explicitly synthetic fixtures. No DB, embeddings, model or network clients."""
from copy import deepcopy
from datetime import date
import json
from pathlib import Path

from backend.services.analysis import EventNotFound

DATA = Path(__file__).resolve().parents[2] / "demo_data" / "workspace.json"


class DemoRepository:
    def __init__(self):
        self.data = json.loads(DATA.read_text())

    def event(self, event_id):
        for row in self.data["events"]:
            if row["id"] == event_id:
                return deepcopy(row)
        raise EventNotFound

    def event_page(self, ticker, start_date, end_date, sort, direction, limit, offset):
        all_rows = self.data["events"]
        rows = [r for r in all_rows if (not ticker or r["ticker"] == ticker.upper())
                and (not start_date or r["date"] >= str(start_date))
                and (not end_date or r["date"] <= str(end_date))]
        present = sorted([r for r in rows if r.get(sort) is not None],
                         key=lambda r: (r[sort], r["id"]), reverse=direction == "desc")
        ordered = present + [r for r in rows if r.get(sort) is None]
        return {"items": deepcopy(ordered[offset:offset+limit]), "total": len(rows),
                "tickers": sorted({r["ticker"] for r in all_rows}),
                "start_date": min((r["date"] for r in rows), default=None),
                "end_date": max((r["date"] for r in rows), default=None), "source": "synthetic_fixture"}

    def prices(self, event_id):
        row = self.event(event_id)
        return {**deepcopy(self.data["prices"].get(event_id, {"stock": [], "market": []})),
                "event_date": row["date"], "source": "synthetic_fixture"}

    def filings(self, event_id):
        self.event(event_id)
        return deepcopy(self.data["filings"].get(event_id, []))

    def analyze(self, event_id, mode):
        event = self.event(event_id)
        result = deepcopy(self.data["analyses"][event_id][mode])
        return {**result, "event": event, "prices": self.prices(event_id)["stock"], "mode": mode,
                "filings": self.filings(event_id), "model": "synthetic-demo"}

    def ask(self, event_id, question):
        self.event(event_id)
        example = next((r for r in self.data["questions"].get(event_id, []) if r["question"] == question), None)
        if example:
            return {**deepcopy(example), "supported": True, "model": "synthetic-demo"}
        return {"question": question, "answer": "데모에 저장된 질문만 확인할 수 있습니다. 추천 질문을 선택하세요.",
                "answerable": False, "supported": False, "evidence": [], "number_check": None, "model": None}
