import { describe, it, expect } from "vitest";
import { displayDate, displayEastern } from "./dates";

describe("financial dates", () => {
  it("keeps date-only values and formats aware timestamps in New York", () => {
    expect(displayDate("2026-08-27")).toBe("2026.08.27");
    expect(displayEastern("2026-08-26T20:21:19Z")).toBe(
      "2026.08.26 16:21:19 ET",
    );
    expect(displayEastern("2026-01-29T14:30:00Z")).toBe(
      "2026.01.29 09:30:00 ET",
    );
    expect(displayEastern("2026-08-26T16:21:19")).toBe("접수 시각 미확인");
    expect(displayEastern(null)).toBe("접수 시각 미확인");
  });
});
