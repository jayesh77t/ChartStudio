import type { EChartsOption } from "echarts";
import type { ChartKind, ChartSpec, DataRow } from "./types";
import { aggregate, inferColumnType, toNumber } from "./kpi";

const COLORS = ["#6c5ce7", "#51a5e8", "#f0a44b", "#40b98b", "#e27c9f", "#8e7ae8", "#47b4b2", "#d88c4a"];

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

function optionForKind(rows: DataRow[], spec: ChartSpec): EChartsOption {
  const xKey = spec.xKey || Object.keys(rows[0] ?? {})[0] || "Category";
  const yKey = spec.yKey || Object.keys(rows[0] ?? {})[1] || xKey;
  const groups = groupRows(rows, xKey);
  const labels = [...groups.keys()];
  if (["line", "area", "stackedArea", "stepLine"].includes(spec.kind) && inferColumnType(rows, xKey) === "date") {
    labels.sort((left, right) => Date.parse(left) - Date.parse(right));
  }
  const values = labels.map((label) => aggregate(groups.get(label)!.map((row) => row[yKey]), spec.aggregation));
  const base = {
    color: [spec.color || COLORS[0], ...COLORS.slice(1)],
    animationDuration: 650,
    textStyle: { fontFamily: "Inter, ui-sans-serif, sans-serif", color: "#7c8494" },
    tooltip: { show: spec.showTooltip !== false, trigger: "axis", backgroundColor: "#20243a", borderWidth: 0, textStyle: { color: "#fff", fontSize: 11 } },
    grid: { left: 45, right: 18, top: 24, bottom: 32, containLabel: true },
  } satisfies EChartsOption;

  if (["pie", "donut", "funnel", "treemap"].includes(spec.kind)) {
    const data = labels.map((name, index) => ({ name, value: values[index] }));
    if (spec.kind === "pie" || spec.kind === "donut") {
      return { ...base, tooltip: { show: spec.showTooltip !== false, trigger: "item", formatter: "{b}: {c} ({d}%)" }, legend: spec.showLegend === false ? undefined : { bottom: 0, icon: "circle", itemWidth: 7, textStyle: { fontSize: 10, color: "#8991a1" } }, series: [{ type: "pie", radius: spec.kind === "donut" ? ["48%", "72%"] : "72%", center: ["50%", "46%"], data, label: { show: false }, labelLine: { show: false }, emphasis: { scale: true, scaleSize: 8 } }] };
    }
    if (spec.kind === "funnel") return { ...base, tooltip: { show: spec.showTooltip !== false, trigger: "item", formatter: "{b}: {c}" }, series: [{ type: "funnel", left: "10%", width: "80%", top: 25, bottom: 15, sort: "descending", gap: 3, label: { show: true, position: "inside", color: "#fff", fontSize: 10 }, data }] };
    return { ...base, tooltip: { show: spec.showTooltip !== false, trigger: "item", formatter: "{b}: {c}" }, series: [{ type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, label: { show: true, color: "#fff", fontSize: 10 }, data }] };
  }

  if (spec.kind === "scatter" || spec.kind === "bubble") {
    const points = rows.map((row, index) => [toNumber(row[xKey]) ?? index, toNumber(row[yKey]) ?? 0, Math.max(6, Math.min(34, Math.sqrt(Math.abs(toNumber(row[spec.seriesKey || "Units"]) ?? 32)) * 2.2)), String(row[spec.seriesKey || "Region"] ?? "Series")]);
    return { ...base, tooltip: { show: spec.showTooltip !== false, trigger: "item", formatter: (p: unknown) => { const item = p as { value: number[] }; return `${xKey}: ${item.value[0]}<br/>${yKey}: ${item.value[1]}`; } }, xAxis: { type: "value", name: xKey, splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, yAxis: { type: "value", name: yKey, splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, series: [{ type: "scatter", data: points.map((point) => [point[0], point[1], point[2]]), symbolSize: spec.kind === "bubble" ? (value: number[]) => value[2] : 10, itemStyle: { opacity: .78 } }] };
  }

  if (spec.kind === "histogram") {
    const numbers = rows.map((row) => toNumber(row[yKey])).filter((value): value is number => value !== null);
    const min = Math.min(...numbers, 0);
    const max = Math.max(...numbers, 1);
    const binCount = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(numbers.length))));
    const width = (max - min || 1) / binCount;
    const bins = Array.from({ length: binCount }, (_, i) => ({ start: min + i * width, count: 0 }));
    numbers.forEach((value) => { const index = Math.min(binCount - 1, Math.floor((value - min) / width)); bins[index].count += 1; });
    return { ...base, xAxis: { type: "category", data: bins.map((bin) => Math.round(bin.start).toLocaleString()), axisLabel: { fontSize: 9 } }, yAxis: { type: "value", splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } }, series: [{ type: "bar", data: bins.map((bin) => bin.count), barMaxWidth: 38, itemStyle: { borderRadius: [4, 4, 0, 0] } }] };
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
      }), itemStyle: { borderRadius: [3, 3, 0, 0] }, barMaxWidth: 34 });
    }
  } else {
    series.push({ name: yKey, type: seriesType, data: values, smooth: line && spec.kind !== "stepLine", step: spec.kind === "stepLine" ? "middle" : undefined, symbol: line ? "circle" : undefined, symbolSize: line ? 6 : undefined, showSymbol: line, stack: spec.kind === "stackedArea" ? "total" : undefined, areaStyle: spec.kind === "area" || spec.kind === "stackedArea" ? { opacity: .14 } : undefined, itemStyle: { borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0] }, barMaxWidth: 38 });
  }
  return {
    ...base,
    tooltip: { ...base.tooltip as object, trigger: "axis" },
    legend: spec.showLegend === false ? undefined : spec.showLegend || series.length > 1 ? { top: 0, right: 10, textStyle: { fontSize: 9, color: "#8c93a2" } } : undefined,
    xAxis: horizontal ? { type: "value", splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } } : { type: "category", data: labels, axisTick: { show: false }, axisLine: { lineStyle: { color: "#e9eaf0" } }, axisLabel: { fontSize: 9, color: "#8e95a4" } },
    yAxis: horizontal ? { type: "category", data: labels, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { fontSize: 9, color: "#8e95a4" }, splitLine: { show: false } } : { type: "value", axisLabel: { fontSize: 9, color: "#9aa1af" }, splitLine: { lineStyle: { color: "#eff0f4", type: "dashed" } } },
    series: series as EChartsOption["series"],
  };
}

