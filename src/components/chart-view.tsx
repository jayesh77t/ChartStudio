"use client";

import { lazy, Suspense, useMemo } from "react";
import type { ECharts } from "echarts";
import { buildChartOption } from "@/lib/charting";
import type { ChartSpec, DataRow } from "@/lib/types";

const ChartRenderer = lazy(() => import("./chart-renderer"));

export interface ChartViewProps {
  rows: DataRow[];
  chart: ChartSpec;
  className?: string;
  onReady?: (chart: ECharts) => void;
}

export function ChartView({ rows, chart, className = "", onReady }: ChartViewProps) {
  const { id, title, kind, xKey, yKey, seriesKey, aggregation, color, showLegend, showTooltip } = chart;
  const option = useMemo(() => buildChartOption(rows, chart), [rows, id, title, kind, xKey, yKey, seriesKey, aggregation, color, showLegend, showTooltip]);
  return (
    <div className={className}>
      <Suspense fallback={<div aria-label="Loading chart" style={{ width: "100%", height: "100%", minHeight: 180 }} />}>
        <ChartRenderer option={option} onReady={onReady} />
      </Suspense>
    </div>
  );
}

export function downloadChartImage(chart: ECharts | null, format: "png" | "svg", name: string) {
  if (!chart) return;
  const href = chart.getDataURL({ type: format, pixelRatio: 2, backgroundColor: "#ffffff", excludeComponents: ["toolbox"] });
  const link = document.createElement("a");
  link.href = href;
  link.download = `${name.trim().replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "chart"}.${format}`;
  link.click();
}
