from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ModelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: Literal["ollama", "gemini", "demo"] | None = None
    model: str | None = Field(default=None, min_length=1, max_length=120)


class AnalysisRequest(ModelRequest):
    mode: Literal["rag", "baseline"] = "rag"


class QuestionRequest(ModelRequest):
    question: str = Field(min_length=1, max_length=300)

    @field_validator("question")
    @classmethod
    def nonempty(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("질문을 입력하세요.")
        return value


class EventRow(BaseModel):
    id: str
    ticker: str
    date: date
    event_status: str
    holding_weight: float | None = None
    contribution: float | None = None
    contrib_bp: float | None = None
    ret: float | None = None
    mkt_ret: float | None = None
    abn_ret: float | None = None


class EventPage(BaseModel):
    items: list[EventRow]
    total: int
    tickers: list[str]
    start_date: date | None
    end_date: date | None
    source: str


class PricePoint(BaseModel):
    date: date
    value: float | None


class PricesResponse(BaseModel):
    stock: list[PricePoint]
    market: list[PricePoint]
    event_date: date
    source: str


class Evidence(BaseModel):
    chunk_id: str
    doc_id: str
    document_key: str
    section_title: str
    excerpt: str
    source_url: str | None
    score: float | None
    cited: bool
    filing_type: str | None = None
    accepted_at: str | None = None


class FilingRow(BaseModel):
    id: str
    title: str
    url: str | None


class NumberCheck(BaseModel):
    total: int
    matched: int


class Review(BaseModel):
    verdict: Literal["PASS", "FAIL"]
    reason: str = ""


class ResultMetadata(BaseModel):
    execution_mode: Literal["demo", "live"]
    source: str
    provider: str
    requested_model: str
    elapsed_seconds: float
    validation_status: Literal["pass", "fail", "insufficient", "no_numbers", "unavailable"]


class AnalysisResponse(ResultMetadata):
    event: EventRow
    prices: list[PricePoint]
    mode: Literal["rag", "baseline"]
    evidence_status: Literal["available", "insufficient"]
    cause_type: Literal["filing", "market", "unknown"]
    analysis: str
    evidence: list[Evidence]
    filings: list[FilingRow]
    model: str | None
    number_check: NumberCheck | None = None
    review: Review | None = None
    trace: list[str] = Field(default_factory=list)
    rewritten: bool = False


class QuestionResponse(ResultMetadata):
    question: str
    answer: str
    answerable: bool
    supported: bool = True
    model: str | None
    evidence: list[Evidence]
    number_check: NumberCheck | None = None


class HealthResponse(BaseModel):
    server: str
    database: str
    mode: Literal["demo", "live"]
    source: str


class ProviderOptions(BaseModel):
    provider: str
    models: list[str]
    configured: bool


class ModelsResponse(BaseModel):
    mode: Literal["demo", "live"]
    providers: list[ProviderOptions]
    embedding: str | None
    notice: str


class FilingsResponse(BaseModel):
    items: list[FilingRow]
    window_start: str
    window_end_exclusive: str
    timezone: str
    candidate_restricted: bool
    questions: list[str]


class EvaluationGroup(BaseModel):
    group: str
    runs: int
    cause_matches: int


class EvaluationSystem(BaseModel):
    system: str
    runs: int
    positive: int
    specificity_n: int
    filing_numbers_mean: float | None
    num_total: int
    num_matched: int
    citations: int
    cited_gold: int
    review_fail: int | None
    missing_responses: int
    seconds_median: float
    groups: list[EvaluationGroup]


class QuestionType(BaseModel):
    type: str
    total: int
    answered: int


class QuestionEvaluation(BaseModel):
    model: str
    questions: int
    answerable: int
    answered: int
    must_abstain: int
    correct_abstentions: int
    num_total: int
    num_matched: int
    types: list[QuestionType]


class EvaluationSummary(BaseModel):
    source: str
    events: int
    systems: list[EvaluationSystem]
    qa: list[QuestionEvaluation]
    limitations: list[str]


class EvaluationResults(BaseModel):
    items: list[dict[str, str]]
    total: int
    source: str
