import { displayDate } from "../utils/dates";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { metric } from "../utils/finance";
import { QueryState } from "../components/Status";
export function Overview() {
  const [filters, setFilters] = useState({
    ticker: "",
    start: "",
    end: "",
    sort: "date",
    offset: 0,
  });
  const params = new URLSearchParams({
    limit: "10",
    offset: String(filters.offset),
    sort: filters.sort,
  });
  if (filters.ticker) params.set("ticker", filters.ticker);
  if (filters.start) params.set("start_date", filters.start);
  if (filters.end) params.set("end_date", filters.end);
  const query = useQuery({
    queryKey: ["events", params.toString()],
    queryFn: () => api.events(params),
  });
  const data = query.data;
  const update = (field: string, value: string) =>
    setFilters((current) => ({ ...current, [field]: value, offset: 0 }));
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">PORTFOLIO RESEARCH</div>
          <h1>이벤트 탐색</h1>
          <p>
            13F 공개 보유 내역에서 주가 급변 사건을 탐색하고, SEC 8-K 공시를
            근거로 RAG 브리핑과 질의응답을 확인하세요.
          </p>
        </div>
        <span className="workspace-tag">SEC 13F · 8-K</span>
      </div>
      <div className="scope-strip">
        <div>
          <span>조회된 사건</span>
          <strong>
            {data?.total ?? "—"}
            <small>건</small>
          </strong>
        </div>
        <div>
          <span>전체 대상 종목</span>
          <strong>
            {data?.tickers.length ?? "—"}
            <small>개</small>
          </strong>
        </div>
        <div className="date-scope">
          <span>조회 기간</span>
          <strong>
            {displayDate(data?.start_date)}
            <span> ~ </span>
            {displayDate(data?.end_date)}
          </strong>
        </div>
        <p>
          13F 기반 보유 비중과 포트폴리오 추정 기여도입니다.
          <br />
          포트폴리오 전체 수익률은 제공하지 않습니다.
        </p>
      </div>
      <details className="overview-method">
        <summary>분석 대상과 지표 안내</summary>
        <p>
          대상 종목: {data?.tickers.join(", ") ?? "조회 중"}. 전체 사건 기간은{" "}
          {displayDate(data?.dataset_start_date)} ~{" "}
          {displayDate(data?.dataset_end_date)}입니다. 조회 기간은 필터에
          해당하는 사건의 날짜 범위이며 주가·공시 수집 기간과 다를 수 있습니다.
        </p>
        <p>
          사건은 기존 파이프라인에 기록된 선정 규칙을 따릅니다. 초과 수익률은
          종목 수익률에서 IVV 수익률을 뺀 값이며 추정 기여도는 13F 보유 비중에
          종목 수익률을 곱한 값입니다. Alphabet은 두 주식 종류의 기여도를
          합산합니다.
        </p>
        <p>
          저장된 선정 기준:{" "}
          {data?.source === "synthetic_fixture"
            ? "합성 사건 · 실제 선정 결과가 아닙니다."
            : data?.selection_rules?.length
              ? data.selection_rules
                  .map((rule) => {
                    const match = rule.match(
                      /^abs\((abn_ret|ret)\)>=([\d.]+)(.*)$/,
                    );
                    return match
                      ? `${match[1] === "abn_ret" ? "초과 수익률" : "수익률"} 절댓값 ${Number(match[2]) * 100}% 이상${match[3]}`
                      : rule;
                  })
                  .join(" / ")
              : "선정 기준 미제공"}
        </p>
        <p>
          공시 검색은 급변일 7일 전부터 당일 09:30 ET 이전까지로 제한합니다.
          RAG는 검색한 공시 발췌를 인용하는 분석 방식입니다. 관련 가능성을
          설명하며 인과관계를 확정하지 않습니다.
        </p>
      </details>
      <section className="surface">
        <div className="section-heading">
          <h2>급변 사건 목록</h2>
          <span className="muted">
            {data?.source === "synthetic_fixture"
              ? "합성 데이터 · UI 시연"
              : "데이터베이스 · 계산 완료 사건"}
          </span>
        </div>
        <div className="filters">
          <label>
            종목
            <select
              value={filters.ticker}
              onChange={(e) => update("ticker", e.target.value)}
            >
              <option value="">전체 종목</option>
              {data?.tickers.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            시작일
            <input
              type="date"
              value={filters.start}
              onChange={(e) => update("start", e.target.value)}
            />
          </label>
          <label>
            종료일
            <input
              type="date"
              value={filters.end}
              onChange={(e) => update("end", e.target.value)}
            />
          </label>
          <label>
            정렬
            <select
              value={filters.sort}
              onChange={(e) => update("sort", e.target.value)}
            >
              <option value="date">최신 날짜순</option>
              <option value="contribution">기여도 내림차순</option>
              <option value="ret">수익률 내림차순</option>
            </select>
          </label>
          <button
            className="secondary"
            onClick={() =>
              setFilters({
                ticker: "",
                start: "",
                end: "",
                sort: "date",
                offset: 0,
              })
            }
          >
            필터 초기화
          </button>
        </div>
        <QueryState
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
        {data && (
          <>
            <div className="table-scroll">
              <table className="events-table">
                <thead>
                  <tr>
                    <th>날짜</th>
                    <th>종목</th>
                    <th>13F 기반 보유 비중</th>
                    <th>종목 수익률</th>
                    <th>시장 수익률</th>
                    <th>초과 수익률</th>
                    <th>추정 기여도</th>
                    <th>상태</th>
                    <th>
                      <span className="sr-only">분석 이동</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={row.id}>
                      <td>{displayDate(row.date)}</td>
                      <td>
                        <Link
                          className="ticker-link"
                          to={`/analysis/${encodeURIComponent(row.id)}`}
                        >
                          {row.ticker}
                        </Link>
                      </td>
                      <td>{metric(row.holding_weight, "weight")}</td>
                      {(
                        ["ret", "mkt_ret", "abn_ret", "contribution"] as const
                      ).map((key) => (
                        <td
                          key={key}
                          className={
                            row[key] == null
                              ? "muted"
                              : row[key]! > 0
                                ? "positive-text"
                                : row[key]! < 0
                                  ? "negative-text"
                                  : ""
                          }
                        >
                          {metric(
                            row[key],
                            key === "contribution" ? "bp" : "percent",
                          )}
                        </td>
                      ))}
                      <td>
                        <span className="badge">계산 완료</span>
                      </td>
                      <td>
                        <Link
                          to={`/analysis/${encodeURIComponent(row.id)}`}
                          className="text-link"
                        >
                          분석
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.items.length && (
              <div className="empty">
                조건에 맞는 사건이 없습니다. 필터를 변경하세요.
              </div>
            )}
            <div className="pagination">
              <span>
                총 {data.total}건 · {data.items.length ? filters.offset + 1 : 0}
                –{filters.offset + data.items.length}건 표시
              </span>
              <div>
                <button
                  className="secondary"
                  disabled={!filters.offset}
                  onClick={() =>
                    setFilters({
                      ...filters,
                      offset: Math.max(0, filters.offset - 10),
                    })
                  }
                >
                  이전
                </button>
                <button
                  className="secondary"
                  disabled={filters.offset + 10 >= data.total}
                  onClick={() =>
                    setFilters({ ...filters, offset: filters.offset + 10 })
                  }
                >
                  다음
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      <div className="method-note">
        <strong>분석 범위</strong>
        <p>
          사건 당일 뉴욕시간 09:30 이전, 7일 전 00:00 이후 접수된 공시에서 후보
          공시를 검색합니다. 공시와 주가 변동의 관련 가능성을 검토하며
          인과관계를 확정하지 않습니다.
        </p>
      </div>
    </>
  );
}
