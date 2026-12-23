import { describe, expect, it } from "vitest";
import { buildChartOption } from "./charting";

const rows = [
  { Month: "Jan", Revenue: 120 },
  { Month: "Feb", Revenue: 160 },
];

describe("chart option engine", () => {
  it("builds chart series from uploaded dataset rows", () => {
    const option = buildChartOption(rows, { id: "test", title: "Revenue", kind: "line", xKey: "Month", yKey: "Revenue", aggregation: "SUM", color: "#6c5ce7" });
    expect(option.xAxis).toMatchObject({ data: ["Jan", "Feb"] });
    expect(option.series).toBeDefined();
  });

  it("sorts month labels from January to December", () => {
    const monthly = [
      { Month: "Mar 2024", Sales: 30 },
      { Month: "Jan 2024", Sales: 10 },
      { Month: "Dec 2024", Sales: 120 },
      { Month: "Feb 2024", Sales: 20 },
    ];
    const option = buildChartOption(monthly, { id: "months", title: "Sales", kind: "line", xKey: "Month", yKey: "Sales", aggregation: "SUM", color: "#6c5ce7" });
    expect(option.xAxis).toMatchObject({ data: ["Jan 2024", "Feb 2024", "Mar 2024", "Dec 2024"] });
  });

  it("keeps empty datasets in an editable empty state", () => {
    expect(buildChartOption([], { id: "empty", title: "Empty", kind: "bar", xKey: "x", yKey: "y", aggregation: "SUM", color: "#6c5ce7" }).title).toBeDefined();
  });

  it("supports stacked area and step line charts", () => {
    const grouped = [
      { Month: "Jan", Revenue: 120, Region: "North" },
      { Month: "Jan", Revenue: 80, Region: "South" },
      { Month: "Feb", Revenue: 160, Region: "North" },
    ];
    const option = buildChartOption(grouped, { id: "stacked", title: "Revenue", kind: "stackedArea", xKey: "Month", yKey: "Revenue", seriesKey: "Region", aggregation: "SUM", color: "#6c5ce7" });
    const series = option.series as { type: string; stack: string }[];
    expect(series).toHaveLength(2);
    expect(series[0]).toMatchObject({ type: "line", stack: "total" });
    expect(buildChartOption(rows, { id: "step", title: "Revenue", kind: "stepLine", xKey: "Month", yKey: "Revenue", aggregation: "SUM", color: "#6c5ce7" }).series).toBeDefined();
  });

  it("splits selected categories into legend series and honors display toggles", () => {
    const option = buildChartOption([
      { Month: "Jan", Revenue: 120, Region: "North" },
      { Month: "Jan", Revenue: 80, Region: "South" },
      { Month: "Feb", Revenue: 160, Region: "North" },
    ], { id: "split", title: "Revenue", kind: "line", xKey: "Month", yKey: "Revenue", seriesKey: "Region", aggregation: "SUM", color: "#6c5ce7", showLegend: true, showTooltip: false });
    expect(option.series).toHaveLength(2);
    expect(option.legend).toBeDefined();
    expect(option.tooltip).toMatchObject({ show: false });
    const noLegend = buildChartOption(rows, { id: "plain", title: "Revenue", kind: "bar", xKey: "Month", yKey: "Revenue", aggregation: "SUM", color: "#6c5ce7", showLegend: false });
    expect(noLegend.legend).toBeUndefined();
  });
});
