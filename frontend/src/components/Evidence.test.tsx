import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { CitedText, EvidencePanel } from "./Evidence";
import { safeSource } from "../utils/source";
import { ValidationBadge } from "./Status";
const items = [
  {
    chunk_id: "one",
    doc_id: "doc",
    document_key: "8-K",
    section_title: "Results",
    excerpt: "Revenue $12 billion",
    source_url: "https://www.sec.gov/Archives/edgar/data/1/test.htm",
    score: 0.8,
    cited: true,
  },
  {
    chunk_id: "two",
    doc_id: "doc",
    document_key: "8-K",
    section_title: "Outlook",
    excerpt: "Not cited",
    source_url: null,
    score: 0.7,
    cited: false,
  },
];
describe("evidence and validation", () => {
  it("links only actual citations to their evidence, and marks retrieved-only excerpts", () => {
    render(
      <>
        <CitedText
          text="실적입니다 [1]. 검색됐습니다 [2]."
          items={items}
          prefix="rag"
        />
        <EvidencePanel items={items} prefix="rag" />
      </>,
    );
    expect(
      screen.getByRole("link", { name: "인용 근거 1 확인" }),
    ).toHaveAttribute("href", "#rag-evidence-1");
    expect(
      screen.queryByRole("link", { name: "인용 근거 2 확인" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("검색됨 · 미인용")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "인용 근거 1 확인" }));
    expect(document.activeElement).toHaveAttribute("id", "rag-evidence-1");
  });
  it("shows failed review as a failure", () => {
    render(<ValidationBadge status="fail" />);
    expect(screen.getByText("검토 실패 · 추가 검토 필요")).toHaveClass(
      "negative",
    );
  });
  it("rejects unsafe document links", () => {
    expect(safeSource("javascript:alert(1)")).toBeNull();
    expect(safeSource("https://sec.gov.evil.test/")).toBeNull();
    expect(safeSource(items[0].source_url)).toContain("https://www.sec.gov/");
  });
});
it("renders Markdown without executing raw HTML or model links", () => {
  render(
    <CitedText
      text={"**실적** <img src=x onerror=alert(1)> [이동](javascript:alert(1))"}
      items={items}
      prefix="safe"
    />,
  );
  expect(screen.getByText("실적").tagName).toBe("STRONG");
  expect(document.querySelector("img")).toBeNull();
  expect(screen.queryByRole("link", { name: "이동" })).not.toBeInTheDocument();
});
