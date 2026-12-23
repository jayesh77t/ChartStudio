import { withDateParts } from "./date-parts";
import { aggregate, isIdentifierColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles } from "./kpi";
import type { Aggregation, ChartKind, ChartSpec, DashboardDefinition, DataRow, SlicerStyle, Widget } from "./types";
import type { ColumnProfile } from "./kpi";

const chartColors = ["#6c5ce7", "#4794d4", "#309b73"];

function displayName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") ?? "";
  const clean = baseName.replace(/[_-]+/g, " ").trim();
  return clean ? `${clean[0].toUpperCase()}${clean.slice(1)} dashboard` : "Dataset dashboard";
}

function prettyColumnName(name: string): string {
  return name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dimensionPriority(name: string): number {
  if (/country|region|state|market/i.test(name)) return 0;
  if (/department|team|product|category|channel/i.test(name)) return 1;
  if (/device|gender|segment|status|type/i.test(name)) return 2;
  return 3;
}

export function generateDashboardFromRows(rows: DataRow[], fileName: string, idPrefix = "generated"): { charts: ChartSpec[]; dashboard: DashboardDefinition } {
  if (!rows.length) throw new Error("Upload a dataset before building a dashboard.");
  rows = withDateParts(rows);
  const columns = Object.keys(rows[0] ?? {});
  if (!columns.length) throw new Error("The dataset does not contain any columns.");

  const profiles = profileColumns(rows);
  const profileByName = new Map(profiles.map((column) => [column.name, column]));
  const metrics = recommendedMeasuresFromProfiles(profiles, rows.length).map((name) => profileByName.get(name)).filter((column): column is ColumnProfile => Boolean(column));
  const derivedDateColumns = new Set(profiles
    .filter((column) => / (year|month)$/i.test(column.name) && profileByName.get(column.name.replace(/ (year|month)$/i, ""))?.type === "date")
    .map((column) => column.name));
  const primaryDimensions: ColumnProfile[] = [];
  for (const column of profiles) {
    if (column.type === "number" || column.unique < 2 || column.unique > 40 || isIdentifierColumn(column.name) || /birth/i.test(column.name) || derivedDateColumns.has(column.name)) continue;
    if (column.type === "date" && !/ (year|month)$/i.test(column.name)) {
      const yearColumn = profileByName.get(`${column.name} Year`);
      if (yearColumn && yearColumn.unique >= 2 && yearColumn.unique <= 40) {
        if (!primaryDimensions.some((item) => item.name === yearColumn.name)) primaryDimensions.push(yearColumn);
        continue;
      }
    }
    primaryDimensions.push(column);
  }
  const dimensions = primaryDimensions.sort((left, right) => Number(right.type === "date") - Number(left.type === "date") || dimensionPriority(left.name) - dimensionPriority(right.name) || left.unique - right.unique);

  const widgets: Widget[] = [];
  widgets.push({ id: `${idPrefix}-kpi-responses`, kind: "kpi", title: "Responses", field: "__row_count__", aggregation: "COUNT", format: "number" });
  const kpiCandidates = [
    metrics.find((column) => /salary|income|revenue|sales|profit|amount/i.test(column.name)),
    metrics.find((column) => /score|importance|alignment|rating|satisfaction|likelihood/i.test(column.name)),
    metrics.find((column) => /age/i.test(column.name)),
    ...metrics,
  ].filter((column): column is ColumnProfile => Boolean(column));
  const selectedKpiFields = new Set<string>();
  for (const metric of kpiCandidates) {
    if (selectedKpiFields.has(metric.name) || widgets.filter((widget) => widget.kind === "kpi").length >= 4) continue;
    selectedKpiFields.add(metric.name);
    const aggregation = preferredAggregation(metric.name);
    widgets.push({ id: `${idPrefix}-kpi-${selectedKpiFields.size}`, kind: "kpi", title: `${aggregation === "AVERAGE" ? "Average" : "Total"} ${prettyColumnName(metric.name)}`, field: metric.name, aggregation, format: "number" });
  }
  const kpiCount = () => widgets.filter((widget) => widget.kind === "kpi").length;
  const kpiKeys = new Set(widgets.filter((widget): widget is Extract<Widget, { kind: "kpi" }> => widget.kind === "kpi").map((widget) => `${widget.field}|${widget.aggregation}`));
  const addKpi = (title: string, field: string, aggregation: Aggregation, format: "number" | "currency" | "percent" = "number") => {
    if (kpiCount() >= 4) return;
    const key = `${field}|${aggregation}`;
    if (kpiKeys.has(key)) return;
    kpiKeys.add(key);
    widgets.push({ id: `${idPrefix}-kpi-${kpiCount() + 1}`, kind: "kpi", title, field, aggregation, format });
  };
  addKpi("Data completeness", "__completeness__", "AVERAGE", "percent");
  for (const column of profiles) {
    if (kpiCount() >= 4) break;
    if (column.type === "number") {
      const aggregation = preferredAggregation(column.name);
      addKpi(`${aggregation === "AVERAGE" ? "Average" : "Total"} ${prettyColumnName(column.name)}`, column.name, aggregation);
    } else {
      addKpi(`Unique ${prettyColumnName(column.name)}`, column.name, "COUNT DISTINCT");
    }
  }
  for (const method of ["MAX", "MIN", "MEDIAN"] as const) {
    if (kpiCount() >= 4 || !metrics.length) break;
    const metric = metrics[0];
    addKpi(`${method === "MAX" ? "Highest" : method === "MIN" ? "Lowest" : "Median"} ${prettyColumnName(metric.name)}`, metric.name, method);
  }
  for (const method of ["COUNT", "COUNT DISTINCT", "MAX", "MIN"] as const) {
    if (kpiCount() >= 4) break;
    addKpi(`${prettyColumnName(columns[0])} ${method.toLowerCase()}`, columns[0], method);
  }

  const insightMetric = metrics.find((column) => /score|rating|satisfaction|importance|alignment|revenue|sales|profit|salary|income/i.test(column.name)) ?? metrics[0];
  const insightDimension = dimensions.find((column) => column.unique >= 2 && column.unique <= 12);
  if (insightMetric && insightDimension) {
    const grouped = new Map<string, DataRow[]>();
    for (const row of rows) {
      const label = String(row[insightDimension.name] ?? "Not set");
      const values = grouped.get(label) ?? [];
      values.push(row);
      grouped.set(label, values);
    }
    const aggregation = preferredAggregation(insightMetric.name);
    const ranked = [...grouped.entries()].map(([label, groupRows]) => ({
      label,
      count: groupRows.length,
      value: aggregate(groupRows.map((row) => row[insightMetric.name]), aggregation),
    })).sort((left, right) => right.value - left.value);
    const highest = ranked[0];
    const lowest = ranked.at(-1);
    if (highest && lowest) {
      const metricName = prettyColumnName(insightMetric.name);
      const valueLabel = aggregation === "AVERAGE" ? "average" : "total";
      const finding = highest.label === lowest.label
        ? `Across all records, ${highest.label} has the highest ${valueLabel} ${metricName} (${highest.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}, ${highest.count.toLocaleString()} records).`
        : `Across all records, ${highest.label} has the highest ${valueLabel} ${metricName} (${highest.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}); ${lowest.label} has the lowest (${lowest.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}).`;
      widgets.push({ id: `${idPrefix}-insight`, kind: "text", title: `Key finding · ${prettyColumnName(insightDimension.name)}`, body: finding });
    }
  }

  const chartSpecs: ChartSpec[] = [];
  const chartKeys = new Set<string>();
  const addChart = (spec: Omit<ChartSpec, "id" | "color">) => {
    if (chartSpecs.length >= 4) return;
    const key = `${spec.kind}|${spec.xKey}|${spec.yKey}|${spec.aggregation}|${spec.seriesKey ?? ""}`;
    if (chartKeys.has(key)) return;
    chartKeys.add(key);
    chartSpecs.push({ ...spec, id: `${idPrefix}-chart-${chartSpecs.length + 1}`, color: chartColors[chartSpecs.length % chartColors.length] });
  };
  const seriesDimension = dimensions.find((item) => item.type === "category" && item.unique >= 2 && item.unique <= 8);
  const usedKinds = new Set<ChartKind>();
  const pickKind = (preferred: ChartKind[], dimension: ColumnProfile): ChartKind => {
    const valid = preferred.filter((kind) => {
      if (usedKinds.has(kind)) return false;
      if (kind === "donut" && dimension.unique > 8) return false;
      if (kind === "stackedBar" && (!seriesDimension || seriesDimension.name === dimension.name)) return false;
      return true;
    });
    const fallback: ChartKind[] = dimension.type === "date" ? ["line", "bar"] : dimension.unique <= 8 ? ["bar", "horizontalBar", "donut"] : ["bar", "horizontalBar"];
    const pick = valid[0] ?? preferred[0] ?? fallback.find((kind) => !usedKinds.has(kind)) ?? fallback[0];
    usedKinds.add(pick);
    return pick;
  };
  for (const [index, dimension] of dimensions.slice(0, 4).entries()) {
    if (chartSpecs.length >= 4) break;
    const metric = metrics[index];
    const aggregation = metric ? preferredAggregation(metric.name) : "COUNT";
    const preferredKinds: ChartKind[] = dimension.type === "date"
      ? ["line", "bar"]
      : metric
        ? [
            ...(aggregation === "SUM" && dimension.unique <= 5 ? ["donut" as const] : []),
            "bar" as const,
            ...(seriesDimension && seriesDimension.name !== dimension.name ? ["stackedBar" as const] : []),
            "horizontalBar" as const,
            ...(dimension.unique <= 8 ? ["donut" as const] : []),
          ]
        : [
            ...(index >= 1 ? ["bar" as const, "horizontalBar" as const] : []),
            ...(dimension.unique > 6 ? ["horizontalBar" as const, "bar" as const] : ["bar" as const, "horizontalBar" as const, "donut" as const]),
            ...(seriesDimension && seriesDimension.name !== dimension.name ? ["stackedBar" as const] : []),
          ];
    const chartKind = pickKind(preferredKinds, dimension);
    const title = metric ? `${aggregation === "AVERAGE" ? "Average" : "Total"} ${prettyColumnName(metric.name)} by ${prettyColumnName(dimension.name)}` : `Responses by ${prettyColumnName(dimension.name)}`;
    addChart({
      title,
      kind: chartKind,
      xKey: dimension.name,
      yKey: metric?.name ?? dimension.name,
      ...(chartKind === "stackedBar" && seriesDimension && seriesDimension.name !== dimension.name ? { seriesKey: seriesDimension.name } : {}),
      aggregation,
      showLegend: chartKind === "stackedBar",
      showTooltip: true,
    });
  }
  for (const dimension of dimensions) {
    if (chartSpecs.length >= 4) break;
    const preferredKinds: ChartKind[] = [
      ...(dimension.unique <= 6 ? ["donut" as const, "bar" as const, "horizontalBar" as const] : ["bar" as const, "horizontalBar" as const, "donut" as const]),
      ...(seriesDimension && seriesDimension.name !== dimension.name ? ["stackedBar" as const] : []),
    ];
    const chartKind = pickKind(preferredKinds, dimension);
    addChart({
      title: `Responses by ${prettyColumnName(dimension.name)}`,
      kind: chartKind,
      xKey: dimension.name,
      yKey: dimension.name,
      ...(chartKind === "stackedBar" && seriesDimension && seriesDimension.name !== dimension.name ? { seriesKey: seriesDimension.name } : {}),
      aggregation: "COUNT",
      showLegend: chartKind === "stackedBar",
      showTooltip: true,
    });
  }
  for (const metric of metrics) {
    addChart({ title: `${prettyColumnName(metric.name)} distribution`, kind: "histogram", xKey: metric.name, yKey: metric.name, aggregation: preferredAggregation(metric.name), showTooltip: true });
  }
  for (const dimension of dimensions) {
    for (const metric of metrics) {
      const aggregation = preferredAggregation(metric.name);
      addChart({ title: `${aggregation === "AVERAGE" ? "Average" : "Total"} ${prettyColumnName(metric.name)} by ${prettyColumnName(dimension.name)}`, kind: dimension.type === "date" ? "line" : "bar", xKey: dimension.name, yKey: metric.name, aggregation, showTooltip: true });
    }
  }
  const otherDimensions = profiles.filter((column) => column.type !== "number" && column.unique >= 2 && !dimensions.some((item) => item.name === column.name));
  for (const dimension of otherDimensions) {
    addChart({ title: `Responses by ${prettyColumnName(dimension.name)}`, kind: "horizontalBar", xKey: dimension.name, yKey: dimension.name, aggregation: "COUNT", showTooltip: true });
  }
  const numericColumns = profiles.filter((column) => column.type === "number");
  for (const metric of numericColumns) {
    for (const aggregation of ["COUNT", "SUM", "AVERAGE", "MEDIAN"] as const) {
      if (chartSpecs.length >= 4) break;
      const key = `bar|${metric.name}|${metric.name}|${aggregation}|`;
      if (chartKeys.has(key)) continue;
      chartKeys.add(key);
      const label = aggregation === "COUNT" ? "Row count" : aggregation === "AVERAGE" ? "Average" : aggregation === "SUM" ? "Total" : "Median";
      chartSpecs.push({ id: `${idPrefix}-chart-${chartSpecs.length + 1}`, title: `${label} ${prettyColumnName(metric.name)} by value`, kind: "bar", xKey: metric.name, yKey: metric.name, aggregation, color: chartColors[chartSpecs.length % chartColors.length], showTooltip: true });
    }
  }
  const fallbackColumn = (profiles.find((column) => column.type !== "number") ?? profiles[0])?.name ?? columns[0];
  for (const aggregation of ["COUNT", "COUNT DISTINCT", "SUM", "AVERAGE"] as const) {
    if (chartSpecs.length >= 4) break;
    const key = `bar|${fallbackColumn}|${fallbackColumn}|${aggregation}|`;
    if (chartKeys.has(key)) continue;
    chartKeys.add(key);
    chartSpecs.push({ id: `${idPrefix}-chart-${chartSpecs.length + 1}`, title: `${prettyColumnName(fallbackColumn)} by ${aggregation.toLowerCase()}`, kind: "bar", xKey: fallbackColumn, yKey: fallbackColumn, aggregation, color: chartColors[chartSpecs.length % chartColors.length], showTooltip: true });
  }

  for (const chart of chartSpecs) widgets.push({ id: `${chart.id}-widget`, kind: "chart", chartId: chart.id, wide: chart.kind === "line" || chart.kind === "histogram" });
  if (!chartSpecs.length) widgets.push({ id: `${idPrefix}-note-1`, kind: "text", title: "Add a useful chart dimension", body: "This dataset has no category or date column with a small enough number of distinct values for an automatic chart. You can still add charts from the chart builder." });

  const slicers = dimensions.filter((column) => column.unique >= 2 && column.unique <= 15).sort((left, right) => dimensionPriority(left.name) - dimensionPriority(right.name)).slice(0, 3).map((column) => column.name);
  const slicerStyles: Record<string, SlicerStyle> = Object.fromEntries(slicers.map((column, index) => [column, (["buttons", "dropdown", "list"] as SlicerStyle[])[index % 3]]));
  const dashboard: DashboardDefinition = { id: `${idPrefix}-dashboard`, name: displayName(fileName), widgets, theme: "classic", slicers, slicerStyles, filters: {} };
  return { charts: chartSpecs, dashboard };
}
