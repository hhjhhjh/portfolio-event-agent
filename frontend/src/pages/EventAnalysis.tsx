import { displayDate, displayEastern } from "../utils/dates";
import {
  AnalysisConditions,
  EvidenceStatus,
} from "../components/AnalysisConditions";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Copy, MessageSquareText } from "lucide-react";
import { api } from "../api/client";
import type { Analysis } from "../api/contracts";
import { useSelection } from "../components/workspace";
import { QueryState, Notice, ValidationBadge } from "../components/Status";
import { CitedText, EvidencePanel } from "../components/Evidence";
import { PriceChart } from "../components/PriceChart";
import { safeSource } from "../utils/source";
import { contextKey, metric } from "../utils/finance";

function AnalysisResult({ result }: { result: Analysis }) {
  const prefix = result.mode;
  const [copied, setCopied] = useState("");
  return (
    <article className="analysis-result">
      <div className="section-heading">
        <h3>{result.mode === "rag" ? "RAG 브리핑" : "Baseline 브리핑"}</h3>
        <button
          className="icon-button"
          aria-label={`${result.mode} 분석문 복사`}
          onClick={() => {
            void navigator.clipboard
              .writeText(result.analysis)
              .then(() => setCopied("복사했습니다."))
              .catch(() => setCopied("클립보드에 접근하지 못했습니다."));
          }}
        >
          <Copy size={15} />
          <span>복사</span>
        </button>
      </div>
      <div className="result-meta">
        <ValidationBadge status={result.validation_status} />
        <span>
          {result.model ?? "모델 미호출"} ·{" "}
          {result.execution_mode === "demo"
            ? "저장된 합성 예시"
            : `${result.elapsed_seconds.toFixed(1)}초`}
        </span>
      </div>
      {copied && (
        <span role="status" className="small">
          {copied}
        </span>
      )}
      {result.execution_mode === "demo" && (
        <p className="muted small">
          실시간 LLM 분석이 아닙니다. 합성 데이터로 작성한 예시입니다.
        </p>
      )}
      {result.validation_status === "fail" && (
        <Notice tone="error">
          검토에서 실패했습니다. 아래 분석문을 검증된 결과로 사용하지 마세요.{" "}
          {result.review?.reason}
        </Notice>
      )}
      <EvidenceStatus reason={result.evidence_reason} />
      <CitedText
        text={result.analysis}
        items={result.evidence}
        prefix={prefix}
      />
      <div className="validation-grid">
        <div>
          <span>관련 가능성 유형</span>
          <strong>
            {
              {
                filing: "공시 관련 가능성",
                market: "시장 관련 가능성",
                unknown: "판단 보류",
              }[result.cause_type]
            }
          </strong>
        </div>
        <div>
          <span>금액 · 비율 대조</span>
          <strong>
            {result.number_check
              ? result.number_check.total
                ? `${result.number_check.matched} / ${result.number_check.total}개 일치`
                : "검증 대상 수치 없음"
              : "검증 결과 없음"}
          </strong>
        </div>
        <div>
          <span>검토 모델</span>
          <strong>
            {result.evidence_status === "insufficient"
              ? "근거 부족 · 검토 결과 적용 보류"
              : (result.review?.verdict ?? "검토 결과 없음")}
          </strong>
        </div>
        <div>
          <span>재작성</span>
          <strong>
            {result.execution_mode === "demo" ? "저장된 예시: " : ""}
            {result.rewritten ? "있음" : "없음"}
          </strong>
        </div>
      </div>
      {result.review?.reason && (
        <p className="review-reason">검토 사유: {result.review.reason}</p>
      )}
      <details>
        <summary>실행 경로 및 모델 정보</summary>
        <p className="muted small">
          {result.provider} / 요청 모델 {result.requested_model} /{" "}
          {result.source}
        </p>
        {result.trace.length ? (
          <ol className="trace">
            {result.trace.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        ) : (
          <p className="muted">
            기존 Baseline은 LangGraph를 사용하지 않습니다.
          </p>
        )}
      </details>
      <EvidencePanel items={result.evidence} prefix={prefix} />
    </article>
  );
}
export function EventAnalysis() {
  const { eventId = "" } = useParams();
  const selection = useSelection();
  return (
    <EventWorkspace
      key={JSON.stringify(contextKey(eventId, selection))}
      id={eventId}
    />
  );
}
function EventWorkspace({ id }: { id: string }) {
  const selection = useSelection(),
    client = useQueryClient();
  const row = useQuery({
    queryKey: ["event", id, selection.mode],
    queryFn: () => api.event(id),
  });
  const prices = useQuery({
    queryKey: ["prices", id, selection.mode],
    queryFn: () => api.prices(id),
  });
  const filings = useQuery({
    queryKey: ["filings", id, selection.mode],
    queryFn: () => api.filings(id),
  });
  const key = ["analysis", ...contextKey(id, selection)];
  const saved = useQuery<Record<string, Analysis>>({
    queryKey: key,
    queryFn: async () => ({}),
    enabled: false,
    initialData: {},
  });
  const [view, setView] = useState<"rag" | "baseline" | "compare">("rag");
  const busy = useRef(false);
  const mutation = useMutation({
    mutationFn: async (mode: "rag" | "baseline") => {
      if (busy.current) throw new Error("분석을 처리 중입니다.");
      busy.current = true;
      try {
        return await api.analyze(id, mode, selection);
      } finally {
        busy.current = false;
      }
    },
    onSuccess: (result) => {
      client.setQueryData(key, (old: Record<string, Analysis> | undefined) => ({
        ...old,
        [result.mode]: result,
      }));
      setView(result.mode);
    },
  });
  const data = row.data;
  return (
    <>
      <QueryState
        pending={row.isPending}
        error={row.error}
        retry={() => void row.refetch()}
      />
      {data && (
        <>
          <div className="breadcrumb">
            <Link to="/">이벤트 탐색</Link>
            <span>/</span>
            <span>
              {data.ticker} · {displayDate(data.date)}
            </span>
          </div>
          <div className="page-heading">
            <div>
              <div className="eyebrow">EVENT ANALYSIS</div>
              <h1>
                <span className="ticker-title">{data.ticker}</span> 급변 사건
                분석
              </h1>
              <p>
                {displayDate(data.date)} · 공시 근거와 주가 변동의 관련 가능성을
                검토합니다.
              </p>
            </div>
            <Link
              className="secondary button-link"
              to={`/disclosures/${encodeURIComponent(id)}`}
            >
              <MessageSquareText size={16} />
              공시 질의응답
            </Link>
          </div>
          <div className="metrics-strip">
            {[
              ["13F 기반 보유 비중", data.holding_weight, "weight"],
              ["당일 수익률", data.ret, "percent"],
              ["시장 수익률 · IVV", data.mkt_ret, "percent"],
              ["초과 수익률", data.abn_ret, "percent"],
              ["포트폴리오 추정 기여도", data.contrib_bp, "bp"],
            ].map(([label, value, kind]) => (
              <div key={String(label)}>
                <span>{label}</span>
                <strong
                  className={
                    kind === "weight" || value == null
                      ? ""
                      : Number(value) > 0
                        ? "positive-text"
                        : Number(value) < 0
                          ? "negative-text"
                          : ""
                  }
                >
                  {metric(
                    value as number | null,
                    kind as "weight" | "percent" | "bp",
                  )}
                </strong>
              </div>
            ))}
          </div>
          <section className="surface">
            <QueryState
              pending={prices.isPending}
              error={prices.error}
              retry={() => void prices.refetch()}
            />
            {prices.data && (
              <PriceChart
                stock={prices.data.stock}
                market={prices.data.market}
                eventDate={data.date}
                synthetic={selection.mode === "demo"}
              />
            )}
          </section>
          {filings.data && (
            <section className="surface">
              <AnalysisConditions data={filings.data} />
              <EvidenceStatus reason={filings.data.evidence_reason} />
            </section>
          )}
          <section className="surface analysis-section">
            <div className="section-heading">
              <div>
                <h2>근거 기반 분석</h2>
                <p className="muted small">
                  동일한 사건 · {selection.provider} / {selection.model}
                </p>
              </div>
              <div className="action-group">
                <button
                  disabled={mutation.isPending}
                  className="primary"
                  onClick={() => mutation.mutate("rag")}
                >
                  {selection.mode === "demo"
                    ? "RAG 예시 보기"
                    : "RAG 분석 실행"}
                </button>
                <button
                  disabled={mutation.isPending}
                  className="secondary"
                  onClick={() => mutation.mutate("baseline")}
                >
                  {selection.mode === "demo"
                    ? "Baseline 예시 보기"
                    : "Baseline 분석 실행"}
                </button>
              </div>
            </div>
            {mutation.isPending && (
              <Notice>
                분석을 실행하고 있습니다. 검색 · 생성 · 검토에 시간이 걸릴 수
                있습니다.
              </Notice>
            )}
            <QueryState
              pending={false}
              error={mutation.error}
              retry={() => {
                if (mutation.variables) mutation.mutate(mutation.variables);
              }}
            />
            <div className="tabs" aria-label="분석 결과 보기">
              <button
                aria-pressed={view === "rag"}
                onClick={() => setView("rag")}
              >
                RAG
              </button>
              <button
                aria-pressed={view === "baseline"}
                onClick={() => setView("baseline")}
              >
                Baseline
              </button>
              <button
                aria-pressed={view === "compare"}
                onClick={() => setView("compare")}
              >
                동일 조건 비교
              </button>
            </div>
            <div
              className={view === "compare" ? "comparison" : "single-result"}
            >
              {(view === "compare" ? ["rag", "baseline"] : [view]).map(
                (mode) =>
                  saved.data[mode] ? (
                    <AnalysisResult key={mode} result={saved.data[mode]} />
                  ) : (
                    <div className="empty" key={mode}>
                      <strong>
                        {mode === "rag" ? "RAG" : "Baseline"} 결과가 없습니다.
                      </strong>
                      <p>
                        {selection.mode === "demo"
                          ? "상단 버튼을 눌러 저장된 합성 예시를 확인하세요."
                          : "상단 버튼으로 선택한 모델의 분석을 실행하세요."}
                      </p>
                    </div>
                  ),
              )}
            </div>
          </section>
          <section className="surface">
            <h2>공시 검색 범위</h2>
            <QueryState
              pending={filings.isPending}
              error={filings.error}
              retry={() => void filings.refetch()}
            />
            {filings.data && (
              <>
                <p className="muted small">
                  {displayEastern(filings.data.window_start)} 이상 ~{" "}
                  {displayEastern(filings.data.window_end_exclusive)} 미만 ·
                  뉴욕시간 · 후보 공시 제한
                </p>
                {filings.data.items.length ? (
                  filings.data.items.map((f) => (
                    <p key={f.id}>
                      {safeSource(f.url) ? (
                        <a
                          href={safeSource(f.url)!}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {f.title} · SEC 원문
                        </a>
                      ) : (
                        f.title
                      )}
                    </p>
                  ))
                ) : (
                  <p className="muted">
                    표시할 적격 공시가 없습니다. 분석 조건과 데이터 검증 상태를
                    확인하세요.
                  </p>
                )}
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
