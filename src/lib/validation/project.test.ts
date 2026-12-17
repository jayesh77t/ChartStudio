import { describe, expect, it } from "vitest";
import { validateProjectReferences } from "./project";

const rows = [{ Region: "North", Revenue: 120 }, { Region: "South", Revenue: 160 }];

describe("saved project references", () => {
  it("accepts chart and dashboard references that belong to the dataset", () => {
    expect(validateProjectReferences(rows, [{ id: "revenue", title: "Revenue", kind: "bar", xKey: "Region", yKey: "Revenue", aggregation: "SUM", color: "#6c5ce7" }], [
      { id: "sales", name: "Sales", widgets: [{ id: "chart-one", kind: "chart", chartId: "revenue" }, { id: "kpi-one", kind: "kpi", title: "Total revenue", field: "Revenue", aggregation: "SUM" }] },
    ])).toBeNull();
  });

  it("rejects missing dataset columns and missing chart widgets", () => {
    expect(validateProjectReferences(rows, [{ id: "bad", title: "Missing field", kind: "bar", xKey: "Region", yKey: "Not a column", aggregation: "SUM", color: "#6c5ce7" }], [])).toContain("references a column");
    expect(validateProjectReferences(rows, [], [{ id: "project", name: "Uploaded file", widgets: [{ id: "missing", kind: "chart", chartId: "unknown" }] }])).toContain("chart that is not in this project");
  });
});
