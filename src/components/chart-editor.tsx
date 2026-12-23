"use client";

import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowDownToLine, ChevronDown, FileJson, Plus, Save, Sparkles } from "lucide-react";
import type { ECharts } from "echarts";
import { ChartView, downloadChartImage } from "@/components/chart-view";
import { CHART_KINDS, DEFAULT_PALETTE } from "@/lib/charting";
import { downloadDashboardPdf, downloadTextFile } from "@/lib/export-data";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { isIdentifierColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles } from "@/lib/kpi";
import type { Aggregation, ChartKind, ChartSpec } from "@/lib/types";

const palette = DEFAULT_PALETTE;
const aggregations: Aggregation[] = ["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"];
const primaryChartKinds: ChartKind[] = ["bar", "horizontalBar", "line", "area", "stackedBar", "stackedArea", "stepLine", "pie", "donut"];
const additionalChartGroups: { label: string; kinds: ChartKind[] }[] = [
  { label: "Distribution", kinds: ["histogram", "boxplot"] },
  { label: "Relationships", kinds: ["scatter", "bubble"] },
  { label: "Advanced", kinds: ["radar", "treemap", "funnel", "heatmap"] },
];

export function ChartEditor() {
  const rows = useWorkspaceStore((state) => state.rows);
  const charts = useWorkspaceStore((state) => state.charts);
  const saveChart = useWorkspaceStore((state) => state.saveChart);
  const addChart = useWorkspaceStore((state) => state.addChart);
  const addWidget = useWorkspaceStore((state) => state.addWidget);
  const query = useSearchParams();
  const [selectedId, setSelectedId] = useState(query.get("id") ?? charts[0]?.id ?? "");
  const [instance, setInstance] = useState<ECharts | null>(null);
  const [notice, setNotice] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const storedChart = charts.find((item) => item.id === selectedId) ?? charts[0];
  const chart = storedChart && storedChart.aggregation === "SUM" && preferredAggregation(storedChart.yKey) === "AVERAGE"
    ? { ...storedChart, kind: storedChart.kind === "pie" || storedChart.kind === "donut" ? "bar" as const : storedChart.kind, aggregation: "AVERAGE" as Aggregation, title: /^average\b/i.test(storedChart.title) ? storedChart.title : storedChart.title.replace(/^(total|sum)\s*/i, "Average ").replace(/^(?!Average\b)/, "Average ") }
    : storedChart;
  const { keys, dimensions, measures, numericColumns, categories, metricColumns, types } = useMemo(() => {
    const profiles = profileColumns(rows);
    const types = new Map(profiles.map((column) => [column.name, column.type]));
    const keys = profiles.map((column) => column.name);
    const dimensions = profiles.filter((column) => column.type !== "number" && !isIdentifierColumn(column.name)).map((column) => column.name);
    const numericColumns = profiles.filter((column) => column.type === "number").map((column) => column.name);
    const measures = recommendedMeasuresFromProfiles(profiles, rows.length);
    const categories = profiles.filter((column) => column.type !== "number" && !isIdentifierColumn(column.name) && column.unique <= 12).map((column) => column.name);
    const metricColumns = [...measures, ...numericColumns.filter((key) => !measures.includes(key))];
    return { keys, dimensions, measures, numericColumns, categories, metricColumns, types };
  }, [rows]);
  const numericX = chart?.kind === "scatter" || chart?.kind === "bubble";
  const suggestedXFields = numericX ? metricColumns : dimensions;

  function update<K extends keyof ChartSpec>(key: K, value: ChartSpec[K]) {
    if (chart) saveChart({ ...chart, [key]: value });
  }
  function createChart() {
    const created = addChart("bar");
    setSelectedId(created.id);
    setNotice("New chart added to your workspace.");
  }
  function addToDashboard() {
    if (!chart) return;
    addWidget({ id: `widget-${Date.now()}`, kind: "chart", chartId: chart.id });
    setNotice("Chart added to your dashboard.");
  }
  function exportConfig() {
    if (!chart) return;
    downloadTextFile(JSON.stringify({ chart, dataset: { fileName: useWorkspaceStore.getState().fileName, rowCount: rows.length } }, null, 2), `${chart.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "chart"}.json`, "application/json");
  }

  if (!rows.length) return <main className="content"><div className="empty-state card"><span className="empty-state-icon"><Plus size={18} /></span><h1>Upload data to build charts</h1><p>Chart Studio will build charts from your imported file.</p><Link className="action-primary" href="/app">Upload file <ArrowDownToLine size={13} /></Link></div></main>;
  if (!chart) return <main className="content"><div className="empty-state card"><span className="empty-state-icon"><Plus size={18} /></span><h3>Start a new chart</h3><p>Pick a chart type and build it from the dataset in your workspace.</p><button className="action-primary" onClick={createChart}>Create chart</button></div></main>;

  return (
    <main className="content">
      <div className="page-title-row"><div><h1>Build a chart</h1><p>Start with a question. Shape the view until the answer feels clear.</p></div><div className="page-actions"><button className="action-secondary" onClick={createChart}><Plus size={13} /> New chart</button><button className="action-primary" onClick={addToDashboard}><Save size={13} /> Add to dashboard</button></div></div>
      <div className="chart-toolbar"><div className="chart-type-scroll" role="group" aria-label="Common chart types">{CHART_KINDS.filter((kind) => primaryChartKinds.includes(kind.value)).map((kind) => <button key={kind.value} className={`chart-type-pill${chart.kind === kind.value ? " selected" : ""}`} aria-pressed={chart.kind === kind.value} onClick={() => update("kind", kind.value)}><span style={{ marginRight: 5 }}>{kind.icon}</span>{kind.label}</button>)}</div><details className="chart-more-types"><summary className="chart-type-pill"><span>More chart types</span><ChevronDown size={11} /></summary><div className="chart-more-menu">{additionalChartGroups.map((group) => <div key={group.label}><strong>{group.label}</strong>{group.kinds.map((value) => { const kind = CHART_KINDS.find((item) => item.value === value)!; return <button key={value} className={`chart-more-option${chart.kind === value ? " selected" : ""}`} aria-pressed={chart.kind === value} onClick={() => update("kind", value)}><span>{kind.icon}</span>{kind.label}</button>; })}</div>)}</div></details></div>
      <div className="editor-layout">
        <section className="card chart-canvas" ref={previewRef}>
          <div className="panel-heading" style={{ padding: "0 5px" }}><div><h2>{chart.title || "Untitled chart"}</h2><p>From {useWorkspaceStore.getState().fileName} · {rows.length.toLocaleString()} rows</p></div><div style={{ display: "flex", gap: 5 }}><button className="icon-button" title="Download PNG" aria-label="Download PNG" onClick={() => downloadChartImage(instance, "png", chart.title)}><ArrowDownToLine size={14} /></button><button className="icon-button" title="Download SVG" aria-label="Download SVG" onClick={() => downloadChartImage(instance, "svg", chart.title)}>SVG</button></div></div>
          <ChartView rows={rows} chart={chart} className="chart-slot" onReady={setInstance} />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 7, padding: "0 4px" }}><button className="action-secondary" onClick={() => void downloadDashboardPdf(previewRef.current, chart.title)}><ArrowDownToLine size={12} /> Export PDF</button><button className="action-secondary" onClick={exportConfig}><FileJson size={12} /> JSON</button></div>
        </section>
        <aside className="card editor-panel">
          <div className="panel-heading" style={{ marginBottom: 14 }}><div><h2>Chart settings</h2><p>Every edit updates the preview</p></div><Sparkles size={14} color="#796be0" /></div>
          <div className="editor-controls">
            <label className="field-label">Chart name<input className="field-control" value={chart.title} maxLength={70} onChange={(event) => update("title", event.target.value)} /></label>
            <label className="field-label">{numericX ? "Numeric X axis" : "Category / X axis"}<select className="field-control" value={chart.xKey} onChange={(event) => update("xKey", event.target.value)}><optgroup label={numericX ? "Suggested numeric axes" : "Categories and dates"}>{suggestedXFields.map((key) => <option key={key} value={key}>{key} · {types.get(key)}</option>)}</optgroup><optgroup label="Other columns">{keys.filter((key) => !suggestedXFields.includes(key)).map((key) => <option key={key} value={key}>{key} · {types.get(key)}</option>)}</optgroup></select><span className="field-help">{numericX ? "Scatter and bubble charts compare two numeric fields." : "Choose what to compare along the horizontal axis."}</span></label>
            <label className="field-label">Metric / Y axis<select className="field-control" value={chart.yKey} onChange={(event) => update("yKey", event.target.value)}>{metricColumns.length ? <><optgroup label="Suggested measures">{measures.map((key) => <option key={key} value={key}>{key}</option>)}</optgroup>{numericColumns.some((key) => !measures.includes(key)) && <optgroup label="Other numeric columns">{numericColumns.filter((key) => !measures.includes(key)).map((key) => <option key={key} value={key}>{key}</option>)}</optgroup>}</> : keys.map((key) => <option key={key} value={key}>{key}</option>)}</select><span className="field-help">Scores and rates use averages by default; totals are reserved for additive measures.</span></label>
            <label className="field-label">Aggregation<select className="field-control" value={chart.aggregation} onChange={(event) => update("aggregation", event.target.value as Aggregation)}>{aggregations.map((method) => <option key={method}>{method}</option>)}</select><span className="field-help">Values are calculated from the rows in your uploaded file.</span></label>
            <label className="field-label">Group / series<select className="field-control" value={chart.seriesKey ?? ""} onChange={(event) => { update("seriesKey", event.target.value || undefined); if (event.target.value) update("showLegend", true); }}><option value="">No split</option>{categories.map((key) => <option key={key}>{key}</option>)}</select><span className="field-help">Split categories into a separate colored series and show a legend.</span></label>
            <label className="toggle-row"><input type="checkbox" checked={chart.showLegend ?? false} onChange={(event) => update("showLegend", event.target.checked)} /> Show legend</label>
            <label className="toggle-row"><input type="checkbox" checked={chart.showTooltip !== false} onChange={(event) => update("showTooltip", event.target.checked)} /> Show tooltips</label>
            <label className="field-label">Show top<select className="field-control" value={chart.topN ? String(chart.topN) : ""} onChange={(event) => update("topN", event.target.value ? Number(event.target.value) : undefined)}><option value="">All categories</option><option value="3">Top 3</option><option value="5">Top 5</option><option value="10">Top 10</option><option value="20">Top 20</option></select><span className="field-help">Show only the largest categories by value. The rest are hidden.</span></label>
            <label className="field-label">Tooltip value<select className="field-control" value={chart.tooltipFormat ?? (chart.kind === "pie" || chart.kind === "donut" || chart.kind === "funnel" || chart.kind === "treemap" ? "both" : "number")} onChange={(event) => update("tooltipFormat", event.target.value as ChartSpec["tooltipFormat"])}><option value="number">Whole number</option><option value="percent">Percentage</option><option value="both">Number and percentage</option></select><span className="field-help">Choose how values show in the chart tooltip.</span></label>
            <div className="field-label">Color palette<div className="color-swatches">{palette.map((color) => <button key={color} type="button" className={`swatch${chart.color === color ? " selected" : ""}`} style={{ background: color }} aria-label={`Choose ${color} chart color`} onClick={() => update("color", color)} />)}</div><span className="field-help">Choose a primary color. Series use a coordinated palette.</span></div>
            <button className="action-secondary" onClick={() => void downloadDashboardPdf(previewRef.current, chart.title)}><ArrowDownToLine size={13} /> Export as PDF</button>
          </div>
          <div style={{ marginTop: 18, paddingTop: 13, borderTop: "1px solid #eff0f4" }}><p style={{ margin: "0 0 7px", color: "#9aa1af", fontSize: 9 }}>Charts in this project</p>{charts.map((item) => <button key={item.id} className="suggestion" style={{ width: "100%", borderColor: item.id === chart.id ? "#d9d4fc" : undefined, color: item.id === chart.id ? "#6253d3" : undefined }} onClick={() => setSelectedId(item.id)}><span style={{ color: item.color }}>◒</span>{item.title || "Untitled chart"}</button>)}</div>
        </aside>
      </div>
      {notice && <div className="toast" role="status"><span>✓</span>{notice}</div>}
    </main>
  );
}

