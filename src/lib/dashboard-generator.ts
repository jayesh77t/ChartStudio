import { aggregate, isIdentifierColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles } from "./kpi";
import type { ChartKind, ChartSpec, DashboardDefinition, DataRow, Widget } from "./types";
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
  const columns = Object.keys(rows[0] ?? {});
  if (!columns.length) throw new Error("The dataset does not contain any columns.");

  const profiles = profileColumns(rows);
  const profileByName = new Map(profiles.map((column) => [column.name, column]));
  const metrics = recommendedMeasuresFromProfiles(profiles, rows.length).map((name) => profileByName.get(name)).filter((column): column is ColumnProfile => Boolean(column));
  const dimensions = profiles
    .filter((column) => column.type !== "number" && column.unique >= 2 && column.unique <= 40 && !isIdentifierColumn(column.name) && !/birth/i.test(column.name))
    .sort((left, right) => Number(right.type === "date") - Number(left.type === "date") || dimensionPriority(left.name) - dimensionPriority(right.name) || left.unique - right.unique);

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
  if (widgets.filter((widget) => widget.kind === "kpi").length < 4) {
    widgets.push({ id: `${idPrefix}-kpi-completeness`, kind: "kpi", title: "Data completeness", field: "__completeness__", aggregation: "AVERAGE", format: "percent" });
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
  if (dimensions.length) {
    const chartDimensions = dimensions.slice(0, 5);
    const seriesDimension = dimensions.find((item) => item.type === "category" && item.unique >= 2 && item.unique <= 8);
    for (const [index, dimension] of chartDimensions.entries()) {
      const metric = metrics[index];
      const aggregation = metric ? preferredAggregation(metric.name) : "COUNT";
      const chartKind: ChartKind = dimension.type === "date"
        ? "line"
        : index === 1 && seriesDimension && seriesDimension.name !== dimension.name
          ? "stackedBar"
          : metric && aggregation === "SUM" && dimension.unique <= 5
            ? "donut"
            : dimension.unique > 8 || (!metric && index >= 2 && (index % 2 === 0 || dimension.unique > 6))
              ? "horizontalBar"
              : !metric && index >= 2 && index % 2 === 1 && dimension.unique <= 6
                ? "donut"
                : "bar";
      const title = metric ? `${aggregation === "AVERAGE" ? "Average" : "Total"} ${prettyColumnName(metric.name)} by ${prettyColumnName(dimension.name)}` : `Responses by ${prettyColumnName(dimension.name)}`;
      chartSpecs.push({
        id: `${idPrefix}-chart-${index + 1}`,
        title,
        kind: chartKind,
        xKey: dimension.name,
        yKey: metric?.name ?? dimension.name,
        ...(chartKind === "stackedBar" && seriesDimension && seriesDimension.name !== dimension.name ? { seriesKey: seriesDimension.name } : {}),
        aggregation,
        color: chartColors[index % chartColors.length],
        showLegend: chartKind === "stackedBar",
        showTooltip: true,
      });
    }
  } else if (metrics.length) {
    const metric = metrics[0];
    chartSpecs.push({
      id: `${idPrefix}-chart-1`,
      title: `${metric.name} distribution`,
      kind: "histogram",
      xKey: metric.name,
      yKey: metric.name,
      aggregation: preferredAggregation(metric.name),
      color: chartColors[0],
    });
  }

  for (const chart of chartSpecs) widgets.push({ id: `${chart.id}-widget`, kind: "chart", chartId: chart.id, wide: chart.kind === "line" || chart.kind === "histogram" });
  if (!chartSpecs.length) widgets.push({ id: `${idPrefix}-note-1`, kind: "text", title: "Add a useful chart dimension", body: "This dataset has no category or date column with a small enough number of distinct values for an automatic chart. You can still add charts from the chart builder." });

  const slicers = dimensions.filter((column) => column.unique >= 2 && column.unique <= 15).sort((left, right) => dimensionPriority(left.name) - dimensionPriority(right.name)).slice(0, 3).map((column) => column.name);
  const dashboard: DashboardDefinition = { id: `${idPrefix}-dashboard`, name: displayName(fileName), widgets, theme: "classic", slicers, filters: {} };
  return { charts: chartSpecs, dashboard };
}
