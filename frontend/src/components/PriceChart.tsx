import { useEffect, useMemo, useRef, useState } from "react";
import { init, use as registerCharts } from "echarts/core";
import { LineChart } from "echarts/charts";
import {
  TooltipComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { PricePoint } from "../api/contracts";
import { displayDate } from "../utils/dates";
import { comparisonSeries } from "../utils/finance";
registerCharts([
  LineChart,
  TooltipComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);
export function PriceChart({
  stock,
  market,
  eventDate,
  synthetic,
}: {
  stock: PricePoint[];
  market: PricePoint[];
  eventDate: string;
  synthetic: boolean;
}) {
  const [view, setView] = useState<"relative" | "price">("relative");
  const ref = useRef<HTMLDivElement>(null);
  const series = useMemo(
    () => comparisonSeries(stock, market, view),
    [stock, market, view],
  );
  useEffect(() => {
    if (!ref.current) return;
    const chart = init(ref.current);
    chart.setOption({
      animation: false,
      color: ["#294f73", "#a3adb9"],
      textStyle: { fontFamily: "inherit" },
      tooltip: { trigger: "axis", confine: true },
      legend: { top: 0, right: 8, itemWidth: 18, itemHeight: 3 },
      grid: { top: 44, left: 56, right: 22, bottom: 40 },
      xAxis: {
        type: "category",
        data: series.dates,
        axisLine: { lineStyle: { color: "#dfe5ec" } },
        axisTick: { show: false },
        axisLabel: { color: "#64748b", formatter: (v: string) => v.slice(5) },
      },
      yAxis: {
        type: "value",
        scale: true,
        splitNumber: 4,
        axisLabel: { color: "#64748b" },
        splitLine: { lineStyle: { color: "#edf0f4" } },
      },
      series: [
        {
          name: synthetic ? "합성 종목" : "선택 종목",
          type: "line",
          data: series.stock,
          connectNulls: false,
          symbol: "circle",
          symbolSize: 5,
          lineStyle: { width: 2.5 },
          markArea: {
            silent: true,
            itemStyle: { color: "rgba(148, 163, 184, 0.12)" },
            label: { show: false },
            data: series.dates.some((day) => day > eventDate)
              ? [[{ xAxis: eventDate }, { xAxis: series.dates.at(-1) }]]
              : [],
          },
          markLine: {
            silent: true,
            symbol: "none",
            label: { formatter: "이벤트", color: "#294f73" },
            lineStyle: { color: "#64748b", type: "dashed" },
            data: [{ xAxis: eventDate }],
          },
        },
        {
          name: synthetic ? "합성 시장 기준" : "IVV",
          type: "line",
          data: series.market,
          connectNulls: false,
          symbol: "circle",
          symbolSize: 4,
          lineStyle: { width: 2, type: "dashed" },
        },
      ],
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(ref.current);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [series, eventDate, synthetic]); // Chart lifecycle follows the values, not object identity.
  return (
    <section className="chart-section">
      <div className="section-heading">
        <div>
          <h3>종목 · 시장 성과</h3>
          <p className="muted small">
            {view === "relative"
              ? `공통 기준일 ${series.baseDate ? displayDate(series.baseDate) : "없음"} = 100`
              : synthetic
                ? "합성 가격 · 임의 단위"
                : "저장된 가격 · 원본 가격 단위"}
            {synthetic ? " · 합성 시계열" : ""}
          </p>
        </div>
        <div className="segmented" aria-label="차트 표시 방식">
          <button
            aria-pressed={view === "relative"}
            onClick={() => setView("relative")}
          >
            상대 성과
          </button>
          <button
            aria-pressed={view === "price"}
            onClick={() => setView("price")}
          >
            {synthetic ? "가격" : "실제 가격"}
          </button>
        </div>
      </div>
      {!stock.length ? (
        <div className="empty">종목 가격 데이터가 없습니다.</div>
      ) : view === "relative" && !series.baseDate ? (
        <div className="empty">
          공통 기준일이 없어 상대 성과를 계산할 수 없습니다. 가격 보기에서
          확인하세요.
        </div>
      ) : (
        <div
          className="price-chart"
          role="img"
          aria-label="종목과 시장 비교 차트"
          ref={ref}
        />
      )}
      {!market.length && <p className="muted">시장 데이터가 없습니다.</p>}
      <p className="chart-note">
        이벤트 세로선 오른쪽 음영 구간은 사후 성과 확인용입니다. 급변일 이후
        주가는 분석 프롬프트에 포함되지 않습니다. 공시는 당일 09:30 ET 이전으로
        제한하며 결측 날짜는 연결하지 않습니다.
      </p>
      <details>
        <summary>차트 데이터 표</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>날짜</th>
                <th>종목</th>
                <th>시장</th>
              </tr>
            </thead>
            <tbody>
              {series.dates.map((day, i) => (
                <tr key={day}>
                  <td>
                    {displayDate(day)}
                    {day > eventDate
                      ? " · 사후 확인용"
                      : day === eventDate
                        ? " · 분석 기준일"
                        : ""}
                  </td>
                  <td>{series.stock[i]?.toFixed(2) ?? "—"}</td>
                  <td>{series.market[i]?.toFixed(2) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
