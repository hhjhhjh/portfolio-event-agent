import { displayDate, displayEastern } from "../utils/dates";
import { EvidenceStatus } from "../components/AnalysisConditions";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import type { QuestionAnswer } from "../api/contracts";
import { useSelection } from "../components/workspace";
import { Notice, QueryState, ValidationBadge } from "../components/Status";
import { CitedText, EvidencePanel } from "../components/Evidence";
import { contextKey } from "../utils/finance";
export function DisclosureQA() {
  const { eventId = "" } = useParams();
  const selection = useSelection();
  return (
    <QuestionWorkspace
      key={JSON.stringify(contextKey(eventId, selection))}
      id={eventId}
    />
  );
}
function QuestionWorkspace({ id }: { id: string }) {
  const selection = useSelection(),
    client = useQueryClient(),
    navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const busy = useRef(false);
  const events = useQuery({
    queryKey: ["qa-events", selection.mode],
    queryFn: () => api.events(new URLSearchParams({ limit: "100" })),
  });
  const event = useQuery({
    queryKey: ["event", id, selection.mode],
    queryFn: () => api.event(id),
  });
  const filings = useQuery({
    queryKey: ["filings", id, selection.mode],
    queryFn: () => api.filings(id),
  });
  const historyKey = ["qa-history", ...contextKey(id, selection)];
  const history = useQuery<QuestionAnswer[]>({
    queryKey: historyKey,
    queryFn: async () => [],
    enabled: false,
    initialData: [],
  });
  const mutation = useMutation({
    mutationFn: async (text: string) => {
      if (busy.current) throw new Error("질문을 처리 중입니다.");
      busy.current = true;
      try {
        return await api.ask(id, text, selection);
      } finally {
        busy.current = false;
      }
    },
    onSuccess: (answer) => {
      client.setQueryData(historyKey, (old: QuestionAnswer[] | undefined) => [
        answer,
        ...(old ?? []),
      ]);
      setQuestion("");
    },
  });
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">DISCLOSURE RESEARCH</div>
          <h1>공시 질의응답</h1>
          <p>선택한 사건의 후보 공시 안에서만 답변합니다.</p>
        </div>
        <Link
          className="secondary button-link"
          to={`/analysis/${encodeURIComponent(id)}`}
        >
          사건 분석
        </Link>
      </div>
      <Notice>
        각 질문은 독립적으로 처리합니다. 답변은 수치 대조를 거치며 별도의 모델
        검토는 수행하지 않습니다. 아래 이력은 화면에만 보관하며 이전 문답을
        모델에 전달하지 않습니다. 새로고침하면 이력이 사라집니다.
      </Notice>
      <QueryState
        pending={event.isPending}
        error={event.error}
        retry={() => void event.refetch()}
      />
      <section className="surface">
        <div className="section-heading">
          <h2>질문 범위</h2>
          <span className="muted">
            {selection.provider} / {selection.model}
          </span>
        </div>
        <label className="event-select">
          이벤트 선택
          <select
            value={id}
            onChange={(e) =>
              navigate(`/disclosures/${encodeURIComponent(e.target.value)}`)
            }
          >
            {events.data?.items.map((e) => (
              <option value={e.id} key={e.id}>
                {e.ticker} · {displayDate(e.date)}
              </option>
            ))}
          </select>
        </label>
        <QueryState
          pending={events.isPending || filings.isPending}
          error={events.error || filings.error}
          retry={() => {
            void events.refetch();
            void filings.refetch();
          }}
        />
        {filings.data && (
          <p className="muted small">
            뉴욕시간 {displayEastern(filings.data.window_start)} 이상 ~{" "}
            {displayEastern(filings.data.window_end_exclusive)} 미만 접수 · 후보
            공시 {filings.data.items.length}건 표시
          </p>
        )}
        <EvidenceStatus reason={filings.data?.evidence_reason} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim() && !mutation.isPending)
              mutation.mutate(question.trim());
          }}
        >
          <label htmlFor="question">공시에 대해 질문하세요.</label>
          <textarea
            id="question"
            value={question}
            maxLength={300}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="선택한 사건과 관련된 실적, 전망, 배당 등을 질문하세요."
            rows={3}
          />
          <div className="question-actions">
            <span className="muted small">{question.length} / 300자</span>
            <button
              className="primary"
              disabled={!question.trim() || mutation.isPending || !event.data}
            >
              {mutation.isPending
                ? "답변을 생성하고 있습니다."
                : selection.mode === "demo"
                  ? "저장된 답변 확인"
                  : "공시에서 답변 찾기"}
            </button>
          </div>
        </form>
        <div className="suggestions">
          <span className="muted small">
            {selection.mode === "demo" ? "데모에서 지원하는 질문" : "질문 예시"}
          </span>
          {filings.data?.questions.length ? (
            filings.data.questions.map((q) => (
              <button
                className="secondary"
                disabled={mutation.isPending}
                key={q}
                onClick={() => setQuestion(q)}
              >
                {q}
              </button>
            ))
          ) : (
            <span className="muted small">
              이 사건에 저장된 데모 문답이 없습니다. 다른 사건을 선택하세요.
            </span>
          )}
        </div>
        <QueryState
          pending={false}
          error={mutation.error}
          retry={() => {
            if (mutation.variables) mutation.mutate(mutation.variables);
          }}
        />
      </section>
      <section className="qa-history">
        <div className="section-heading">
          <h2>질문 및 답변 이력</h2>
          <span className="muted">
            현재 사건 · Provider · 모델 · 실행 모드 기준
          </span>
        </div>
        {!history.data.length && (
          <div className="surface empty">
            아직 질문이 없습니다. 위에서 질문을 입력하세요.
          </div>
        )}
        {history.data.map((answer, index) => (
          <article
            className="surface qa-answer"
            key={history.data.length - index}
          >
            <div className="question-label">질문</div>
            <h3>{answer.question}</h3>
            <div className="result-meta">
              <ValidationBadge status={answer.validation_status} />
              <span>
                {!answer.supported
                  ? "데모 미지원 질문"
                  : answer.answerable
                    ? "답변 가능"
                    : "답변 보류"}
              </span>
              <span>
                {answer.execution_mode === "demo"
                  ? "저장된 합성 예시"
                  : (answer.model ?? "모델 미호출")}
              </span>
            </div>
            <EvidenceStatus reason={answer.evidence_reason} />
            <CitedText
              text={answer.answer}
              items={answer.evidence}
              prefix={`qa-${history.data.length - index}`}
            />
            <p className="muted small">
              수치 검증:{" "}
              {answer.number_check
                ? answer.number_check.total
                  ? `${answer.number_check.matched}/${answer.number_check.total}개 일치`
                  : "검증 대상 수치 없음"
                : "검증 결과 없음"}
            </p>
            <EvidencePanel
              items={answer.evidence}
              prefix={`qa-${history.data.length - index}`}
            />
          </article>
        ))}
      </section>
    </>
  );
}
