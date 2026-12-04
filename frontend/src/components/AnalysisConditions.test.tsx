import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { EvidenceStatus, AnalysisConditions } from "./AnalysisConditions";

it("distinguishes missing evidence from an absent company event", () => {
  render(<EvidenceStatus reason="missing_filings" />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "기업 관련 사건이 없었다는 뜻은 아닙니다",
  );
});

it("shows exact eastern cutoff and incomplete holdings verification without inventing dates", () => {
  render(
    <AnalysisConditions
      data={{
        items: [],
        window_start: "2026-05-29T00:00:00-04:00",
        window_end_exclusive: "2026-06-05T09:30:00-04:00",
        timezone: "America/New_York",
        candidate_restricted: true,
        questions: [],
        holding_context: { status: "unverified_same_day" },
        candidate_integrity: {
          status: "ineligible",
          eligible_doc_ids: [],
          candidate_count: 1,
          issues: [
            {
              doc_id: "late",
              reason: "outside_window",
              accepted_at: "2026-06-05T10:36:56-04:00",
            },
          ],
          window_start: "2026-05-29T00:00:00-04:00",
          window_end_exclusive: "2026-06-05T09:30:00-04:00",
        },
      }}
    />,
  );
  expect(screen.getByText(/2026.06.05 09:30:00 ET/)).toBeInTheDocument();
  expect(screen.getByText(/공시 시간 조건 불충족/)).toBeInTheDocument();
  expect(screen.getByText(/검증 미완료/)).toBeInTheDocument();
  expect(
    screen.queryByText(/SEC 접수 시각 확인 · 사건 개장 전 공개/),
  ).not.toBeInTheDocument();
});
