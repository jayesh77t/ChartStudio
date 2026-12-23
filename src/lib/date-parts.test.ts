import { describe, expect, it } from "vitest";
import { dateDrillHierarchy, withDateParts } from "./date-parts";

describe("date parts", () => {
  it("adds year and month columns for date columns", () => {
    const rows = [
      { OrderDate: "2024-01-15", Sales: 100 },
      { OrderDate: "2025-03-02", Sales: 200 },
    ];
    const result = withDateParts(rows);
    expect(result[0]).toMatchObject({ "OrderDate Year": 2024, "OrderDate Month": "Jan 2024" });
    expect(result[1]).toMatchObject({ "OrderDate Year": 2025, "OrderDate Month": "Mar 2025" });
    expect(withDateParts(result)).toBe(result);
  });

  it("keeps year-only columns unchanged and leaves files without dates unchanged", () => {
    const rows = [{ survey_year: 2024, sales: 10 }, { survey_year: 2025, sales: 20 }];
    expect(withDateParts(rows)).toBe(rows);
  });

  it("reads day-first dates and leaves empty values blank", () => {
    const result = withDateParts([{ OrderDate: "15/01/2024", Sales: 100 }, { OrderDate: "", Sales: 50 }]);
    expect(result[0]).toMatchObject({ "OrderDate Year": 2024, "OrderDate Month": "Jan 2024" });
    expect(result[1]).toMatchObject({ "OrderDate Year": "", "OrderDate Month": "" });
  });

  it("adds parts to a date column whose name ends with Month", () => {
    const result = withDateParts([{ "Report Month": "2024-01-15" }]);
    expect(result[0]).toMatchObject({ "Report Month Year": 2024, "Report Month Month": "Jan 2024" });
    expect(dateDrillHierarchy(Object.keys(result[0]), "Report Month")).toEqual(["Report Month Year", "Report Month Month", "Report Month"]);
  });

  it("builds year, month and day drill levels for date charts", () => {
    const rows = withDateParts([{ OrderDate: "2024-01-15" }]);
    const keys = Object.keys(rows[0]);
    expect(dateDrillHierarchy(keys, "OrderDate")).toEqual(["OrderDate Year", "OrderDate Month", "OrderDate"]);
    expect(dateDrillHierarchy(keys, "OrderDate Year")).toEqual(["OrderDate Year", "OrderDate Month", "OrderDate"]);
    expect(dateDrillHierarchy(keys, "OrderDate Month")).toEqual(["OrderDate Month", "OrderDate"]);
    expect(dateDrillHierarchy(keys, "Sales")).toBeNull();
  });
});
