import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { Notice, QueryState } from "../components/Status";
export function Evaluation() {
  const query = useQuery({ queryKey: ["evaluation"], queryFn: api.evaluation });
  const [kind, setKind] = useState("analysis"),
    [system, setSystem] = useState(""),
    [failures, setFailures] = useState(true),
    [offset, setOffset] = useState(0);
  const params = new URLSearchParams({
    kind,
    failures_only: String(failures),
    offset: String(offset),
    limit: "10",
  });
  if (system) params.set("system", system);
  const results = useQuery({
    queryKey: ["evaluation-results", params.toString()],
    queryFn: () => api.results(params),
  });
  const data = query.data;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">EXPERIMENT ARCHIVE</div>
          <h1>평가 및 실험 결과</h1>
          <p>
            기존 FINE 팀 프로젝트의 저장된 CSV를 집계합니다. 고도화 이후의 새
            평가 결과는 아닙니다.
          </p>
        </div>
        <span className="badge ink">원본 평가 아카이브</span>
      </div>
      <Notice tone="warning">
        금액·비율의 인용 일치는 전체 분석 정확도를 뜻하지 않습니다. 답변 가능
        질문에 대한 응답률과 실패 사례를 함께 확인하세요.
      </Notice>
      <QueryState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
      {data && (
        <>
          <div className="scope-strip">
            <div>
              <span>평가 대상 이벤트</span>
              <strong>
                {data.events}
                <small>건</small>
              </strong>
            </div>
            <div>
              <span>공시 질의응답</span>
              <strong>
                {data.qa[0]?.questions ?? "—"}
                <small>문항</small>
              </strong>
            </div>
            <p>
              본 평가는 재작성·미래 주가 차단·공시 적격성 통일 이전의 저장
              결과입니다.
              <br />
              라벨은 자동 생성된 초안이며 사람이 확정한 정답이 아닙니다.
            </p>
          </div>
          <section className="surface">
            <div className="section-heading">
              <h2>Baseline · RAG 비교</h2>
              <span className="muted small">eval/output/eval_rows.csv</span>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>방식 및 모델</th>
                    <th>실행</th>
                    <th>공시 수치 / 브리핑</th>
                    <th>금액 · 비율 일치</th>
                    <th>정답 공시 인용 조각</th>
                    <th>검토 FAIL</th>
                    <th>응답 없음</th>
                    <th>중앙 지연</th>
                  </tr>
                </thead>
                <tbody>
                  {data.systems.map((r) => (
                    <tr key={r.system}>
                      <td className="model-name">{r.system}</td>
                      <td>{r.runs}건</td>
                      <td>
                        <strong>
                          {r.filing_numbers_mean?.toFixed(2) ?? "—"}
                        </strong>
                        <small className="cell-note">
                          응답 {r.specificity_n}건 기준
                        </small>
                      </td>
                      <td>
                        {r.num_total
                          ? `${r.num_matched}/${r.num_total}`
                          : "미측정"}
                      </td>
                      <td>
                        {r.citations
                          ? `${r.cited_gold}/${r.citations}`
                          : "미측정"}
                      </td>
                      <td className={r.review_fail ? "negative-text" : ""}>
                        {r.review_fail === null
                          ? "미측정"
                          : `${r.review_fail}건`}
                      </td>
                      <td>{r.missing_responses}건</td>
                      <td>{r.seconds_median.toFixed(1)}초</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">
              공시 수치 평균과 정답 공시 인용 조각은 정답 공시가 있다고 분류된
              사건을 대상으로 합니다. 공시 수치 평균은 그중 응답을 생성하고
              수치를 측정한 브리핑만 대상으로 합니다. Gemini Baseline은 35건,
              RAG는 36건입니다. rag7d_gate의 일부 모델은 실행 건수가 적어 직접
              비교에 제한이 있습니다.
            </p>
          </section>
          <section className="surface">
            <h2>공시 질의응답</h2>
            {data.qa.map((q) => (
              <div key={q.model}>
                <div className="metrics-strip qa-metrics">
                  <div>
                    <span>답변 가능 질문 응답</span>
                    <strong>
                      {q.answered} / {q.answerable}
                    </strong>
                    <small>
                      {((q.answered / q.answerable) * 100).toFixed(0)}% · 답변
                      범위 개선 필요
                    </small>
                  </div>
                  <div>
                    <span>보류해야 하는 질문의 정상 보류</span>
                    <strong>
                      {q.correct_abstentions} / {q.must_abstain}
                    </strong>
                  </div>
                  <div>
                    <span>인용 금액 · 비율 일치</span>
                    <strong>
                      {q.num_matched} / {q.num_total}
                    </strong>
                  </div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>질문 유형</th>
                      <th>답변 수</th>
                      <th>응답률</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.types.map((t) => (
                      <tr key={t.type}>
                        <td>{t.type}</td>
                        <td>
                          {t.answered}/{t.total}
                        </td>
                        <td>{((t.answered / t.total) * 100).toFixed(0)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
          <section className="surface">
            <h2>이벤트 유형별 결과</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>모델 및 방식</th>
                    <th>평가 라벨 유형</th>
                    <th>원인 유형이 라벨과 일치</th>
                  </tr>
                </thead>
                <tbody>
                  {data.systems.flatMap((s) =>
                    s.groups.map((g) => (
                      <tr key={`${s.system}-${g.group}`}>
                        <td>{s.system}</td>
                        <td>
                          {{
                            pos: "정답 공시 있음",
                            hard_neg: "공시는 있으나 원인 아님",
                            easy_neg: "공시 없음",
                          }[g.group] ?? g.group}
                        </td>
                        <td>
                          {g.cause_matches}/{g.runs}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <section className="surface">
            <h2>평가 조건 및 한계</h2>
            <ul className="limitations">
              {data.limitations.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            <p className="muted small">
              출처: eval/output/eval_rows.csv, eval/output/qa_rows.csv,
              eval/output/eval_summary.md, eval/output/qa_summary.md. 이 화면은
              원본 파일을 읽기만 합니다.
            </p>
          </section>
        </>
      )}
      <section className="surface">
        <h2>실험 상세 및 실패 사례</h2>
        <div className="filters">
          <label>
            평가 종류
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setSystem("");
                setOffset(0);
              }}
            >
              <option value="analysis">이벤트 분석</option>
              <option value="qa">공시 질의응답</option>
            </select>
          </label>
          <label>
            모델 및 방식
            <select
              value={system}
              onChange={(e) => {
                setSystem(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">전체</option>
              {(kind === "analysis"
                ? data?.systems.map((s) => s.system)
                : data?.qa.map((q) => q.model)
              )?.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={failures}
              onChange={(e) => {
                setFailures(e.target.checked);
                setOffset(0);
              }}
            />
            실패 사례만 표시
          </label>
        </div>
        <QueryState
          pending={results.isPending}
          error={results.error}
          retry={() => void results.refetch()}
        />
        {results.data && (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>사건</th>
                    <th>모델 및 방식</th>
                    <th>관찰 결과</th>
                    <th>저장된 답변</th>
                  </tr>
                </thead>
                <tbody>
                  {results.data.items.map((r, i) => (
                    <tr key={`${r.event_id}-${r.system ?? r.model}-${i}`}>
                      <td>{r.event_id}</td>
                      <td>{r.system ?? r.model}</td>
                      <td>
                        {kind === "qa"
                          ? `답변 가능 라벨: ${r.kind} / 실제 답변: ${r.answerable}`
                          : `상태: ${r.status} / 검토: ${r.review || "미제공"} / 분류: ${r.cause_type}`}
                      </td>
                      <td className="failure-answer">
                        <details>
                          <summary>
                            {(r.analysis ?? r.answer).slice(0, 75)}…
                          </summary>
                          <p>{r.analysis ?? r.answer}</p>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>총 {results.data.total}건</span>
              <div>
                <button
                  className="secondary"
                  disabled={!offset}
                  onClick={() => setOffset(Math.max(0, offset - 10))}
                >
                  이전
                </button>
                <button
                  className="secondary"
                  disabled={offset + 10 >= results.data.total}
                  onClick={() => setOffset(offset + 10)}
                >
                  다음
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
