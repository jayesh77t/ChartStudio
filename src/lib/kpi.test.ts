import { describe, expect, it } from "vitest";
import { aggregate, inferColumnType, preferredAggregation, recommendedMeasures, summarizeDataset } from "./kpi";

const rows = [
  { Revenue: 120, Region: "North" },
  { Revenue: 160, Region: "South" },
];

describe("KPI calculations", () => {
  it("calculates common aggregations from actual values", () => {
    const values = [4, 8, 12, null, ""];
    expect(aggregate(values, "SUM")).toBe(24);
    expect(aggregate(values, "AVERAGE")).toBe(8);
    expect(aggregate(values, "COUNT")).toBe(3);
    expect(aggregate(["a", "a", "b"], "COUNT DISTINCT")).toBe(2);
    expect(aggregate(values, "MEDIAN")).toBe(8);
  });

  it("identifies numeric and category columns and summarizes a dataset", () => {
    expect(inferColumnType(rows, "Revenue")).toBe("number");
    expect(inferColumnType(rows, "Region")).toBe("category");
    expect(inferColumnType([{ survey_year: 2024 }, { survey_year: 2025 }], "survey_year")).toBe("date");
    expect(inferColumnType([{ Month: "Jan 2024" }, { Month: "Feb 2024" }], "Month")).toBe("date");
    expect(inferColumnType([{ Month: "Jan" }, { Month: "Feb" }], "Month")).toBe("category");
    const summary = summarizeDataset(rows);
    expect(summary.rowCount).toBe(rows.length);
    expect(summary.columns.find((column) => column.name === "Revenue")?.min).toBeGreaterThan(0);
  });

  it("recommends meaningful measures and avoids summing scores or demographic years", () => {
    const data = [
      { age: 30, survey_year: 2024, birth_year: 1994, values_alignment_importance: 4, revenue: 250 },
      { age: 40, survey_year: 2025, birth_year: 1984, values_alignment_importance: 3, revenue: 300 },
    ];
    expect(recommendedMeasures(data)).toEqual(["revenue", "age", "values_alignment_importance"]);
    expect(preferredAggregation("age")).toBe("AVERAGE");
    expect(preferredAggregation("values_alignment_importance")).toBe("AVERAGE");
    expect(preferredAggregation("revenue")).toBe("SUM");
  });
});

