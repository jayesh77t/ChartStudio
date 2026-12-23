import { z } from "zod";
import type { ChartSpec, DashboardDefinition, DataRow } from "@/lib/types";
import { MAX_DATASET_ROWS } from "@/lib/limits";

export const dataRowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
export const chartConfigSchema = z.object({
  id: z.string().max(100),
  title: z.string().max(100),
  kind: z.enum(["bar", "line", "pie", "donut", "area", "scatter", "horizontalBar", "stackedBar", "radar", "treemap", "bubble", "histogram", "boxplot", "funnel", "heatmap", "stackedArea", "stepLine"]),
  xKey: z.string().max(100),
  yKey: z.string().max(100),
  seriesKey: z.string().max(100).optional(),
  aggregation: z.enum(["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  showLegend: z.boolean().optional(),
  showTooltip: z.boolean().optional(),
  tooltipFormat: z.enum(["number", "percent", "both"]).optional(),
  topN: z.number().int().min(1).max(100).optional(),
});
export const widgetSchema = z.discriminatedUnion("kind", [
  z.object({ id: z.string().max(100), kind: z.literal("chart"), chartId: z.string().max(100), wide: z.boolean().optional() }),
  z.object({ id: z.string().max(100), kind: z.literal("kpi"), title: z.string().max(100), field: z.string().max(100), aggregation: z.enum(["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"]), format: z.enum(["number", "currency", "percent"]).optional() }),
  z.object({ id: z.string().max(100), kind: z.literal("text"), title: z.string().max(100), body: z.string().max(1000) }),
]);
export const dashboardSchema = z.object({
  id: z.string().max(100),
  name: z.string().trim().min(1).max(100),
  widgets: z.array(widgetSchema).max(100),
  theme: z.enum(["classic", "ocean", "forest", "sunset", "slate", "berry", "mint", "sand", "lavender", "ember", "obsidian", "candy"]).optional(),
  slicers: z.array(z.string().max(100)).max(8).optional(),
  slicerStyles: z.record(z.string().max(100), z.enum(["dropdown", "buttons", "list"])).optional(),
  filters: z.record(z.string().max(100), z.string().max(300)).optional(),
});

export const projectSaveSchema = z.object({
  name: z.string().trim().min(1).max(100),
  fileName: z.string().trim().max(150).optional(),
  rows: z.array(dataRowSchema).max(MAX_DATASET_ROWS),
  charts: z.array(chartConfigSchema).max(50).default([]),
  dashboards: z.array(dashboardSchema).max(30).optional(),
  selectedDashboardId: z.string().max(100).optional(),
  widgets: z.array(widgetSchema).max(100).optional(),
});

export const projectPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  fileName: z.string().trim().max(150).optional(),
  rows: z.array(dataRowSchema).max(MAX_DATASET_ROWS).optional(),
  charts: z.array(chartConfigSchema).max(50).optional(),
  dashboards: z.array(dashboardSchema).max(30).optional(),
  selectedDashboardId: z.string().max(100).optional(),
  widgets: z.array(widgetSchema).max(100).optional(),
});

export type ProjectSavePayload = z.infer<typeof projectSaveSchema>;
export type ProjectPatchPayload = z.infer<typeof projectPatchSchema>;

export function validateProjectReferences(rows: DataRow[], charts: ChartSpec[], dashboards: DashboardDefinition[]): string | null {
  const columns = new Set(rows.flatMap((row) => Object.keys(row)));
  const derivedKpiFields = new Set(["__row_count__", "__completeness__"]);
  const chartIds = new Set<string>();
  for (const chart of charts) {
    if (chartIds.has(chart.id)) return "Chart IDs must be unique within a project.";
    chartIds.add(chart.id);
    if (!columns.has(chart.xKey) || !columns.has(chart.yKey) || (chart.seriesKey && !columns.has(chart.seriesKey))) return `Chart “${chart.title}” references a column that is not in this dataset.`;
  }
  const dashboardIds = new Set<string>();
  for (const dashboard of dashboards) {
    if (dashboardIds.has(dashboard.id)) return "Dashboard IDs must be unique within a project.";
    dashboardIds.add(dashboard.id);
    if (dashboard.slicers?.some((column) => !columns.has(column))) return `Dashboard “${dashboard.name}” references a slicer column that is not in this dataset.`;
    if (Object.keys(dashboard.slicerStyles ?? {}).some((column) => !columns.has(column))) return `Dashboard “${dashboard.name}” references a slicer column that is not in this dataset.`;
    if (Object.keys(dashboard.filters ?? {}).some((column) => !columns.has(column))) return `Dashboard “${dashboard.name}” references a filter column that is not in this dataset.`;
    for (const widget of dashboard.widgets) {
      if (widget.kind === "chart" && !chartIds.has(widget.chartId)) return `Dashboard “${dashboard.name}” contains a chart that is not in this project.`;
      if (widget.kind === "kpi" && !columns.has(widget.field) && !derivedKpiFields.has(widget.field)) return `Dashboard “${dashboard.name}” references a KPI column that is not in this dataset.`;
    }
  }
  return null;
}

