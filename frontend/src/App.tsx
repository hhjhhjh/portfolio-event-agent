import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import {
  ChartNoAxesCombined,
  FileSearch,
  LayoutDashboard,
  PanelLeftClose,
  FlaskConical,
} from "lucide-react";
import { api } from "./api/client";
import { WorkspaceContext } from "./components/workspace";
import { Notice, QueryState } from "./components/Status";
import { Overview } from "./pages/Overview";
const EventAnalysis = lazy(() =>
  import("./pages/EventAnalysis").then((module) => ({
    default: module.EventAnalysis,
  })),
);
const DisclosureQA = lazy(() =>
  import("./pages/DisclosureQA").then((module) => ({
    default: module.DisclosureQA,
  })),
);
const Evaluation = lazy(() =>
  import("./pages/Evaluation").then((module) => ({
    default: module.Evaluation,
  })),
);
export default function App() {
  const models = useQuery({ queryKey: ["models"], queryFn: api.models });
  const [picked, setPicked] = useState({ provider: "", model: "" });
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const provider =
    models.data?.providers.find((p) => p.provider === picked.provider) ??
    models.data?.providers[0];
  const model = provider?.models.includes(picked.model)
    ? picked.model
    : (provider?.models[0] ?? "");
  const selection =
    provider && models.data
      ? { provider: provider.provider, model, mode: models.data.mode }
      : null;
  const eventId = location.pathname.match(
    /^\/(analysis|disclosures)\/([^/]+)/,
  )?.[2];
  const section = location.pathname.startsWith("/evaluation")
    ? "평가 및 실험"
    : location.pathname.startsWith("/disclosures")
      ? "공시 질의응답"
      : location.pathname.startsWith("/analysis")
        ? "급변 사건 분석"
        : "이벤트 탐색";
  return (
    <div className={`workspace ${collapsed ? "sidebar-collapsed" : ""}`}>
      <a className="skip-link" href="#main">
        본문으로 이동
      </a>
      <aside className="sidebar">
        <Link to="/" className="brand">
          <div>
            <strong>portfolio</strong>
            <span>event agent</span>
          </div>
        </Link>
        <div className="sidebar-section-label">RESEARCH WORKSPACE</div>
        <nav aria-label="서비스 메뉴">
          <NavLink aria-label="이벤트 탐색" to="/" end>
            <LayoutDashboard size={18} />
            <span>이벤트 탐색</span>
          </NavLink>
          <Link
            aria-current={
              location.pathname.startsWith("/analysis") ? "page" : undefined
            }
            aria-label="급변 사건 분석"
            className={
              location.pathname.startsWith("/analysis") ? "active" : ""
            }
            to={eventId ? `/analysis/${eventId}` : "/"}
          >
            <ChartNoAxesCombined size={18} />
            <span>급변 사건 분석</span>
          </Link>
          <Link
            aria-current={
              location.pathname.startsWith("/disclosures") ? "page" : undefined
            }
            aria-label="공시 질의응답"
            className={
              location.pathname.startsWith("/disclosures") ? "active" : ""
            }
            to={eventId ? `/disclosures/${eventId}` : "/"}
          >
            <FileSearch size={18} />
            <span>공시 질의응답</span>
          </Link>
          <NavLink aria-label="평가 및 실험" to="/evaluation">
            <FlaskConical size={18} />
            <span>평가 및 실험</span>
          </NavLink>
        </nav>
        <div className="sidebar-context">
          <div className="sidebar-section-label">ANALYSIS CONTEXT</div>
          <span>데이터</span>
          <strong>SEC 공시 · 포트폴리오 사건</strong>
          <span>분석 기준</span>
          <strong>사건 당일 개장 전 공시</strong>
          <p>
            FINE 팀 프로젝트 기반
            <br />
            독립 고도화 저장소
          </p>
        </div>
        <div className="sidebar-footer">
          <span>근거를 확인하는 금융 리서치</span>
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "메뉴 펼치기" : "메뉴 접기"}
          >
            <PanelLeftClose size={17} />
          </button>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="topbar-title">
            <span>Workspace</span>
            <b>/</b>
            <strong>{section}</strong>
          </div>
          <div className="topbar-meta">
            <span>데이터 기준: 사건별 표시</span>
            <span
              className={`mode-label ${selection?.mode === "demo" ? "demo" : ""}`}
            >
              {selection?.mode === "demo"
                ? "DEMO · 합성 데이터"
                : selection?.mode === "live"
                  ? "LIVE · 외부 연결"
                  : "연결 확인 중"}
            </span>
          </div>
        </header>
        <div className="model-bar">
          <span>분석 모델</span>
          <label>
            <span className="sr-only">Provider</span>
            <select
              value={provider?.provider ?? ""}
              onChange={(e) =>
                setPicked({ provider: e.target.value, model: "" })
              }
            >
              {models.data?.providers.map((p) => (
                <option value={p.provider} key={p.provider}>
                  {p.provider}
                  {!p.configured ? " · 설정 필요" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">모델</span>
            <select
              value={model}
              onChange={(e) =>
                setPicked({
                  provider: provider?.provider ?? "",
                  model: e.target.value,
                })
              }
            >
              {provider?.models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <span className="muted small">
            사건 · Provider · 모델 · 실행 모드별로 결과를 구분합니다.
          </span>
        </div>
        <main id="main">
          <QueryState
            pending={models.isPending}
            error={models.error}
            retry={() => void models.refetch()}
          />
          {selection?.mode === "demo" && (
            <div className="demo-banner">
              <span className="badge warning">DEMO</span>
              <p>
                이벤트 · 차트 · 공시 · 답변은 모두 <strong>합성 예시</strong>
                입니다. DB와 LLM을 호출하지 않습니다. 평가 화면만 기존 FINE의
                저장 결과를 표시합니다.
              </p>
            </div>
          )}
          {selection && (
            <WorkspaceContext.Provider value={selection}>
              <Suspense
                fallback={
                  <div role="status" className="loading">
                    화면을 불러오고 있습니다.
                  </div>
                }
              >
                <Routes>
                  <Route path="/" element={<Overview />} />
                  <Route
                    path="/analysis/:eventId"
                    element={<EventAnalysis />}
                  />
                  <Route
                    path="/disclosures/:eventId"
                    element={<DisclosureQA />}
                  />
                  <Route path="/evaluation" element={<Evaluation />} />
                  <Route
                    path="*"
                    element={
                      <Notice tone="error">
                        화면을 찾을 수 없습니다.{" "}
                        <Link to="/">이벤트 탐색으로 이동</Link>
                      </Notice>
                    }
                  />
                </Routes>
              </Suspense>
            </WorkspaceContext.Provider>
          )}
        </main>
        <footer className="page-footer">
          <span>Portfolio Event Agent</span>
          <span>
            FINE 팀 프로젝트 기반 · 근거와 검증 결과를 함께 확인하세요.
          </span>
        </footer>
      </div>
    </div>
  );
}
