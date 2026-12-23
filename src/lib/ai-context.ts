import { withDateParts } from "./date-parts";
import { aggregate, formatNumber, isIdentifierColumn, isTimeColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles } from "./kpi";
import type { Aggregation, CellValue, ChartSpec, DataRow, DashboardDefinition } from "./types";

const DATE_DIMENSION_LIMIT = 80;
const CATEGORY_DIMENSION_LIMIT = 24;
const CATEGORY_SERIES_LIMIT = 8;
const MAX_MEASURES = 3;
const MAX_DIMENSIONS = 6;
const MAX_GROUPS = MAX_MEASURES * MAX_DIMENSIONS;

export interface InsightGroup {
  dimension: string;
  metric: string;
  aggregation: Aggregation;
  series: { label: string; value: number }[];
}

export interface InsightDashboard {
  name: string;
  kpis: { title: string; value: string }[];
  charts: string[];
}

export interface InsightContext {
  groups: InsightGroup[];
  dashboards: InsightDashboard[];
}

export interface ExistingItemSummary {
  kpis: { title: string; field: string; aggregation: Aggregation; format: string }[];
  charts: { title: string; dimension: string; metric: string; aggregation: Aggregation; chartType: string }[];
}

function isTimeDimension(column: { name: string; type: string }): boolean {
  return column.type === "date" || isTimeColumn(column.name);
}

function compareDateLabels(left: string, right: string): number {
  const a = Date.parse(left);
  const b = Date.parse(right);
  if (!Number.isNaN(a) && !Number.isNaN(b)) return a - b;
  if (!Number.isNaN(a)) return -1;
  if (!Number.isNaN(b)) return 1;
  return left.localeCompare(right, undefined, { numeric: true });
}

export function buildExistingSummary(charts: ChartSpec[], dashboards: DashboardDefinition[]): ExistingItemSummary {
  const kpis = new Map<string, ExistingItemSummary["kpis"][number]>();
  const existingCharts = new Map<string, ExistingItemSummary["charts"][number]>();
  for (const dashboard of dashboards) {
    for (const widget of dashboard.widgets) {
      if (widget.kind === "kpi") {
        const key = `${widget.field}|${widget.aggregation}`.toLowerCase();
        if (!kpis.has(key)) kpis.set(key, { title: clip(widget.title, 120), field: widget.field, aggregation: widget.aggregation, format: widget.format ?? "number" });
      }
      if (widget.kind === "chart") {
        const chart = charts.find((item) => item.id === widget.chartId);
        if (!chart) continue;
        const key = `${chart.kind}|${chart.aggregation}|${chart.yKey}|${chart.xKey ?? ""}`.toLowerCase();
        if (!existingCharts.has(key)) existingCharts.set(key, { title: clip(chart.title, 120), dimension: chart.xKey ?? "", metric: chart.yKey, aggregation: chart.aggregation, chartType: chart.kind });
      }
    }
  }
  return { kpis: [...kpis.values()].slice(0, 60), charts: [...existingCharts.values()].slice(0, 60) };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function buildInsightContext(inputRows: DataRow[], charts: ChartSpec[], dashboards: DashboardDefinition[]): InsightContext {
  const rows = withDateParts(inputRows);
  const profiles = profileColumns(rows);
  const profileNames = new Set(profiles.map((column) => column.name));
  const chartDimensions = new Set(charts.map((chart) => {
    const year = `${chart.xKey} Year`;
    return profileNames.has(year) ? year : chart.xKey;
  }));
  const dimensions = profiles
    .filter((column) => {
      if (column.type === "number" || isIdentifierColumn(column.name) || column.unique < 2) return false;
      if (!isTimeDimension(column)) return column.unique <= CATEGORY_DIMENSION_LIMIT;
      if (column.unique > DATE_DIMENSION_LIMIT) return false;
      if (chartDimensions.has(column.name)) return true;
      if (/update|updated|created|submitted/i.test(column.name)) return false;
      if (/ month$/i.test(column.name)) return false;
      return !profileNames.has(`${column.name} Year`);
    })
    .sort((left, right) => Number(chartDimensions.has(right.name)) - Number(chartDimensions.has(left.name))
      || Number(isTimeDimension(right)) - Number(isTimeDimension(left)))
    .slice(0, MAX_DIMENSIONS);
  const numericMeasures = new Set(profiles
    .filter((column) => column.type === "number" && !isIdentifierColumn(column.name) && !isTimeColumn(column.name))
    .map((column) => column.name));
  const preferredMeasures = new Set<string>();
  for (const dashboard of dashboards) {
    for (const widget of dashboard.widgets) {
      if (widget.kind !== "chart") continue;
      const chart = charts.find((item) => item.id === widget.chartId);
      if (chart && numericMeasures.has(chart.yKey)) preferredMeasures.add(chart.yKey);
    }
  }
  const measures = [...preferredMeasures, ...recommendedMeasuresFromProfiles(profiles, rows.length)]
    .filter((name, index, list) => list.indexOf(name) === index && numericMeasures.has(name))
    .slice(0, MAX_MEASURES);
  const groups: InsightGroup[] = [];
  for (const metric of measures) {
    const aggregation = preferredAggregation(metric);
    for (const dimension of dimensions) {
      if (groups.length >= MAX_GROUPS) break;
      const byLabel = new Map<string, CellValue[]>();
      for (const row of rows) {
        const label = String(row[dimension.name] ?? "Not set");
        const values = byLabel.get(label);
        if (values) values.push(row[metric]);
        else byLabel.set(label, [row[metric]]);
      }
      const entries = [...byLabel.entries()];
      const limited = isTimeDimension(dimension)
        ? entries.sort((left, right) => compareDateLabels(left[0], right[0]))
        : entries.sort((left, right) => aggregate(right[1], aggregation) - aggregate(left[1], aggregation)).slice(0, CATEGORY_SERIES_LIMIT);
      if (!limited.length) continue;
      groups.push({
        dimension: dimension.name,
        metric,
        aggregation,
        series: limited.map(([label, values]) => ({ label: clip(label, 120), value: round(aggregate(values, aggregation)) })),
      });
    }
    if (groups.length >= MAX_GROUPS) break;
  }

  const dashboardSummaries: InsightDashboard[] = dashboards.slice(0, 6).map((dashboard) => ({
    name: clip(dashboard.name, 100),
    kpis: dashboard.widgets.flatMap((widget) => {
      if (widget.kind !== "kpi") return [];
      const value = aggregate(rows.map((row) => row[widget.field]), widget.aggregation);
      const formatted = widget.field === "__row_count__" ? String(rows.length) : widget.field === "__completeness__" ? `${value.toFixed(1)}%` : formatNumber(value, { compact: true });
      return [{ title: clip(widget.title, 120), value: clip(formatted, 60) }];
    }).slice(0, 24),
    charts: dashboard.widgets.flatMap((widget) => {
      if (widget.kind !== "chart") return [];
      const chart = charts.find((item) => item.id === widget.chartId);
      return chart ? [`${clip(chart.title, 100)}: ${chart.aggregation}(${chart.yKey}) by ${chart.xKey}${chart.seriesKey ? ` split by ${chart.seriesKey}` : ""} (${chart.kind})`] : [];
    }).slice(0, 24),
  }));

  return { groups, dashboards: dashboardSummaries };
}
