import { describe, expect, it } from "vitest";
import { buildInsightContext } from "./ai-context";
import type { ChartSpec } from "./types";

describe("insight context", () => {
  it("includes long date series, sorts them by date, and keeps each date column separate", () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      release_date: `${2000 + index}-06-15`,
      last_update: index % 2 ? "2018-01-01" : "2020-01-01",
      total_sales: index === 18 ? 148.03 : 1,
    }));
    const chart: ChartSpec = {
      id: "sales-over-time",
      title: "Sales Over Time",
      kind: "line",
      xKey: "release_date",
      yKey: "total_sales",
      aggregation: "SUM",
      color: "#6c5ce7",
    };
    const context = buildInsightContext(rows, [chart], []);
    const releaseYear = context.groups.find((group) => group.dimension === "release_date Year" && group.metric === "total_sales");
    expect(releaseYear?.series).toHaveLength(30);
    expect(releaseYear?.series[0].label).toBe("2000");
    expect(releaseYear?.series.at(-1)?.label).toBe("2029");
    expect(releaseYear?.series.find((item) => item.label === "2018")?.value).toBe(148.03);
    expect(context.groups.some((group) => group.dimension === "last_update Year")).toBe(false);
    expect(context.groups.findIndex((group) => group.dimension === "release_date Year")).toBe(0);
    expect(context.groups.some((group) => group.dimension === "release_date")).toBe(false);
    expect(context.groups.some((group) => / Month$/.test(group.dimension))).toBe(false);
    const withUpdateChart = buildInsightContext(rows, [{ ...chart, id: "updates", xKey: "last_update" }], []);
    expect(withUpdateChart.groups.some((group) => group.dimension === "last_update Year")).toBe(true);
  });

  it("limits metrics and dimensions so the payload fits small token limits", () => {
    const rows = Array.from({ length: 40 }, (_, index) => ({
      region: `Region ${index % 20}`,
      product: `Product ${index % 10}`,
      channel: `Channel ${index % 6}`,
      units: index,
      revenue: index * 2,
      cost: index * 3,
      profit: index * 4,
      score: index % 5,
    }));
    const context = buildInsightContext(rows, [], []);
    expect(new Set(context.groups.map((group) => group.metric)).size).toBeLessThanOrEqual(3);
    expect(new Set(context.groups.map((group) => group.dimension)).size).toBeLessThanOrEqual(6);
    expect(context.groups.length).toBeLessThanOrEqual(18);
    for (const group of context.groups) expect(group.series.length).toBeLessThanOrEqual(8);
  });
});