export function buildChartOption(rows: DataRow[], spec: ChartSpec): EChartsOption {
  if (!rows.length) return { title: { text: "Add data to see your chart", left: "center", top: "middle", textStyle: { fontSize: 12, color: "#9aa1af", fontWeight: 400 } } };
  return optionForKind(rows, spec);
}

export const CHART_KINDS: { value: ChartKind; label: string; icon: string }[] = [
  { value: "bar", label: "Bar", icon: "▥" }, { value: "line", label: "Line", icon: "⌁" }, { value: "pie", label: "Pie", icon: "◕" }, { value: "donut", label: "Donut", icon: "◉" }, { value: "area", label: "Area", icon: "▱" }, { value: "scatter", label: "Scatter", icon: "⠿" }, { value: "horizontalBar", label: "Horizontal bar", icon: "▤" }, { value: "stackedBar", label: "Stacked bar", icon: "▦" }, { value: "radar", label: "Radar", icon: "◈" }, { value: "treemap", label: "Treemap", icon: "▧" }, { value: "bubble", label: "Bubble", icon: "◌" }, { value: "histogram", label: "Histogram", icon: "▥" }, { value: "boxplot", label: "Box plot", icon: "⊞" }, { value: "funnel", label: "Funnel", icon: "▽" }, { value: "heatmap", label: "Heatmap", icon: "▩" }, { value: "stackedArea", label: "Stacked area", icon: "▱" }, { value: "stepLine", label: "Step line", icon: "⌁" },
];

