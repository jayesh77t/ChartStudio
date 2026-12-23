"use client";

import { FormEvent, Fragment, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowRight, ChevronDown, Filter, GripVertical, Plus, Presentation, SlidersHorizontal, Sparkles, Trash2, X } from "lucide-react";
import { ChartView } from "@/components/chart-view";
import { CHART_KINDS } from "@/lib/charting";
import { downloadDashboardPdf, downloadDashboardPng } from "@/lib/export-data";
import { calculateKpiValue, formatNumber, isIdentifierColumn, isTimeColumn, preferredAggregation, profileColumns, recommendedMeasuresFromProfiles } from "@/lib/kpi";
import { DASHBOARD_THEMES } from "@/lib/dashboard-themes";
import { buildDashboardInsights } from "@/lib/dashboard-insights";
import { newId, useWorkspaceStore } from "@/lib/workspace-store";
import type { Aggregation, ChartKind, ChartSpec, DashboardTheme, SlicerStyle, Widget } from "@/lib/types";

type DialogKind = "chart" | "kpi" | "text" | "rename" | null;
const aggregations: Aggregation[] = ["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"];
const DERIVED_KPI_OPTIONS = [
  { field: "__row_count__", label: "Record count" },
  { field: "__completeness__", label: "Data completeness" },
];

