import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceContext } from "../components/workspace";
import { Overview } from "./Overview";
import { EventAnalysis } from "./EventAnalysis";
import { DisclosureQA } from "./DisclosureQA";
import { api } from "../api/client";
import type { Analysis, QuestionAnswer } from "../api/contracts";
vi.mock("../api/client", () => ({
  api: {
    events: vi.fn(),
    event: vi.fn(),
    prices: vi.fn(),
    filings: vi.fn(),
    analyze: vi.fn(),
    ask: vi.fn(),
  },
}));
vi.mock("../components/PriceChart", () => ({
  PriceChart: ({ eventDate }: { eventDate: string }) => (
    <div data-testid="price-chart" data-event-date={eventDate}>
      차트 영역
    </div>
  ),
}));
const event = {
  id: "demo",
  ticker: "DEMO",
  date: "2026-09-04",
  event_status: "ready",
  holding_weight: 0.0625,
  contribution: 18.75,
  contrib_bp: 18.75,
  ret: 3,
  mkt_ret: 0.4,
  abn_ret: 2.6,
};
const selection = {
  provider: "demo",
  model: "synthetic-demo",
  mode: "demo" as const,
};
const result: Analysis = {
  event,
  prices: [],
  mode: "rag",
  evidence_status: "insufficient",
  cause_type: "unknown",
  analysis: "근거가 없어 보류했습니다.",
  evidence: [],
  filings: [],
  model: "synthetic-demo",
  number_check: { total: 0, matched: 0 },
  review: null,
  trace: ["완료"],
  rewritten: false,
  execution_mode: "demo",
  source: "synthetic_fixture",
  provider: "demo",
  requested_model: "synthetic-demo",
  elapsed_seconds: 0,
  validation_status: "insufficient",
};
function renderRoute(path: string, element: React.ReactNode, route: string) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <WorkspaceContext.Provider value={selection}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={element} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext.Provider>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.events).mockResolvedValue({
    items: [event],
    total: 1,
    tickers: ["DEMO"],
    start_date: event.date,
    end_date: event.date,
    source: "synthetic_fixture",
  });
  vi.mocked(api.event).mockResolvedValue(event);
  vi.mocked(api.prices).mockResolvedValue({
    stock: [],
    market: [],
    event_date: event.date,
    source: "synthetic_fixture",
  });
  vi.mocked(api.filings).mockResolvedValue({
    items: [],
    window_start: "2026-08-28",
    window_end_exclusive: "2026-09-04",
    timezone: "America/New_York",
    candidate_restricted: true,
    questions: ["다음 분기 매출 전망은?"],
  });
});
describe("workspace flows", () => {
  it("filters events and links to analysis", async () => {
    renderRoute("/", <Overview />, "/");
    expect(await screen.findByRole("link", { name: "DEMO" })).toHaveAttribute(
      "href",
      "/analysis/demo",
    );
    await userEvent.selectOptions(screen.getByLabelText("종목"), "DEMO");
    await waitFor(() =>
      expect(api.events).toHaveBeenLastCalledWith(expect.objectContaining({})),
    );
    expect(vi.mocked(api.events).mock.calls.at(-1)?.[0].get("ticker")).toBe(
      "DEMO",
    );
  });
  it("disables duplicate analysis and renders both modes for comparison", async () => {
    let finish: (r: Analysis) => void = () => {};
    vi.mocked(api.analyze)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce({
        ...result,
        mode: "baseline",
        analysis: "Baseline 비교 결과",
      });
    renderRoute("/analysis/demo", <EventAnalysis />, "/analysis/:eventId");
    const run = await screen.findByRole("button", { name: "RAG 예시 보기" });
    expect(await screen.findByTestId("price-chart")).toHaveAttribute(
      "data-event-date",
      "2026-09-04",
    );
    await userEvent.click(run);
    expect(run).toBeDisabled();
    fireEvent.click(run);
    expect(api.analyze).toHaveBeenCalledTimes(1);
    finish(result);
    expect(
      await screen.findByText("근거가 없어 보류했습니다."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Baseline 예시 보기" }),
    );
    expect(await screen.findByText("Baseline 비교 결과")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "동일 조건 비교" }),
    );
    expect(screen.getByText("근거가 없어 보류했습니다.")).toBeInTheDocument();
    expect(screen.getByText("Baseline 비교 결과")).toBeInTheDocument();
  });
  it("renders independent disclosure answers and preserves unsupported status", async () => {
    const answer: QuestionAnswer = {
      ...result,
      question: "다음 분기 매출 전망은?",
      answer: "데모 미지원 질문입니다.",
      answerable: false,
      supported: false,
    };
    vi.mocked(api.ask).mockResolvedValue(answer);
    renderRoute("/disclosures/demo", <DisclosureQA />, "/disclosures/:eventId");
    await userEvent.click(
      await screen.findByRole("button", { name: "다음 분기 매출 전망은?" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "저장된 답변 확인" }),
    );
    expect(await screen.findByText("데모 미지원 질문")).toBeInTheDocument();
    expect(screen.getByText(/각 질문은 독립적으로 처리/)).toBeInTheDocument();
  });
  it("renders a server failure and offers retry", async () => {
    vi.mocked(api.events).mockRejectedValueOnce(new Error("DB 조회 실패"));
    renderRoute("/", <Overview />, "/");
    expect(await screen.findByRole("alert")).toHaveTextContent("DB 조회 실패");
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(
      await screen.findByRole("link", { name: "DEMO" }),
    ).toBeInTheDocument();
  });
});

it("separates results when the selected model changes and restores the old model result", async () => {
  vi.mocked(api.analyze).mockResolvedValue({
    ...result,
    analysis: "모델 A의 저장 결과",
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const tree = (model: string) => (
    <QueryClientProvider client={client}>
      <WorkspaceContext.Provider value={{ ...selection, model }}>
        <MemoryRouter initialEntries={["/analysis/demo"]}>
          <Routes>
            <Route path="/analysis/:eventId" element={<EventAnalysis />} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext.Provider>
    </QueryClientProvider>
  );
  const ui = render(tree("model-a"));
  await userEvent.click(
    await screen.findByRole("button", { name: "RAG 예시 보기" }),
  );
  expect(await screen.findByText("모델 A의 저장 결과")).toBeInTheDocument();
  ui.rerender(tree("model-b"));
  expect(screen.queryByText("모델 A의 저장 결과")).not.toBeInTheDocument();
  expect(screen.getByText("RAG 결과가 없습니다.")).toBeInTheDocument();
  ui.rerender(tree("model-a"));
  expect(screen.getByText("모델 A의 저장 결과")).toBeInTheDocument();
});
it("exposes the candidate SEC source even when no RAG evidence has been generated", async () => {
  vi.mocked(api.filings).mockResolvedValue({
    items: [
      {
        id: "doc",
        title: "ABC 8-K",
        url: "https://www.sec.gov/Archives/example.htm",
      },
    ],
    window_start: "2026-08-28",
    window_end_exclusive: "2026-09-04",
    timezone: "America/New_York",
    candidate_restricted: true,
    questions: [],
  });
  renderRoute("/analysis/demo", <EventAnalysis />, "/analysis/:eventId");
  expect(
    await screen.findByRole("link", { name: "ABC 8-K · SEC 원문" }),
  ).toHaveAttribute("href", "https://www.sec.gov/Archives/example.htm");
});
