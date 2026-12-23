import { aggregate, isIdentifierColumn, isTimeColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles, toNumber } from "./kpi";
import type { Aggregation, ChartSpec, DataRow, Widget } from "./types";

export interface DashboardInsight {
  id: string;
  title: string;
  headline: string;
  headlineLabel: string;
  badge: string;
  tone: "up" | "down" | "neutral";
  finding: string;
}

function prettyName(name: string) {
  return name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatInsightNumber(value: number, compact = false): string {
  if (!Number.isFinite(value)) return "0";
  if (compact && Math.abs(value) >= 10000) {
    return value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function signPrefix(value: number) {
  return value > 0 ? "+" : "";
}

function groupValues(rows: DataRow[], dimension: string, metric: string, method: Aggregation) {
  const groups = new Map<string, DataRow[]>();
  for (const row of rows) {
    const label = String(row[dimension] ?? "Not set");
    const group = groups.get(label);
    if (group) group.push(row);
    else groups.set(label, [row]);
  }
  return [...groups.entries()]
    .map(([label, group]) => ({ label, count: group.length, value: aggregate(group.map((row) => row[metric]), method) }))
    .filter((item) => Number.isFinite(item.value))
    .sort((left, right) => right.value - left.value);
}

function isAdditive(method: Aggregation) {
  return method === "SUM" || method === "COUNT" || method === "COUNT DISTINCT";
}

function medianOf(values: number[]) {
  if (!values.length) return 0;
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

function correlation(rows: DataRow[], left: string, right: string) {
  const pairs: [number, number][] = [];
  for (const row of rows) {
    const a = toNumber(row[left]);
    const b = toNumber(row[right]);
    if (a !== null && b !== null) pairs.push([a, b]);
  }
  if (pairs.length < 10) return null;
  let sumA = 0, sumB = 0;
  for (const [a, b] of pairs) { sumA += a; sumB += b; }
  const meanA = sumA / pairs.length;
  const meanB = sumB / pairs.length;
  let cov = 0, varA = 0, varB = 0;
  for (const [a, b] of pairs) {
    const da = a - meanA;
    const db = b - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  if (varA === 0 || varB === 0) return null;
  return cov / Math.sqrt(varA * varB);
}

export function buildDashboardInsights(input: {
  rows: DataRow[];
  filteredRows: DataRow[];
  widgets: Widget[];
  charts: ChartSpec[];
  filters?: Record<string, string>;
}): DashboardInsight[] {
  const { filteredRows, widgets, charts } = input;
  if (!filteredRows.length) return [];
  const total = filteredRows.length;
  const columns = profileColumns(filteredRows);
  const byName = new Map(columns.map((column) => [column.name, column]));
  const metrics = recommendedMeasuresFromProfiles(columns, total)
    .map((name) => byName.get(name))
    .filter((column): column is NonNullable<typeof column> => Boolean(column));
  const dimensions = columns.filter((column) => column.type === "category" && !isIdentifierColumn(column.name) && !isTimeColumn(column.name) && column.unique >= 2 && column.unique <= 12);
  const insights: DashboardInsight[] = [];

  const additiveMetric = metrics.find((column) => preferredAggregation(column.name) === "SUM");
  if (additiveMetric) {
    let best: { dimension: string; groups: ReturnType<typeof groupValues>; share: number } | null = null;
    for (const dimension of dimensions.slice(0, 4)) {
      const groups = groupValues(filteredRows, dimension.name, additiveMetric.name, "SUM");
      if (groups.length < 2) continue;
      const sum = groups.reduce((acc, item) => acc + item.value, 0);
      const share = sum > 0 ? (groups[0].value / sum) * 100 : 0;
      if (!best || share > best.share) best = { dimension: dimension.name, groups, share };
    }
    if (best && best.share >= 35 && best.groups.length >= 2) {
      const top = best.groups[0];
      const next = best.groups[1];
      const bottom = best.groups.at(-1)!;
      const nextShare = (next.value / best.groups.reduce((acc, item) => acc + item.value, 0)) * 100;
      const metricName = prettyName(additiveMetric.name);
      insights.push({
        id: "concentration",
        title: `Concentration · ${prettyName(best.dimension)}`,
        headline: `${best.share.toFixed(1)}%`,
        headlineLabel: `${metricName} held by ${top.label}`,
        badge: "top share",
        tone: "neutral",
        finding: `${top.label} holds ${best.share.toFixed(1)}% of total ${metricName} (${formatInsightNumber(top.value)}). ${next.label} is next with ${nextShare.toFixed(1)}%, and ${bottom.label} has the least (${formatInsightNumber(bottom.value)}). One group carries most of the result.`,
      });
    }
  }

  const averagedMetric = metrics.find((column) => preferredAggregation(column.name) === "AVERAGE");
  if (averagedMetric) {
    let best: { dimension: string; groups: ReturnType<typeof groupValues>; gap: number; overall: number } | null = null;
    for (const dimension of dimensions.slice(0, 4)) {
      const groups = groupValues(filteredRows, dimension.name, averagedMetric.name, "AVERAGE");
      if (groups.length < 2) continue;
      const overall = aggregate(filteredRows.map((row) => row[averagedMetric.name]), "AVERAGE");
      const gap = overall !== 0 ? ((groups[0].value - groups.at(-1)!.value) / Math.abs(overall)) * 100 : 0;
      if (!best || gap > best.gap) best = { dimension: dimension.name, groups, gap, overall };
    }
    if (best && best.gap >= 8 && best.groups.length >= 2) {
      const top = best.groups[0];
      const bottom = best.groups.at(-1)!;
      const metricName = prettyName(averagedMetric.name);
      const dimName = prettyName(best.dimension);
      insights.push({
        id: "biggest-gap",
        title: `Biggest gap · ${metricName} by ${dimName}`,
        headline: `${best.gap.toFixed(1)}%`,
        headlineLabel: `gap between ${top.label} and ${bottom.label}`,
        badge: `${top.label} highest`,
        tone: "up",
        finding: `${top.label} has the highest average ${metricName} at ${formatInsightNumber(top.value)}, which is ${best.gap.toFixed(1)}% above ${bottom.label} at ${formatInsightNumber(bottom.value)}. The overall average is ${formatInsightNumber(best.overall)}.`,
      });
    }
  }

  for (const metric of metrics.slice(0, 2)) {
    const numbers = filteredRows.map((row) => toNumber(row[metric.name])).filter((value): value is number => value !== null);
    if (numbers.length < 10) continue;
    const mean = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
    const median = medianOf(numbers);
    if (median === 0) continue;
    const diff = ((mean - median) / Math.abs(median)) * 100;
    if (Math.abs(diff) < 15) continue;
    const metricName = prettyName(metric.name);
    insights.push({
      id: `skew-${metric.name}`,
      title: `Uneven values · ${metricName}`,
      headline: formatInsightNumber(median, true),
      headlineLabel: `median ${metricName}`,
      badge: `${signPrefix(diff)}${diff.toFixed(1)}% average vs median`,
      tone: diff > 0 ? "up" : "down",
      finding: `Half of the records are below ${formatInsightNumber(median)} and half are above. The average is ${formatInsightNumber(mean)}, ${Math.abs(diff).toFixed(1)}% ${diff > 0 ? "higher" : "lower"} than the median, so ${diff > 0 ? "a few large values pull the average up" : "a few small values pull the average down"}.`,
    });
    break;
  }

  if (metrics.length >= 2) {
    let strongest: { left: string; right: string; r: number } | null = null;
    const pairs: { left: string; right: string; r: number }[] = [];
    for (let i = 0; i < Math.min(metrics.length, 4); i++) {
      for (let j = i + 1; j < Math.min(metrics.length, 4); j++) {
        const r = correlation(filteredRows, metrics[i].name, metrics[j].name);
        if (r === null) continue;
        pairs.push({ left: metrics[i].name, right: metrics[j].name, r });
        if (!strongest || Math.abs(r) > Math.abs(strongest.r)) strongest = { left: metrics[i].name, right: metrics[j].name, r };
      }
    }
    if (strongest) {
      const strength = Math.abs(strongest.r);
      const leftName = prettyName(strongest.left);
      const rightName = prettyName(strongest.right);
      const rText = `${strongest.r >= 0 ? "+" : ""}${strongest.r.toFixed(2)}`;
      if (strength >= 0.3) {
        insights.push({
          id: "link",
          title: `Link · ${leftName} and ${rightName}`,
          headline: rText,
          headlineLabel: "correlation (-1 to +1)",
          badge: strength >= 0.6 ? "strong link" : "moderate link",
          tone: "neutral",
          finding: `When ${leftName} goes up, ${rightName} tends to go ${strongest.r >= 0 ? "up" : "down"} too (r = ${rText}). This is the strongest link between your numeric columns.`,
        });
      }
      const weakest = [...pairs].sort((a, b) => Math.abs(a.r) - Math.abs(b.r))[0];
      if (weakest && Math.abs(weakest.r) < 0.15) {
        const aName = prettyName(weakest.left);
        const bName = prettyName(weakest.right);
        insights.push({
          id: "no-link",
          title: `No strong link in numeric data`,
          headline: `${weakest.r >= 0 ? "+" : ""}${weakest.r.toFixed(2)}`,
          headlineLabel: `weakest pair: ${aName} and ${bName}`,
          badge: "weak link",
          tone: "neutral",
          finding: `No numeric columns move together strongly. The weakest pair is ${aName} and ${bName} (r = ${weakest.r.toFixed(2)}), so one does not predict the other. Changes come from group differences, not from this link.`,
        });
      }
    }
  }

  const splitColumn = columns.find((column) => {
    if (isIdentifierColumn(column.name) || isTimeColumn(column.name) || column.unique !== 2) return false;
    const values = new Set(filteredRows.map((row) => String(row[column.name] ?? "")).filter(Boolean));
    return values.size === 2;
  });
  if (splitColumn) {
    const counts = new Map<string, number>();
    for (const row of filteredRows) {
      const value = String(row[splitColumn.name] ?? "Not set");
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const ranked = [...counts.entries()].sort((left, right) => right[1] - left[1]);
    const [topLabel, topCount] = ranked[0];
    const [otherLabel, otherCount] = ranked[1];
    const share = total ? (otherCount / total) * 100 : 0;
    const columnName = prettyName(splitColumn.name);
    insights.push({
      id: `split-${splitColumn.name}`,
      title: `Split · ${columnName}`,
      headline: `${share.toFixed(1)}%`,
      headlineLabel: `${columnName} = ${otherLabel}`,
      badge: `${otherCount.toLocaleString("en-US")} records`,
      tone: "neutral",
      finding: `Most records have ${columnName} = ${topLabel} (${formatInsightNumber(topCount)} records, ${(100 - share).toFixed(1)}%). The group ${columnName} = ${otherLabel} is the smaller part at ${share.toFixed(1)}% (${formatInsightNumber(otherCount)} records).`,
    });
  }

  if (dimensions.length && metrics.length) {
    const dimension = [...dimensions].sort((left, right) => right.unique - left.unique)[0];
    const metric = additiveMetric ?? metrics[0];
    const groups = groupValues(filteredRows, dimension.name, metric.name, additiveMetric ? "SUM" : preferredAggregation(metric.name));
    if (groups.length >= 3) {
      const bottom = groups.at(-1)!;
      const sum = groups.reduce((acc, item) => acc + item.value, 0);
      const share = sum > 0 ? (bottom.value / sum) * 100 : 0;
      const dimName = prettyName(dimension.name);
      insights.push({
        id: "smallest-segment",
        title: `Smallest segment · ${dimName}`,
        headline: `${share.toFixed(1)}%`,
        headlineLabel: `${bottom.label} share`,
        badge: `${bottom.count.toLocaleString("en-US")} records`,
        tone: "down",
        finding: `${bottom.label} is the smallest ${dimName} group with ${bottom.count.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} records (${((bottom.count / total) * 100).toFixed(1)}%).`,
      });
    }
  }

  for (const chart of charts) {
    if (insights.length >= 6) break;
    if (!chart.xKey || !chart.yKey || chart.xKey === chart.yKey || chart.seriesKey || widgetHasChart(widgets, chart.id)) continue;
    if (!isAdditive(chart.aggregation)) continue;
    const groups = groupValues(filteredRows, chart.xKey, chart.yKey, chart.aggregation);
    if (groups.length < 2) continue;
    const sum = groups.reduce((acc, item) => acc + item.value, 0);
    const share = sum > 0 ? (groups[0].value / sum) * 100 : 0;
    if (share < 45) continue;
    insights.push({
      id: `chart-${chart.id}`,
      title: `Hidden share · ${chart.title}`,
      headline: `${share.toFixed(1)}%`,
      headlineLabel: `${groups[0].label} share of ${prettyName(chart.yKey)}`,
      badge: "from chart",
      tone: "neutral",
      finding: `${groups[0].label} alone gives ${share.toFixed(1)}% of ${prettyName(chart.yKey)} (${formatInsightNumber(groups[0].value)}) across ${groups.length} groups.`,
    });
  }

  return insights.slice(0, 6);
}

function widgetHasChart(widgets: Widget[], chartId: string) {
  return widgets.some((widget) => widget.kind === "chart" && widget.chartId === chartId);
}
