export type CellValue = string | number | boolean | null;
export type DataRow = Record<string, CellValue>;

export type ChartKind =
  | "bar" | "line" | "pie" | "donut" | "area" | "scatter"
  | "horizontalBar" | "stackedBar" | "radar" | "treemap" | "bubble"
  | "histogram" | "boxplot" | "funnel" | "heatmap" | "stackedArea" | "stepLine";

export type Aggregation = "SUM" | "AVERAGE" | "COUNT" | "COUNT DISTINCT" | "MIN" | "MAX" | "MEDIAN";
export type DashboardTheme = "classic" | "ocean" | "forest" | "sunset" | "slate";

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

