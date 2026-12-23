export type CellValue = string | number | boolean | null;
export type DataRow = Record<string, CellValue>;

export type ChartKind =
  | "bar" | "line" | "pie" | "donut" | "area" | "scatter"
  | "horizontalBar" | "stackedBar" | "radar" | "treemap" | "bubble"
  | "histogram" | "boxplot" | "funnel" | "heatmap" | "stackedArea" | "stepLine";

export type Aggregation = "SUM" | "AVERAGE" | "COUNT" | "COUNT DISTINCT" | "MIN" | "MAX" | "MEDIAN";
export type SlicerStyle = "dropdown" | "buttons" | "list";
export type DashboardTheme = "classic" | "ocean" | "forest" | "sunset" | "slate" | "berry" | "mint" | "sand" | "lavender" | "ember" | "obsidian" | "candy";

export interface ChartSpec {
  id: string;
  title: string;
  kind: ChartKind;
  xKey: string;
  yKey: string;
  seriesKey?: string;
  aggregation: Aggregation;
  color: string;
  showLegend?: boolean;
  showTooltip?: boolean;
  tooltipFormat?: "number" | "percent" | "both";
  topN?: number;
}

export type Widget =
  | { id: string; kind: "chart"; chartId: string; wide?: boolean }
  | { id: string; kind: "kpi"; title: string; field: string; aggregation: Aggregation; format?: "number" | "currency" | "percent" }
  | { id: string; kind: "text"; title: string; body: string };

export interface DashboardDefinition {
  id: string;
  name: string;
  widgets: Widget[];
  theme?: DashboardTheme;
  slicers?: string[];
  slicerStyles?: Record<string, SlicerStyle>;
  filters?: Record<string, string>;
}

export interface ColumnSummary {
  name: string;
  type: "number" | "date" | "category";
  nulls: number;
  unique: number;
  min?: number;
  max?: number;
  average?: number;
}

export interface DatasetSummary {
  rowCount: number;
  columns: ColumnSummary[];
  sample: DataRow[];
}

export type AiMode = "charts" | "insights";

export interface AiRecommendation {
  name: string;
  description: string;
  column: string;
  dimension?: string;
  aggregation: Aggregation;
  chartType: ChartKind;
}

export interface AiInsight {
  title: string;
  finding?: string;
  suggestion?: string;
}

export interface AiDashboardSuggestion {
  title: string;
  charts: { title: string; dimension: string; metric: string; aggregation: Aggregation; chartType: ChartKind }[];
}

export interface AiKpiSuggestion {
  title: string;
  field: string;
  aggregation: Aggregation;
  format: "number" | "currency" | "percent";
}

export interface AiMessage {
  role: "assistant" | "user";
  text: string;
  recommendations?: AiRecommendation[];
  kpis?: AiKpiSuggestion[];
  insights?: AiInsight[];
  dashboard?: AiDashboardSuggestion;
}

