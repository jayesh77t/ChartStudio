"use client";

import ReactEChartsCore from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import type { ECharts, EChartsOption } from "echarts";
import { BarChart, BoxplotChart, FunnelChart, HeatmapChart, LineChart, PieChart, RadarChart, ScatterChart, TreemapChart } from "echarts/charts";
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";

echarts.use([
  BarChart,
  BoxplotChart,
  FunnelChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  ScatterChart,
  TreemapChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
  SVGRenderer,
]);

export default function ChartRenderer({ option, onReady }: { option: EChartsOption; onReady?: (chart: ECharts) => void }) {
  return <ReactEChartsCore echarts={echarts} option={option} notMerge lazyUpdate opts={{ renderer: "svg" }} style={{ width: "100%", height: "100%" }} onChartReady={onReady} />;
}
