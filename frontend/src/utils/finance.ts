import type { PricePoint } from "../api/contracts";
export function metric(
  value: number | null | undefined,
  kind: "percent" | "weight" | "bp",
) {
  if (value == null || !Number.isFinite(value)) return "—";
  const number = kind === "weight" ? value * 100 : value;
  const prefix = kind !== "weight" && number > 0 ? "+" : "";
  return `${prefix}${number.toFixed(2)}${kind === "bp" ? " bp" : "%"}`;
}
export function comparisonSeries(
  stock: PricePoint[],
  market: PricePoint[],
  view: "relative" | "price",
) {
  const dates = [...new Set([...stock, ...market].map((p) => p.date))].sort();
  const a = new Map(stock.map((p) => [p.date, p.value])),
    b = new Map(market.map((p) => [p.date, p.value]));
  const baseDate =
    dates.find(
      (d) =>
        a.get(d) != null && b.get(d) != null && a.get(d)! > 0 && b.get(d)! > 0,
    ) ?? null;
  const values = (map: Map<string, number | null>) =>
    dates.map((d) => {
      const value = map.get(d) ?? null;
      if (view === "price") return value;
      if (value === null || !baseDate) return null;
      return (value / map.get(baseDate)!) * 100;
    });
  return { dates, stock: values(a), market: values(b), baseDate };
}
export const contextKey = (
  id: string,
  selection: { provider: string; model: string; mode: string },
) => [id, selection.provider, selection.model, selection.mode] as const;
