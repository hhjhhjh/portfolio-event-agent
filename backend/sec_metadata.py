"""Small, dated public SEC verification metadata; never used to fill missing filings."""
import json
from pathlib import Path


def verification_metadata():
    return json.loads((Path(__file__).parent / "data" / "sec_verification.json").read_text())