function labelForColumn(name: string) {
  return name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatPercent(value: number) {
  return `${(Math.abs(value) <= 1 ? value * 100 : value).toFixed(1)}%`;
}

function highlightParts(text: string) {
  return text.split(/([+-]?\d[\d,]*(?:\.\d+)?%?)/g).map((part, index) => /^[+-]?\d/.test(part)
    ? <strong key={index} className="insight-highlight">{part}</strong>
    : part);
}

function isLegacyKeyFinding(widget: Widget) {
  return widget.kind === "text" && /^key finding\b/i.test(widget.title);
}

export function DashboardBuilder() {
  const rows = useWorkspaceStore((state) => state.rows);
  const charts = useWorkspaceStore((state) => state.charts);
  const widgets = useWorkspaceStore((state) => state.widgets);
  const dashboards = useWorkspaceStore((state) => state.dashboards);
  const selectedId = useWorkspaceStore((state) => state.selectedDashboardId);
  const selectDashboard = useWorkspaceStore((state) => state.selectDashboard);
  const createDashboard = useWorkspaceStore((state) => state.createDashboard);
  const updateDashboard = useWorkspaceStore((state) => state.updateDashboard);
  const addChart = useWorkspaceStore((state) => state.addChart);
  const saveChart = useWorkspaceStore((state) => state.saveChart);
  const addWidget = useWorkspaceStore((state) => state.addWidget);
  const removeWidget = useWorkspaceStore((state) => state.removeWidget);
  const reorderWidget = useWorkspaceStore((state) => state.reorderWidget);
  const dashboard = dashboards.find((item) => item.id === selectedId) ?? dashboards[0];
  const root = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [presentation, setPresentation] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [editingTextId, setEditingTextId] = useState("");
  const [notice, setNotice] = useState("");
  const [chartTitle, setChartTitle] = useState("New chart");
  const [chartKind, setChartKind] = useState<ChartKind>("bar");
  const [chartX, setChartX] = useState("");
  const [chartY, setChartY] = useState("");
  const [chartSeries, setChartSeries] = useState("");
  const [chartAggregation, setChartAggregation] = useState<Aggregation>("AVERAGE");
  const [chartLegend, setChartLegend] = useState(false);
  const [chartTooltip, setChartTooltip] = useState(true);
  const [chartTopN, setChartTopN] = useState("");
  const [kpiTitle, setKpiTitle] = useState("");
  const [kpiField, setKpiField] = useState("__row_count__");
  const [kpiAggregation, setKpiAggregation] = useState<Aggregation>("COUNT");
  const [kpiFormat, setKpiFormat] = useState<"number" | "currency" | "percent">("number");
  const [textTitle, setTextTitle] = useState("A note for your team");
  const [textBody, setTextBody] = useState("");
  const columns = useMemo(() => profileColumns(rows), [rows]);
  const profileByName = useMemo(() => new Map(columns.map((column) => [column.name, column])), [columns]);
  const columnNames = columns.map((column) => column.name);
  const recommended = useMemo(() => recommendedMeasuresFromProfiles(columns, rows.length), [columns, rows.length]);
  const dimensions = columns.filter((column) => column.type !== "number" && !isIdentifierColumn(column.name) && column.unique >= 2 && column.unique <= 40);
  const numericColumns = columns.filter((column) => column.type === "number");
  const slicerOptions = dimensions.filter((column) => (dashboard?.slicers ?? []).length === 0 || !dashboard?.slicers?.includes(column.name));
  const activeWidgets = useMemo(() => (dashboard?.widgets ?? widgets).filter((widget) => !isLegacyKeyFinding(widget)), [dashboard?.widgets, widgets]);
  const themeId: DashboardTheme = dashboard?.theme ?? "classic";
  const theme = DASHBOARD_THEMES[themeId] ?? DASHBOARD_THEMES.classic;
  const dashboardStyle = {
    "--dashboard-bg": theme.background,
    "--dashboard-surface": theme.surface,
    "--dashboard-border": theme.border,
    "--dashboard-ink": theme.ink,
    "--dashboard-muted": theme.muted,
    "--dashboard-accent": theme.accent,
  } as React.CSSProperties;
  const activeFilters = Object.entries(dashboard?.filters ?? {}).filter(([, value]) => Boolean(value));
  const filteredRows = useMemo(() => {
    if (!activeFilters.length) return rows;
    return rows.filter((row) => activeFilters.every(([column, value]) => String(row[column] ?? "Not set") === value));
  }, [rows, dashboard?.filters, activeFilters.length]);
  const insights = useMemo(() => showInsights ? buildDashboardInsights({ rows, filteredRows, widgets: activeWidgets, charts, filters: dashboard?.filters }) : [], [showInsights, rows, filteredRows, activeWidgets, charts, dashboard?.filters]);
  const slicerValues = useMemo(() => Object.fromEntries((dashboard?.slicers ?? []).map((column) => [
    column,
    [...new Set(rows.map((row) => String(row[column] ?? "Not set")))].sort((left, right) => left.localeCompare(right)).slice(0, 100),
  ])), [rows, dashboard?.slicers]);

  function openChartDialog() {
    const selectedDimension = dimensions[0]?.name ?? columnNames[0] ?? "";
    const selectedMetric = recommended.find((field) => field !== selectedDimension) ?? numericColumns[0]?.name ?? columnNames[0] ?? "";
    setChartTitle(selectedDimension ? `${labelForColumn(selectedMetric)} by ${labelForColumn(selectedDimension)}` : "New chart");
    setChartKind("bar");
    setChartX(selectedDimension);
    setChartY(selectedMetric);
    setChartSeries("");
    setChartAggregation(recommended.includes(selectedMetric) ? preferredAggregation(selectedMetric) : "COUNT");
    setChartLegend(false);
    setChartTooltip(true);
    setChartTopN("");
    setDialog("chart");
  }

  function openKpiDialog() {
    const used = new Set(activeWidgets.filter((widget): widget is Extract<Widget, { kind: "kpi" }> => widget.kind === "kpi").map((widget) => widget.field));
    const field = [...recommended, "__completeness__", "__row_count__"].find((item) => !used.has(item)) ?? DERIVED_KPI_OPTIONS[0].field;
    const aggregation = field === "__row_count__" ? "COUNT" : field === "__completeness__" ? "AVERAGE" : profileByName.get(field)?.type === "number" ? preferredAggregation(field) : "COUNT DISTINCT";
    setKpiField(field);
    setKpiAggregation(aggregation);
    setKpiFormat(field === "__completeness__" ? "percent" : "number");
    setKpiTitle(field === "__row_count__" ? "Responses" : field === "__completeness__" ? "Data completeness" : `${aggregation === "AVERAGE" ? "Average" : "Total"} ${labelForColumn(field)}`);
    setDialog("kpi");
  }

  function openTextDialog(widget?: Extract<Widget, { kind: "text" }>) {
    setEditingTextId(widget?.id ?? "");
    setTextTitle(widget?.title ?? "A note for your team");
    setTextBody(widget?.body ?? "");
    setDialog("text");
  }

  function submitChart(event: FormEvent) {
    event.preventDefault();
    if (!chartX || !chartY) return;
    const created = addChart(chartKind);
    const chart = {
      ...created,
      title: chartTitle.trim() || "New chart",
      kind: chartKind,
      xKey: chartX,
      yKey: chartY,
      seriesKey: chartSeries || undefined,
      aggregation: chartAggregation,
      color: theme.palette[charts.length % theme.palette.length],
      showLegend: chartLegend,
      showTooltip: chartTooltip,
      topN: chartTopN ? Number(chartTopN) : undefined,
    };
    saveChart(chart);
    addWidget({ id: newId(), kind: "chart", chartId: chart.id, wide: chartKind === "line" || chartKind === "stackedArea" });
    setDialog(null);
    setNotice("Chart added to this dashboard.");
  }

  function changeChartKind(chart: ChartSpec, kind: ChartKind) {
    const showLegend = ["pie", "donut", "stackedBar", "stackedArea"].includes(kind) || Boolean(chart.seriesKey) ? true : chart.showLegend;
    saveChart({ ...chart, kind, showLegend });
    setNotice(`Chart type changed to ${CHART_KINDS.find((item) => item.value === kind)?.label ?? kind}.`);
  }

  function submitKpi(event: FormEvent) {
    event.preventDefault();
    const title = kpiTitle.trim() || "Custom KPI";
    addWidget({ id: newId(), kind: "kpi", title, field: kpiField, aggregation: kpiAggregation, format: kpiFormat });
    setDialog(null);
    setNotice(`${title} added to this dashboard.`);
  }

  function submitText(event: FormEvent) {
    event.preventDefault();
    const title = textTitle.trim() || "Note";
    const prior = activeWidgets.find((widget): widget is Extract<Widget, { kind: "text" }> => widget.kind === "text" && widget.id === editingTextId);
    if (prior) {
      removeWidget(prior.id);
      addWidget({ ...prior, title, body: textBody.trim() });
    } else addWidget({ id: newId(), kind: "text", title, body: textBody.trim() });
    setDialog(null);
    setNotice(prior ? "Note updated." : "Note added to this dashboard.");
  }

  function addSlicer(column: string) {
    if (!column || !dashboard) return;
    const priorSlicers = dashboard.slicers ?? [];
    const slicers = [...new Set([...priorSlicers, column])].slice(0, 8);
    const defaultStyles: SlicerStyle[] = ["buttons", "dropdown", "list"];
    updateDashboard({
      slicers,
      slicerStyles: { ...(dashboard.slicerStyles ?? {}), [column]: defaultStyles[priorSlicers.length % defaultStyles.length] },
      filters: { ...(dashboard.filters ?? {}), [column]: "" },
    });
  }

  function removeSlicer(column: string) {
    if (!dashboard) return;
    const filters = { ...(dashboard.filters ?? {}) };
    delete filters[column];
    const slicerStyles = { ...(dashboard.slicerStyles ?? {}) };
    delete slicerStyles[column];
    updateDashboard({ slicers: (dashboard.slicers ?? []).filter((item) => item !== column), slicerStyles, filters });
  }

  function setSlicerStyle(column: string, style: SlicerStyle) {
    if (!dashboard) return;
    updateDashboard({ slicerStyles: { ...(dashboard.slicerStyles ?? {}), [column]: style } });
  }

  async function exportDashboard(format: "png" | "pdf") {
    if (!root.current || exporting) return;
    setExporting(true);
    await new Promise((resolve) => setTimeout(resolve, 320));
    try {
      if (format === "png") await downloadDashboardPng(root.current, dashboard?.name ?? "dashboard");
      else await downloadDashboardPdf(root.current, dashboard?.name ?? "dashboard");
    } finally {
      setExporting(false);
    }
  }

  function toggleInsights() {
    setShowInsights((value) => {
      if (!value) setNotice("Insights generated from the current dashboard.");
      return !value;
    });
  }

  function togglePresentation() {
    setPresentation((value) => {
      if (!value) document.documentElement.requestFullscreen?.().catch(() => undefined);
      else if (document.fullscreenElement) void document.exitFullscreen();
      return !value;
    });
  }

  const insightSlotIndex = showInsights && insights.length > 0
    ? activeWidgets.reduce((last, widget, index) => widget.kind === "kpi" ? index : last, -1) + 1
    : -1;
  const insightsPanel = showInsights && insights.length > 0 ? <section className="dashboard-insights" aria-label="Automatic insights">
    <div className="dashboard-insights-head"><div><span className="eyebrow"><Sparkles size={12} /> AUTO INSIGHTS</span><h3>Key findings from this dashboard</h3><p>Numbers and percentages are calculated from the current data and filters.</p></div><button type="button" className="icon-button insight-close" aria-label="Hide automatic insights" title="Hide automatic insights" onClick={toggleInsights}><X size={13} /></button></div>
    <ul className="insight-list">{insights.map((item) => <li key={item.id} className="insight-item">
      <div className="insight-item-line"><span className="insight-item-title">{item.title}</span><strong className="insight-highlight insight-number">{item.headline}</strong><span className={`insight-badge ${item.tone}`}>{item.badge}</span><span className="insight-label">{item.headlineLabel}</span></div>
      <p className="insight-finding">{highlightParts(item.finding)}</p>
    </li>)}</ul>
  </section> : null;

  if (!rows.length) return <main className="content"><div className="empty-state card"><span className="empty-state-icon"><Plus size={18} /></span><h1>Upload data to build a dashboard</h1><p>Your dashboard will be generated from the columns and values in your file.</p><Link className="action-primary" href="/app">Upload file <ArrowRight size={13} /></Link></div></main>;
  if (!dashboard) return <main className="content"><div className="empty-state card"><span className="empty-state-icon"><Sparkles size={18} /></span><h1>Build your dashboard</h1><p>Your dataset is ready. Generate a dashboard automatically from its data.</p><Link className="action-primary" href="/app">Build dashboard <ArrowRight size={13} /></Link></div></main>;

  return (
    <main className={`content${presentation ? " presentation-mode" : ""}`}>
      <div className="page-title-row">
        <div><h1>{dashboard.name}</h1><p>Explore the metrics and patterns in your dataset.</p></div>
        <div className="page-actions">
          {dashboards.length > 1 && <label className="select-control"><Presentation size={13} /><select aria-label="Choose dashboard" value={selectedId} onChange={(event) => selectDashboard(event.target.value)}>{dashboards.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={11} /></label>}
          <button className="action-secondary" onClick={() => { setKpiTitle(dashboard.name); setDialog("rename"); }}>Rename</button>
          <button className="action-secondary" onClick={() => createDashboard(`Dashboard ${dashboards.length + 1}`)}><Plus size={13} /> New dashboard</button>
        </div>
      </div>

      <div className="dashboard-toolbar">
        <button className="action-primary" onClick={openChartDialog}><Plus size={13} /> Add chart</button>
        <button className="action-secondary" onClick={openKpiDialog}><Plus size={13} /> KPI card</button>
        <button className="action-secondary" onClick={() => openTextDialog()}><Plus size={13} /> Text block</button>
        <button type="button" className={`action-secondary insight-toggle${showInsights ? " active" : ""}`} aria-pressed={showInsights} aria-label={showInsights ? "Hide automatic insights" : "Generate automatic insights"} title={showInsights ? "Hide automatic insights" : "Generate automatic insights"} onClick={toggleInsights}><Sparkles size={13} /></button>
        <label className="select-control"><Sparkles size={12} /><select aria-label="Dashboard theme" value={themeId} onChange={(event) => updateDashboard({ theme: event.target.value as DashboardTheme })}>{Object.entries(DASHBOARD_THEMES).map(([value, item]) => <option key={value} value={value}>{item.label} theme</option>)}</select><ChevronDown size={11} /></label>
        <label className="select-control"><Filter size={12} /><select aria-label="Add dashboard slicer" value="" onChange={(event) => addSlicer(event.target.value)}><option value="">Add slicer</option>{slicerOptions.map((column) => <option key={column.name} value={column.name}>{labelForColumn(column.name)}</option>)}</select><ChevronDown size={11} /></label>
        <span style={{ flex: 1 }} />
        <button className="action-secondary" onClick={togglePresentation}><Presentation size={13} /> {presentation ? "Exit presentation" : "Present"}</button>
        <button className="action-secondary" disabled={exporting} onClick={() => void exportDashboard("png")}><ArrowDownToLine size={13} /> PNG</button>
        <button className="action-secondary" disabled={exporting} onClick={() => void exportDashboard("pdf")}><ArrowDownToLine size={13} /> PDF</button>
      </div>

      <div ref={root} className="dashboard-export-area" data-dashboard-theme={themeId} style={dashboardStyle}>
        <div className="dashboard-intro"><div><span className="eyebrow"><Sparkles size={12} /> CHART STUDIO · DASHBOARD</span><h2>{dashboard.name}</h2><p>{filteredRows.length.toLocaleString()} of {rows.length.toLocaleString()} records · live filters</p></div><span className="demo-badge">Autosaved locally</span></div>
        {(dashboard.slicers?.length ?? 0) > 0 && <section className="dashboard-slicers" aria-label="Dashboard filters">{dashboard.slicers?.map((column) => {
          const values = slicerValues[column] ?? [];
          const filterValue = dashboard.filters?.[column] ?? "";
          const style = dashboard.slicerStyles?.[column] ?? "dropdown";
          const setFilter = (value: string) => updateDashboard({ filters: { ...(dashboard.filters ?? {}), [column]: value } });
          const columnLabel = labelForColumn(column);
          return <div className={`dashboard-slicer slicer-mode-${style}`} key={column}>
            <div className="dashboard-slicer-head"><span>{columnLabel}</span><details className="slicer-style-picker"><summary className="icon-button slicer-style-button" title={`Change ${columnLabel} slicer style`} aria-label={`Change ${columnLabel} slicer style`}><SlidersHorizontal size={11} /></summary><div className="slicer-style-menu" role="menu" aria-label={`${columnLabel} slicer styles`}>{(["dropdown", "buttons", "list"] as SlicerStyle[]).map((option) => <button key={option} type="button" role="menuitemradio" aria-checked={style === option} className={style === option ? "active" : ""} onClick={(event) => { setSlicerStyle(column, option); event.currentTarget.closest("details")?.removeAttribute("open"); }}>{option === "dropdown" ? "Dropdown" : option === "buttons" ? "Buttons" : "List"}</button>)}</div></details><button type="button" className="icon-button slicer-remove" title={`Remove ${columnLabel} slicer`} aria-label={`Remove ${columnLabel} slicer`} onClick={() => removeSlicer(column)}><X size={11} /></button></div>
            {style === "dropdown" && <select className="dashboard-slicer-value" aria-label={`Filter by ${columnLabel}`} value={filterValue} onChange={(event) => setFilter(event.target.value)}><option value="">All {columnLabel.toLowerCase()}</option>{values.map((value) => <option key={value} value={value}>{value}</option>)}</select>}
            {style === "buttons" && <div className="slicer-buttons" role="group" aria-label={`Filter by ${columnLabel}`}><button type="button" className={filterValue === "" ? "active" : ""} aria-pressed={filterValue === ""} onClick={() => setFilter("")}>All</button>{values.map((value) => <button key={value} type="button" className={filterValue === value ? "active" : ""} aria-pressed={filterValue === value} onClick={() => setFilter(filterValue === value ? "" : value)}>{value}</button>)}</div>}
            {style === "list" && <div className="slicer-list" role="radiogroup" aria-label={`Filter by ${columnLabel}`}><button type="button" role="radio" aria-checked={filterValue === ""} className={filterValue === "" ? "active" : ""} onClick={() => setFilter("")}>All {columnLabel.toLowerCase()}</button>{values.map((value) => <button key={value} type="button" role="radio" aria-checked={filterValue === value} className={filterValue === value ? "active" : ""} onClick={() => setFilter(value)}>{value}</button>)}</div>}
          </div>;
        })}</section>}

        {activeWidgets.length ? <section className="dashboard-grid" aria-label="Dashboard canvas">{activeWidgets.map((widget, widgetIndex) => {
          const slot = widgetIndex === insightSlotIndex ? insightsPanel : null;
          const storedChart = widget.kind === "chart" ? charts.find((item) => item.id === widget.chartId) : undefined;
          const chart = storedChart ? {
            ...storedChart,
            ...(storedChart.aggregation === "SUM" && preferredAggregation(storedChart.yKey) === "AVERAGE" ? { kind: storedChart.kind === "pie" || storedChart.kind === "donut" ? "bar" as const : storedChart.kind, aggregation: "AVERAGE" as const, title: /^average\b/i.test(storedChart.title) ? storedChart.title : `Average ${storedChart.title}` } : {}),
            color: theme.palette[widgetIndex % theme.palette.length],
          } : undefined;
          if (widget.kind === "kpi" && ((isTimeColumn(widget.field) && widget.aggregation === "SUM") || (isIdentifierColumn(widget.field) && widget.aggregation === "SUM"))) return null;
          const effectiveAggregation = widget.kind === "kpi" && widget.aggregation === "SUM" ? (profileByName.get(widget.field)?.type === "number" ? preferredAggregation(widget.field) : "COUNT") : widget.kind === "kpi" ? widget.aggregation : undefined;
          const correctedTitle = widget.kind === "kpi" && effectiveAggregation === "AVERAGE" && /^(total|sum)\b/i.test(widget.title) ? widget.title.replace(/^(total|sum)\b/i, "Average") : widget.kind === "kpi" ? widget.title : "";
          const card = <article key={widget.id} className={`card dashboard-card${widget.kind === "kpi" ? " kpi" : ""}${widget.kind === "text" ? " text-block" : ""}${widget.kind === "chart" && widget.wide ? " wide" : ""}`} draggable onDragStart={() => setDraggingId(widget.id)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (draggingId && draggingId !== widget.id) reorderWidget(draggingId, widget.id); setDraggingId(null); }} onDragEnd={() => setDraggingId(null)} style={{ opacity: draggingId === widget.id ? .55 : 1 }}>
            {widget.kind === "kpi" ? <div className="dashboard-kpi-content"><div className="dashboard-card-header" style={{ padding: 0 }}><span className="dashboard-kpi-label">{correctedTitle}</span><button className="icon-button" aria-label="Remove KPI" title="Remove card" onClick={() => removeWidget(widget.id)}><Trash2 size={12} /></button></div><div className="dashboard-kpi-value">{widget.format === "percent" ? formatPercent(calculateKpiValue(filteredRows, widget.field, effectiveAggregation!)) : formatNumber(calculateKpiValue(filteredRows, widget.field, effectiveAggregation!), { currency: widget.format === "currency", compact: true })}</div><div className="dashboard-kpi-delta">Calculated from {filteredRows.length.toLocaleString()} filtered records</div></div> : widget.kind === "chart" ? chart ? <><div className="dashboard-card-header"><strong><GripVertical size={12} className="drag-handle" /> {chart.title}</strong><div className="dashboard-chart-actions" style={{ display: "flex", alignItems: "center", gap: 6 }}><select className="field-control dashboard-chart-kind" style={{ width: 122, minHeight: 26, height: 27, padding: "3px 5px", fontSize: 9 }} aria-label={`Chart type for ${chart.title}`} value={chart.kind} onChange={(event) => changeChartKind(chart, event.target.value as ChartKind)}>{CHART_KINDS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><button className="icon-button" aria-label="Remove chart" title="Remove chart" onClick={() => removeWidget(widget.id)}><Trash2 size={12} /></button></div></div><ChartView rows={filteredRows} chart={chart} palette={theme.palette} showValues={exporting} className="chart-slot" /></> : <div className="dashboard-card-header"><strong>Chart unavailable</strong><button className="icon-button" aria-label="Remove unavailable chart" onClick={() => removeWidget(widget.id)}><Trash2 size={12} /></button></div> : <div className="dashboard-text-content"><div><h3>{widget.title}</h3><p>{widget.body || "Add an explanation for this dashboard."}</p></div><div className="dashboard-widget-actions"><button className="icon-button" aria-label="Edit dashboard note" onClick={() => openTextDialog(widget)}><span aria-hidden="true">✎</span></button><button className="icon-button" aria-label="Remove note" onClick={() => removeWidget(widget.id)}><Trash2 size={12} /></button></div></div>}
          </article>;
          return <Fragment key={widget.id}>{slot}{card}</Fragment>;
        })}{activeWidgets.length === insightSlotIndex ? insightsPanel : null}</section> : <div className="card empty-state"><span className="empty-state-icon"><Plus size={18} /></span><h3>A clean canvas</h3><p>Add a chart, KPI or note to this dashboard.</p><button className="action-primary" onClick={openChartDialog}><Plus size={13} /> Add your first chart</button></div>}
      </div>
      {notice && <div className="toast" role="status"><span>✓</span>{notice}</div>}

      {dialog && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}><section className="card editor-dialog" role="dialog" aria-modal="true" aria-labelledby="dashboard-dialog-title">
        <div className="editor-dialog-header"><div><span className="eyebrow"><Sparkles size={11} /> DASHBOARD BUILDER</span><h2 id="dashboard-dialog-title">{dialog === "chart" ? "Add a chart" : dialog === "kpi" ? "Create a KPI" : dialog === "text" ? (editingTextId ? "Edit note" : "Add a note") : "Rename dashboard"}</h2></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={15} /></button></div>
        {dialog === "chart" && <form className="editor-dialog-form" onSubmit={submitChart}>
          <label className="field-label">Chart title<input className="field-control" value={chartTitle} maxLength={80} onChange={(event) => setChartTitle(event.target.value)} /></label>
          <label className="field-label">Chart type<select className="field-control" value={chartKind} onChange={(event) => setChartKind(event.target.value as ChartKind)}>{CHART_KINDS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <div className="editor-dialog-columns"><label className="field-label">X axis<select className="field-control" value={chartX} onChange={(event) => setChartX(event.target.value)}>{columns.map((column) => <option key={column.name} value={column.name}>{labelForColumn(column.name)} · {column.type}</option>)}</select></label><label className="field-label">Y axis / metric<select className="field-control" value={chartY} onChange={(event) => { const field = event.target.value; setChartY(field); setChartAggregation(profileByName.get(field)?.type === "number" ? preferredAggregation(field) : "COUNT"); }}>{numericColumns.length > 0 && <optgroup label="Numeric measures">{numericColumns.map((column) => <option key={column.name} value={column.name}>{labelForColumn(column.name)}</option>)}</optgroup>}<optgroup label={numericColumns.length ? "Other columns · counted" : "Columns · counted"}>{columns.filter((column) => column.type !== "number").map((column) => <option key={column.name} value={column.name}>{labelForColumn(column.name)}</option>)}</optgroup></select></label></div>
          <div className="editor-dialog-columns"><label className="field-label">Legend / split by<select className="field-control" value={chartSeries} onChange={(event) => { setChartSeries(event.target.value); if (event.target.value) setChartLegend(true); }}><option value="">No split</option>{dimensions.filter((column) => column.unique <= 12).map((column) => <option key={column.name} value={column.name}>{labelForColumn(column.name)}</option>)}</select></label><label className="field-label">Aggregation<select className="field-control" value={chartAggregation} onChange={(event) => setChartAggregation(event.target.value as Aggregation)}>{aggregations.map((item) => <option key={item} value={item}>{item}</option>)}</select></label></div>
          <label className="field-label">Show top<select className="field-control" value={chartTopN} onChange={(event) => setChartTopN(event.target.value)}><option value="">All categories</option><option value="3">Top 3</option><option value="5">Top 5</option><option value="10">Top 10</option><option value="20">Top 20</option></select></label>
          <div className="editor-dialog-toggles"><label className="toggle-row"><input type="checkbox" checked={chartLegend} onChange={(event) => setChartLegend(event.target.checked)} /> Show legend</label><label className="toggle-row"><input type="checkbox" checked={chartTooltip} onChange={(event) => setChartTooltip(event.target.checked)} /> Show tooltips</label></div>
          <div className="editor-dialog-actions"><button type="button" className="action-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="action-primary" disabled={!chartX || !chartY}>Add chart</button></div>
        </form>}
        {dialog === "kpi" && <form className="editor-dialog-form" onSubmit={submitKpi}>
          <label className="field-label">KPI title<input className="field-control" value={kpiTitle} maxLength={80} onChange={(event) => setKpiTitle(event.target.value)} /></label>
          <label className="field-label">Column or calculation<select className="field-control" value={kpiField} onChange={(event) => { const field = event.target.value; const aggregation = field === "__row_count__" ? "COUNT" : field === "__completeness__" ? "AVERAGE" : profileByName.get(field)?.type === "number" ? preferredAggregation(field) : "COUNT DISTINCT"; setKpiField(field); setKpiAggregation(aggregation); setKpiFormat(field === "__completeness__" ? "percent" : "number"); setKpiTitle(field === "__row_count__" ? "Responses" : field === "__completeness__" ? "Data completeness" : `${aggregation === "AVERAGE" ? "Average" : aggregation === "SUM" ? "Total" : "Unique"} ${labelForColumn(field)}`); }}>{DERIVED_KPI_OPTIONS.map((item) => <option key={item.field} value={item.field}>{item.label}</option>)}<optgroup label="Dataset columns">{columns.map((column) => <option key={column.name} value={column.name}>{labelForColumn(column.name)} · {column.type}</option>)}</optgroup></select></label>
          <div className="editor-dialog-columns"><label className="field-label">Calculation<select className="field-control" value={kpiAggregation} onChange={(event) => setKpiAggregation(event.target.value as Aggregation)}>{(kpiField === "__row_count__" ? ["COUNT"] : kpiField === "__completeness__" ? ["AVERAGE"] : profileByName.get(kpiField)?.type === "number" ? aggregations : ["COUNT", "COUNT DISTINCT"]).map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label className="field-label">Display<select className="field-control" value={kpiFormat} onChange={(event) => setKpiFormat(event.target.value as "number" | "currency" | "percent")}><option value="number">Number</option><option value="currency">USD currency</option><option value="percent">Percent</option></select></label></div>
          <div className="editor-dialog-actions"><button type="button" className="action-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="action-primary">Add KPI</button></div>
        </form>}
        {dialog === "text" && <form className="editor-dialog-form" onSubmit={submitText}><label className="field-label">Heading<input className="field-control" value={textTitle} maxLength={80} onChange={(event) => setTextTitle(event.target.value)} /></label><label className="field-label">Note<textarea className="field-control editor-dialog-textarea" value={textBody} maxLength={1000} rows={5} onChange={(event) => setTextBody(event.target.value)} placeholder="Explain a result or add context for your team." /></label><div className="editor-dialog-actions"><button type="button" className="action-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="action-primary">{editingTextId ? "Save note" : "Add note"}</button></div></form>}
        {dialog === "rename" && <form className="editor-dialog-form" onSubmit={(event) => { event.preventDefault(); updateDashboard({ name: kpiTitle.trim() || dashboard.name }); setDialog(null); }}><label className="field-label">Dashboard name<input className="field-control" value={kpiTitle} maxLength={100} onChange={(event) => setKpiTitle(event.target.value)} /></label><div className="editor-dialog-actions"><button type="button" className="action-secondary" onClick={() => setDialog(null)}>Cancel</button><button className="action-primary">Save name</button></div></form>}
      </section></div>}
    </main>
  );
}
