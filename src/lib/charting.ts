import type { EChartsOption } from "echarts";
import type { ChartKind, ChartSpec, DataRow } from "./types";
import { aggregate, inferColumnType, toNumber } from "./kpi";

export const DEFAULT_PALETTE = ["#6c5ce7", "#51a5e8", "#f0a44b", "#40b98b", "#e27c9f", "#8e7ae8", "#47b4b2", "#d88c4a"];
const COLORS = DEFAULT_PALETTE;

function chartColors(spec: ChartSpec, palette: string[]): string[] {
  const source = palette.length ? palette : COLORS;
  const first = spec.color || source[0] || COLORS[0];
  const rest = [...source.filter((color) => color !== first), ...COLORS.filter((color) => color !== first && !source.includes(color))];
  const list = [first, ...rest];
  return Array.from({ length: Math.max(8, list.length) }, (_, index) => list[index % list.length]);
}

type TooltipFormat = NonNullable<ChartSpec["tooltipFormat"]>;

export function formatChartNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return (Math.round(value * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function formatChartPercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total === 0) return "0%";
  return `${(Math.round((part / total) * 10000) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

function formatTooltipNumber(value: number, total: number, format: TooltipFormat): string {
  if (format === "percent") return formatChartPercent(value, total);
  if (format === "both") return `${formatChartNumber(value)} (${formatChartPercent(value, total)})`;
  return formatChartNumber(value);
}

const MONTH_ORDER = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function labelRank(label: string): { group: number; value: number; text: string } {
  const clean = label.trim().toLowerCase();
  if (/^-?\d+(\.\d+)?$/.test(clean)) return { group: 0, value: Number(clean), text: clean };
  const range = clean.match(/^(\d+)\s*(?:[-–—]|to)\s*\d*\+?$/) ?? clean.match(/^(\d+)\+$/);
  if (range) return { group: 1, value: Number(range[1]), text: clean };
  const month = MONTH_ORDER.findIndex((name) => clean === name || clean.startsWith(`${name} `) || clean.startsWith(`${name}-`) || clean.startsWith(`${name}/`));
  if (month >= 0) {
    const year = clean.match(/\b(\d{4})\b/)?.[1];
    return { group: 2, value: month + (year ? Number(year) * 12 : 0), text: clean };
  }
  return { group: 3, value: 0, text: clean };
}

function compareCategoryLabels(left: string, right: string): number {
  const a = labelRank(left);
  const b = labelRank(right);
  if (a.group !== b.group) return a.group - b.group;
  if (a.group < 3) return a.value - b.value || a.text.localeCompare(b.text);
  return left.localeCompare(right);
}

function groupRows(rows: DataRow[], key: string): Map<string, DataRow[]> {
  const groups = new Map<string, DataRow[]>();
  for (const row of rows) {
    const label = String(row[key] ?? "Not set");
    const current = groups.get(label) ?? [];
    current.push(row);
    groups.set(label, current);
  }
  return groups;
}

function quartile(sorted: number[], ratio: number): number {
  const position = (sorted.length - 1) * ratio;
  const base = Math.floor(position);
  const rest = position - base;
  return sorted[base + 1] === undefined ? sorted[base] : sorted[base] + rest * (sorted[base + 1] - sorted[base]);
}

function optionForKind(rows: DataRow[], spec: ChartSpec, palette: string[] = COLORS, showValues = false): EChartsOption {
  const xKey = spec.xKey || Object.keys(rows[0] ?? {})[0] || "Category";
  const yKey = spec.yKey || Object.keys(rows[0] ?? {})[1] || xKey;
  const groups = groupRows(rows, xKey);
  let labels = [...groups.keys()];
  const isDateAxis = inferColumnType(rows, xKey) === "date";
  if (isDateAxis) {
    labels.sort((left, right) => Date.parse(left) - Date.parse(right));
  } else {
    labels.sort(compareCategoryLabels);
  }
  let values = labels.map((label) => aggregate(groups.get(label)!.map((row) => row[yKey]), spec.aggregation));
  if (spec.topN && spec.topN > 0 && labels.length > spec.topN) {
    const kept = labels
      .map((label, index) => ({ label, value: values[index], index }))
      .sort((left, right) => right.value - left.value || left.index - right.index)
      .slice(0, spec.topN)
      .sort((left, right) => isDateAxis ? left.index - right.index : right.value - left.value || left.index - right.index);
    labels = kept.map((item) => item.label);
    values = kept.map((item) => item.value);
  }
  const base = {
    color: chartColors(spec, palette),
    animationDuration: 650,
    textStyle: { fontFamily: "Inter, ui-sans-serif, sans-serif", color: "#7c8494" },
    tooltip: { show: spec.showTooltip !== false, trigger: "axis", backgroundColor: "#20243a", borderWidth: 0, textStyle: { color: "#fff", fontSize: 11 }, valueFormatter: (value: unknown) => typeof value === "number" ? formatChartNumber(value) : String(value ?? "") },
    grid: { left: 45, right: 18, top: 24, bottom: 32, containLabel: true },
  } satisfies EChartsOption;

  if (["pie", "donut", "funnel", "treemap"].includes(spec.kind)) {
    const data = labels.map((name, index) => ({ name, value: values[index] }));
    const total = values.reduce((sum, value) => sum + value, 0);
    const itemTooltip = (format: TooltipFormat) => ({ show: spec.showTooltip !== false, trigger: "item" as const, formatter: (p: unknown) => { const item = p as { name?: string; value?: number }; return `${item.name ?? ""}: ${formatTooltipNumber(Number(item.value ?? 0), total, format)}`; } });
    if (spec.kind === "pie" || spec.kind === "donut") {
      return { ...base, tooltip: itemTooltip(spec.tooltipFormat ?? "both"), legend: spec.showLegend === false ? undefined : { bottom: 0, icon: "circle", itemWidth: 7, textStyle: { fontSize: 10, color: "#8991a1" } }, series: [{ type: "pie", radius: spec.kind === "donut" ? ["48%", "72%"] : "72%", center: ["50%", "46%"], data, label: showValues ? { show: true, formatter: "{b}\n{c}", fontSize: 9, color: "#6f7787", lineHeight: 13 } : { show: false }, labelLine: { show: showValues }, emphasis: { scale: true, scaleSize: 8 } }] };
    }
    if (spec.kind === "funnel") return { ...base, tooltip: itemTooltip(spec.tooltipFormat ?? "number"), series: [{ type: "funnel", left: "10%", width: "80%", top: 25, bottom: 15, sort: "descending", gap: 3, label: { show: true, position: "inside", color: "#fff", fontSize: 10 }, data }] };
    return { ...base, tooltip: itemTooltip(spec.tooltipFormat ?? "number"), series: [{ type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, label: { show: true, color: "#fff", fontSize: 10 }, data }] };
  }

  if (spec.kind === "scatter" || spec.kind === "bubble") {
    const points = rows.map((row, index) => [toNumber(row[xKey]) ?? index, toNumber(row[yKey]) ?? 0, Math.max(6, Math.min(34, Math.sqrt(Math.abs(toNumber(row[spec.seriesKey || "Units"]) ?? 32)) * 2.2)), String(row[spec.seriesKey || "Region"] ?? "Series")]);
    return { ...base, tooltip: { show: spec.showTooltip !== false, trigger: "item", formatter: (p: unknown) => { const item = p as { value: number[] }; return `${xKey}: ${formatChartNumber(item.value[0])}<br/>${yKey}: ${formatChartNumber(item.value[1])}`; } }, xAxis: { type: "value", name: xKey, splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, yAxis: { type: "value", name: yKey, splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, series: [{ type: "scatter", data: points.map((point) => [point[0], point[1], point[2]]), symbolSize: spec.kind === "bubble" ? (value: number[]) => value[2] : 10, itemStyle: { opacity: .78 } }] };
  }

  if (spec.kind === "histogram") {
    const numbers = rows.map((row) => toNumber(row[yKey])).filter((value): value is number => value !== null);
    const min = Math.min(...numbers, 0);
    const max = Math.max(...numbers, 1);
    const binCount = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(numbers.length))));
    const width = (max - min || 1) / binCount;
    const bins = Array.from({ length: binCount }, (_, i) => ({ start: min + i * width, count: 0 }));
    numbers.forEach((value) => { const index = Math.min(binCount - 1, Math.floor((value - min) / width)); bins[index].count += 1; });
    return { ...base, xAxis: { type: "category", data: bins.map((bin) => Math.round(bin.start).toLocaleString()), axisLabel: { fontSize: 9 } }, yAxis: { type: "value", splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, series: [{ type: "bar", colorBy: "data", data: bins.map((bin) => bin.count), label: showValues ? { show: true, position: "top", fontSize: 8, color: "#7c8494" } : undefined, barMaxWidth: 38, itemStyle: { borderRadius: [4, 4, 0, 0] } }] };
  }

  if (spec.kind === "boxplot") {
    const boxData = labels.map((label) => {
      const sorted = (groups.get(label) ?? []).map((row) => toNumber(row[yKey])).filter((value): value is number => value !== null).sort((a, b) => a - b);
      return sorted.length ? [sorted[0], quartile(sorted, .25), quartile(sorted, .5), quartile(sorted, .75), sorted[sorted.length - 1]] : [0, 0, 0, 0, 0];
    });
    return { ...base, xAxis: { type: "category", data: labels, axisLabel: { fontSize: 9 } }, yAxis: { type: "value", splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, series: [{ type: "boxplot", data: boxData, itemStyle: { borderColor: spec.color, color: `${spec.color}30` } }] };
  }

  if (spec.kind === "heatmap") {
    const secondKey = spec.seriesKey || Object.keys(rows[0] ?? {})[1] || xKey;
    const yLabels = [...new Set(rows.map((row) => String(row[secondKey] ?? "Not set")))];
    const points: [number, number, number][] = [];
    labels.forEach((label, xIndex) => yLabels.forEach((yLabel, yIndex) => {
      const matched = (groups.get(label) ?? []).filter((row) => String(row[secondKey] ?? "Not set") === yLabel);
      if (matched.length) points.push([xIndex, yIndex, aggregate(matched.map((row) => row[yKey]), spec.aggregation)]);
    }));
    const max = Math.max(...points.map((point) => point[2]), 1);
    return { ...base, grid: { left: 60, right: 24, top: 15, bottom: 45 }, tooltip: { show: spec.showTooltip !== false, position: "top" }, xAxis: { type: "category", data: labels, splitArea: { show: true }, axisLabel: { fontSize: 9 } }, yAxis: { type: "category", data: yLabels, splitArea: { show: true }, axisLabel: { fontSize: 9 } }, visualMap: { min: 0, max, calculable: false, orient: "horizontal", left: "center", bottom: 0, show: false, inRange: { color: ["#f3f1ff", spec.color] } }, series: [{ type: "heatmap", data: points, label: { show: false }, emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "#999" } } }] };
  }

  if (spec.kind === "radar") {
    const max = Math.max(...values, 1) * 1.2;
    return { ...base, tooltip: { show: spec.showTooltip !== false, trigger: "item" }, radar: { indicator: labels.map((name) => ({ name, max })), radius: "65%", splitArea: { areaStyle: { color: ["#fafaff", "#fff"] } }, axisName: { color: "#7d8595", fontSize: 9 } }, series: [{ type: "radar", data: [{ value: values, name: yKey }], areaStyle: { opacity: .14 }, lineStyle: { width: 2 }, symbolSize: 4 }] };
  }

  const horizontal = spec.kind === "horizontalBar";
  const line = spec.kind === "line" || spec.kind === "area" || spec.kind === "stackedArea" || spec.kind === "stepLine";
  const seriesType = line ? "line" : "bar";
  const series: Record<string, unknown>[] = [];
  const valueLabel = showValues && (line ? labels.length <= 16 : labels.length <= 30)
    ? { show: true, position: line ? "top" : horizontal ? "right" : "top", fontSize: 8, color: "#7c8494", formatter: (item: { value?: unknown }) => formatChartNumber(Number(item.value ?? 0)) }
    : undefined;
  if (spec.seriesKey && ["bar", "line", "area", "horizontalBar", "stackedBar", "stackedArea", "stepLine"].includes(spec.kind)) {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const name = String(row[spec.seriesKey] ?? "Other");
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const rankedNames = [...counts.entries()].sort((left, right) => right[1] - left[1]).map(([name]) => name);
    const topNames = rankedNames.slice(0, rankedNames.length > 12 ? 11 : 12);
    const topNameSet = new Set(topNames);
    const seriesNames = rankedNames.length > 12 ? [...topNames, "Other"] : rankedNames;
    for (const name of seriesNames) {
      const lineSeries = ["line", "area", "stackedArea", "stepLine"].includes(spec.kind);
      const stacked = spec.kind === "stackedBar" || spec.kind === "stackedArea";
      series.push({ name, type: lineSeries ? "line" : "bar", stack: stacked ? "total" : undefined, smooth: lineSeries && spec.kind !== "stepLine", step: spec.kind === "stepLine" ? "middle" : undefined, areaStyle: ["area", "stackedArea"].includes(spec.kind) ? { opacity: .14 } : undefined, data: labels.map((label) => {
        const slice = (groups.get(label) ?? []).filter((row) => {
          const seriesName = String(row[spec.seriesKey!] ?? "Other");
          return (topNameSet.has(seriesName) ? seriesName : "Other") === name;
        });
        return aggregate(slice.map((row) => row[yKey]), spec.aggregation);
      }), label: valueLabel, itemStyle: { borderRadius: horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0] }, barMaxWidth: 34 });
    }
  } else {
    series.push({ name: yKey, type: seriesType, colorBy: line ? undefined : "data", data: values, label: valueLabel, smooth: line && spec.kind !== "stepLine", step: spec.kind === "stepLine" ? "middle" : undefined, symbol: line ? "circle" : undefined, symbolSize: line ? 6 : undefined, showSymbol: line, stack: spec.kind === "stackedArea" ? "total" : undefined, areaStyle: spec.kind === "area" || spec.kind === "stackedArea" ? { opacity: .14 } : undefined, itemStyle: { borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0] }, barMaxWidth: 38 });
  }
  const tooltipFormat = spec.tooltipFormat ?? "number";
  const seriesTotals = new Map<string, number>();
  for (const item of series) {
    const name = String(item.name ?? yKey);
    const data = Array.isArray(item.data) ? item.data as unknown[] : [];
    seriesTotals.set(name, data.reduce<number>((sum, value) => sum + Number(value || 0), 0));
  }
  return {
    ...base,
    tooltip: {
      ...base.tooltip as object,
      trigger: "axis",
      formatter: (params: unknown) => {
        const items = (Array.isArray(params) ? params : [params]) as { axisValueLabel?: string; axisValue?: string | number; name?: string; seriesName?: string; value?: unknown; marker?: string }[];
        const header = items[0]?.axisValueLabel ?? String(items[0]?.axisValue ?? items[0]?.name ?? "");
        const lines = items.map((item) => {
          const name = item.seriesName ?? yKey;
          const raw = Array.isArray(item.value) ? item.value[item.value.length - 1] : item.value;
          const value = Number(raw ?? 0);
          return `${item.marker ?? ""}${name}: ${formatTooltipNumber(value, seriesTotals.get(name) ?? 0, tooltipFormat)}`;
        });
        return [header, ...lines].filter(Boolean).join("<br/>");
      },
    },
    legend: spec.showLegend === false ? undefined : spec.showLegend || series.length > 1 ? { top: 0, right: 10, textStyle: { fontSize: 9, color: "#8c93a2" } } : undefined,
    xAxis: horizontal ? { type: "value", splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } } : { type: "category", data: labels, axisTick: { show: false }, axisLine: { lineStyle: { color: "#e9eaf0" } }, axisLabel: { fontSize: 9, color: "#8e95a4" } },
    yAxis: horizontal ? { type: "category", data: labels, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { fontSize: 9, color: "#8e95a4" }, splitLine: { show: false } } : { type: "value", axisLabel: { fontSize: 9, color: "#9aa1af" }, splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } },
    series: series as EChartsOption["series"],
  };
}

const optionCache = new WeakMap<DataRow[], Map<string, EChartsOption>>();

function optionKey(spec: ChartSpec, palette: string[], showValues: boolean): string {
  const paletteKey = palette === COLORS ? "default" : palette.join(",");
  return `${spec.kind}|${spec.xKey}|${spec.yKey}|${spec.seriesKey ?? ""}|${spec.aggregation}|${spec.color}|${spec.showLegend ?? ""}|${spec.showTooltip ?? ""}|${spec.tooltipFormat ?? ""}|${spec.topN ?? ""}|${paletteKey}|${showValues ? "labels" : ""}`;
}

export function buildChartOption(rows: DataRow[], spec: ChartSpec, palette: string[] = COLORS, showValues = false): EChartsOption {
  if (!rows.length) return { title: { text: "Add data to see your chart", left: "center", top: "middle", textStyle: { fontSize: 12, color: "#9aa1af", fontWeight: 400 } } };
  const key = optionKey(spec, palette, showValues);
  const cache = optionCache.get(rows);
  const cached = cache?.get(key);
  if (cached) return cached;
  const option = optionForKind(rows, spec, palette, showValues);
  const target = cache ?? new Map<string, EChartsOption>();
  target.set(key, option);
  if (!cache) optionCache.set(rows, target);
  return option;
}

export const CHART_KINDS: { value: ChartKind; label: string; icon: string }[] = [
  { value: "bar", label: "Bar", icon: "▥" }, { value: "line", label: "Line", icon: "⌁" }, { value: "pie", label: "Pie", icon: "◕" }, { value: "donut", label: "Donut", icon: "◉" }, { value: "area", label: "Area", icon: "▱" }, { value: "scatter", label: "Scatter", icon: "⠿" }, { value: "horizontalBar", label: "Horizontal bar", icon: "▤" }, { value: "stackedBar", label: "Stacked bar", icon: "▦" }, { value: "radar", label: "Radar", icon: "◈" }, { value: "treemap", label: "Treemap", icon: "▧" }, { value: "bubble", label: "Bubble", icon: "◌" }, { value: "histogram", label: "Histogram", icon: "▥" }, { value: "boxplot", label: "Box plot", icon: "⊞" }, { value: "funnel", label: "Funnel", icon: "▽" }, { value: "heatmap", label: "Heatmap", icon: "▩" }, { value: "stackedArea", label: "Stacked area", icon: "▱" }, { value: "stepLine", label: "Step line", icon: "⌁" },
];

