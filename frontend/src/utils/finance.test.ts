import { describe, expect, it } from "vitest";
import { comparisonSeries, metric } from "./finance";
import { analysisSchema } from "../api/contracts";
describe("financial contracts", () => {
  it("formats percent returns once, fractional weights as percent and contribution as bp", () => {
    expect(metric(8.7379, "percent")).toBe("+8.74%");
    expect(metric(0.062489, "weight")).toBe("6.25%");
    expect(metric(54.6, "bp")).toBe("+54.60 bp");
    expect(metric(null, "percent")).toBe("—");
  });
  it("normalizes both series on the first common nonzero date without filling missing values", () => {
    const series = comparisonSeries(
      [
        { date: "2026-01-01", value: 10 },
        { date: "2026-01-02", value: 20 },
        { date: "2026-01-03", value: 30 },
      ],
      [
        { date: "2026-01-02", value: 40 },
        { date: "2026-01-04", value: 44 },
      ],
      "relative",
    );
    expect(series.baseDate).toBe("2026-01-02");
    expect(series.stock).toEqual([50, 100, 150, null]);
    expect(series.market.slice(0, 3)).toEqual([null, 100, null]);
    expect(series.market[3]).toBeCloseTo(110);
  });
  it("does not invent a common normalization baseline", () => {
    expect(
      comparisonSeries(
        [{ date: "a", value: 10 }],
        [{ date: "b", value: 10 }],
        "relative",
      ).baseDate,
    ).toBeNull();
    expect(
      comparisonSeries([{ date: "a", value: null }], [], "price").stock,
    ).toEqual([null]);
  });
  it("rejects an incompatible API result", () =>
    expect(
      analysisSchema.safeParse({ analysis: "missing evidence contract" })
        .success,
    ).toBe(false));
});
