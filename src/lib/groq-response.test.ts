import { describe, expect, it } from "vitest";
import { normalizeAggregation, normalizeChartType } from "./groq-response";

describe("Groq response normalization", () => {
  it("accepts lowercase and aliased aggregation names", () => {
    expect(normalizeAggregation("sum")).toBe("SUM");
    expect(normalizeAggregation("Average")).toBe("AVERAGE");
    expect(normalizeAggregation("avg")).toBe("AVERAGE");
    expect(normalizeAggregation("count_distinct")).toBe("COUNT DISTINCT");
    expect(normalizeAggregation("distinct count")).toBe("COUNT DISTINCT");
    expect(normalizeAggregation("median")).toBe("MEDIAN");
    expect(normalizeAggregation("growth")).toBeNull();
    expect(normalizeAggregation(undefined)).toBeNull();
  });

  it("maps model chart names and KPI cards to supported chart kinds", () => {
    expect(normalizeChartType("KPI")).toBe("bar");
    expect(normalizeChartType("metric")).toBe("bar");
    expect(normalizeChartType("horizontal_bar")).toBe("horizontalBar");
    expect(normalizeChartType("stacked_bar")).toBe("stackedBar");
    expect(normalizeChartType("Doughnut")).toBe("donut");
    expect(normalizeChartType("box_plot")).toBe("boxplot");
    expect(normalizeChartType("unknown-chart")).toBe("bar");
    expect(normalizeChartType(undefined)).toBe("bar");
  });
});
