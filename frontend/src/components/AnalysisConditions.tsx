import type { z } from "zod";
import { filingsSchema } from "../api/contracts";
import { displayDate, displayEastern } from "../utils/dates";
import { safeSource } from "../utils/source";

export function EvidenceStatus({ reason }: { reason?: string | null }) {
  const messages: Record<string, string> = {
    no_candidates: "관련 후보 공시가 연결되어 있지 않습니다.",
    invalid_candidates:
      "후보 공시 ID 형식이 올바르지 않습니다. 데이터 연결을 확인해야 합니다.",
    missing_filings:
      "후보 공시 원본이 데이터베이스에 없습니다. 기업 관련 사건이 없었다는 뜻은 아닙니다.",
    ineligible_filings:
      "연결된 후보 공시가 시간 또는 종목 조건을 충족하지 못해 근거에서 제외됐습니다.",
    no_search_results:
      "조건을 충족하는 후보 공시는 있으나 사용할 검색 결과가 없습니다.",
    insufficient_evidence: "분석에 사용할 공시 근거가 부족합니다.",
  };
  return reason && messages[reason] ? (
    <p className="integrity-notice" role="status">
      {messages[reason]}
    </p>
  ) : null;
}

export function AnalysisConditions({
  data,
}: {
  data: z.infer<typeof filingsSchema>;
}) {
  const time = data.temporal_context,
    holding = data.holding_context,
    scope = data.candidate_integrity;
  const holdingStatus: Record<string, string> = {
    verified_before_event: "SEC 접수 시각 확인 · 사건 개장 전 공개",
    filed_date_only: "공시일만 확인 · 정확한 접수 시각 미검증",
    synthetic: "합성 예시 · 실제 13F 검증 대상이 아닙니다.",
  };
  const reasons: Record<string, string> = {
    missing_filing: "후보 공시 원본 누락",
    ticker_mismatch: "종목 불일치",
    unverified_time: "접수 시각 미확인",
    outside_window: "공시 시간 조건 불충족",
    invalid_candidates: "후보 ID 형식 오류",
  };
  return (
    <details className="analysis-conditions">
      <summary>분석 조건과 데이터 검증 상태</summary>
      <dl className="condition-grid">
        <div>
          <dt>주가 분석 기준</dt>
          <dd>{displayDate(time?.analysis_as_of)} 종가</dd>
        </div>
        <div>
          <dt>공시 검색 범위</dt>
          <dd>
            {displayEastern(data.window_start)} 이상
            <br />
            {displayEastern(data.window_end_exclusive)} 미만
          </dd>
        </div>
        <div>
          <dt>분석용 주가</dt>
          <dd>
            {displayDate(time?.analysis_price_start)} ~{" "}
            {displayDate(time?.analysis_price_end)} ·{" "}
            {time?.analysis_price_count ?? "—"}개 기록
          </dd>
        </div>
        <div>
          <dt>사후 성과 확인용 주가</dt>
          <dd>
            급변일 이후 {time?.post_event_price_count ?? "—"}개 기록 · 분석
            입력에서 제외
          </dd>
        </div>
        <div>
          <dt>13F 보유 기준일 · 공시일</dt>
          <dd>
            {displayDate(holding?.period)} · {displayDate(holding?.filed)}
          </dd>
        </div>
        <div>
          <dt>13F 공개 시점 검증</dt>
          <dd>
            {holdingStatus[holding?.status ?? ""] ?? "검증 미완료"}
            <br />
            {displayEastern(holding?.accepted_at)}
            {safeSource(holding?.source_url ?? null) && (
              <>
                {" "}
                ·{" "}
                <a
                  href={safeSource(holding?.source_url ?? null)!}
                  target="_blank"
                  rel="noreferrer"
                >
                  SEC 접수 정보
                </a>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>후보 공시 적격성</dt>
          <dd>
            {scope
              ? `${scope.candidate_count}건 연결 / ${scope.eligible_doc_ids.length}건 적격 / ${scope.issues.length}건 제외`
              : "합성 예시 또는 검증 정보 미제공"}
          </dd>
        </div>
        {holding?.weight_basis === "alphabet_combined" && (
          <div>
            <dt>Alphabet 보유 비중</dt>
            <dd>
              GOOG와 GOOGL을 합산하며 기여도는 각 주식 종류의 수익률로
              계산합니다.
            </dd>
          </div>
        )}
      </dl>
      {!!scope?.issues.length && (
        <ul className="candidate-issues">
          {scope.issues.map((issue, i) => (
            <li key={`${issue.doc_id}-${i}`}>
              {issue.doc_id ?? "후보 ID"} ·{" "}
              {reasons[issue.reason] ?? "추가 확인 필요"}
              {issue.accepted_at && ` · ${displayEastern(issue.accepted_at)}`}
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">
        13F 기반 보유 비중과 포트폴리오 추정 기여도는 분기별 공개 보유 내역에
        기초합니다. 실제 사건 당일의 보유나 운용 성과를 보장하지 않습니다. 모든
        데이터에 대한 엄밀한 시점 정합성은 검증하지 않았습니다.
      </p>
    </details>
  );
}
