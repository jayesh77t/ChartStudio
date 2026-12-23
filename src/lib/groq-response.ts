import type { Aggregation, ChartKind } from "./types";

const aggregationAliases: Record<string, Aggregation> = {
  sum: "SUM",
  total: "SUM",
  average: "AVERAGE",
  avg: "AVERAGE",
  mean: "AVERAGE",
  count: "COUNT",
  "count distinct": "COUNT DISTINCT",
  "distinct count": "COUNT DISTINCT",
  distinct: "COUNT DISTINCT",
  min: "MIN",
  minimum: "MIN",
  max: "MAX",
  maximum: "MAX",
  median: "MEDIAN",
};

export function normalizeAggregation(value: unknown): Aggregation | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  return aggregationAliases[key] ?? null;
}

const chartAliases: Record<string, ChartKind> = {
  bar: "bar",
  column: "bar",
  columnchart: "bar",
  verticalbar: "bar",
  kpi: "bar",
  kpicard: "bar",
  metric: "bar",
  card: "bar",
  value: "bar",
  singlevalue: "bar",
  line: "line",
  linechart: "line",
  pie: "pie",
  piechart: "pie",
  donut: "donut",
  doughnut: "donut",
  doughnutchart: "donut",
  area: "area",
  areachart: "area",
  scatter: "scatter",
  scatterplot: "scatter",
  horizontalbar: "horizontalBar",
  horizontalbarchart: "horizontalBar",
  hbar: "horizontalBar",
  stackedbar: "stackedBar",
  stackedbarchart: "stackedBar",
  radar: "radar",
  radarchart: "radar",
  treemap: "treemap",
  bubble: "bubble",
  bubblechart: "bubble",
  histogram: "histogram",
  boxplot: "boxplot",
  box: "boxplot",
  boxplotchart: "boxplot",
  funnel: "funnel",
  funnelchart: "funnel",
  heatmap: "heatmap",
  heat: "heatmap",
  stackedarea: "stackedArea",
  stackedareachart: "stackedArea",
  stepline: "stepLine",
  step: "stepLine",
};

export function normalizeChartType(value: unknown, fallback: ChartKind = "bar"): ChartKind {
  if (typeof value !== "string") return fallback;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return chartAliases[key] ?? fallback;
}
