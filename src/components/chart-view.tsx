"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { ECharts } from "echarts";
import { buildChartOption } from "@/lib/charting";
import { dateDrillHierarchy } from "@/lib/date-parts";
import type { ChartKind, ChartSpec, DataRow } from "@/lib/types";

const ChartRenderer = lazy(() => import("./chart-renderer"));
const DRILLABLE_KINDS = new Set<ChartKind>(["bar", "horizontalBar", "line", "area", "stackedBar", "stackedArea", "stepLine", "pie", "donut", "funnel", "treemap"]);

function levelName(column: string) {
  if (/ year$/i.test(column)) return "Year";
  if (/ month$/i.test(column)) return "Month";
  return "Day";
}

export interface ChartViewProps {
  rows: DataRow[];
  chart: ChartSpec;
  className?: string;
  palette?: string[];
  showValues?: boolean;
  onReady?: (chart: ECharts) => void;
}

export function ChartView({ rows, chart, className = "", palette, showValues = false, onReady }: ChartViewProps) {
  const hierarchy = useMemo(() => dateDrillHierarchy(Object.keys(rows[0] ?? {}), chart.xKey), [rows, chart.xKey]);
  const drillable = Boolean(hierarchy) && DRILLABLE_KINDS.has(chart.kind) && rows.length > 0;
  const levels = useMemo(() => {
    if (!hierarchy || !drillable) return [];
    if (hierarchy.length === 3 && !/ year$/i.test(chart.xKey)) {
      const years = new Set(rows.map((row) => String(row[hierarchy[0]] ?? ""))).size;
      if (years <= 1) {
        const months = new Set(rows.map((row) => String(row[hierarchy[1]] ?? ""))).size;
        return hierarchy.slice(months > 1 ? 1 : 2);
      }
    }
    return hierarchy;
  }, [hierarchy, drillable, rows, chart.xKey]);
  const maxDepth = Math.max(levels.length - 1, 0);
  const canDrill = drillable && maxDepth > 0;
  const [path, setPath] = useState<string[]>([]);
  useEffect(() => { setPath([]); }, [chart.id, chart.xKey, chart.kind, rows]);
  const depth = Math.min(path.length, maxDepth);
  const currentColumn = canDrill ? levels[depth] : chart.xKey;
  const drillRows = useMemo(() => {
    if (!canDrill || depth === 0) return rows;
    return rows.filter((row) => path.slice(0, depth).every((value, index) => String(row[levels[index]] ?? "Not set") === value));
  }, [rows, canDrill, depth, path, levels]);
  const drillChart = useMemo(() => canDrill ? { ...chart, xKey: currentColumn } : chart, [chart, canDrill, currentColumn]);
  const option = useMemo(() => buildChartOption(drillRows, drillChart, palette, showValues), [drillRows, drillChart, palette, showValues]);
  const handleClick = useCallback((params: unknown) => {
    if (!canDrill || depth >= maxDepth) return;
    const item = params as { componentType?: string; name?: string };
    if (item.componentType && item.componentType !== "series") return;
    if (item.name === undefined || item.name === null || item.name === "") return;
    setPath((current) => current.length >= maxDepth ? current : [...current, String(item.name)]);
  }, [canDrill, depth, maxDepth]);
  const currentLevel = levelName(currentColumn);
  const atMaxDepth = depth >= maxDepth;

  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      {canDrill && <div className="chart-drill-bar">
        <div className="chart-drill-trail">
          {path.length === 0 ? <span className="chart-drill-level">{currentLevel}</span> : <>
            <button type="button" className="chart-drill-crumb" onClick={() => setPath([])}>{levelName(levels[0])}</button>
            {path.map((value, index) => <span key={`${value}-${index}`} className="chart-drill-segment">
              <span className="chart-drill-sep">›</span>
              {index < path.length - 1
                ? <button type="button" className="chart-drill-crumb" onClick={() => setPath(path.slice(0, index + 1))}>{value}</button>
                : <span className="chart-drill-current">{value}</span>}
            </span>)}
            {!atMaxDepth && <><span className="chart-drill-sep">›</span><span className="chart-drill-level">{currentLevel}</span></>}
          </>}
          {!atMaxDepth && <span className="chart-drill-hint">Click a value to drill down</span>}
        </div>
        {path.length > 0 && <button type="button" className="chart-drill-up" onClick={() => setPath((current) => current.slice(0, -1))}>↑ Drill up</button>}
      </div>}
      <div style={{ flex: 1, minHeight: 0, width: "100%" }}>
        <Suspense fallback={<div aria-label="Loading chart" style={{ width: "100%", height: "100%", minHeight: 180 }} />}>
          <ChartRenderer option={option} onReady={onReady} onClick={handleClick} />
        </Suspense>
      </div>
    </div>
  );
}

export function downloadChartImage(chart: ECharts | null, format: "png" | "svg", name: string) {
  if (!chart) return;
  const href = chart.getDataURL({ type: format, pixelRatio: 2, backgroundColor: "#ffffff", excludeComponents: ["toolbox"] });
  const link = document.createElement("a");
  link.href = href;
  link.download = `${name.trim().replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "chart"}.${format}`;
  link.click();
}
