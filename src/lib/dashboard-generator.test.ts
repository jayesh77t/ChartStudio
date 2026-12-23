import { describe, expect, it } from "vitest";
import { generateDashboardFromRows } from "./dashboard-generator";

describe("automatic dashboard generation", () => {
  it("builds KPIs and charts from the uploaded columns", () => {
    const rows = [
      { Period: "2026-01-01", Department: "North", NetSales: 1250, MarginRate: 0.21 },
      { Period: "2026-02-01", Department: "South", NetSales: 1875, MarginRate: 0.24 },
      { Period: "2026-03-01", Department: "North", NetSales: 1620, MarginRate: 0.2 },
    ];

    const result = generateDashboardFromRows(rows, "quarter_results.csv", "test");
    expect(result.dashboard.name).toBe("Quarter results dashboard");
    expect(result.dashboard.widgets.some((widget) => widget.kind === "kpi" && widget.field === "NetSales")).toBe(true);
    expect(result.charts[0]).toMatchObject({ xKey: "Period", yKey: "NetSales", kind: "line" });
    expect(result.dashboard.widgets.some((widget) => widget.kind === "chart" && widget.chartId === result.charts[0].id)).toBe(true);
  });

  it("rejects an empty upload", () => {
    expect(() => generateDashboardFromRows([], "empty.csv")).toThrow("Upload a dataset");
  });

  it("varies response-count charts across dimensions when measures run out", () => {
    const rows = [
      { purchase_type: "Online", ticket_type: "Advance", journey_status: "On time", ticket_class: "Economy", price_label: "Low", price: 24 },
      { purchase_type: "Station", ticket_type: "Off-peak", journey_status: "Delayed", ticket_class: "Business", price_label: "High", price: 42 },
      { purchase_type: "Online", ticket_type: "Anytime", journey_status: "On time", ticket_class: "Economy", price_label: "Low", price: 18 },
      { purchase_type: "Station", ticket_type: "Advance", journey_status: "Delayed", ticket_class: "First", price_label: "Medium", price: 36 },
    ];
    const result = generateDashboardFromRows(rows, "tickets.csv", "test");
    const chartKinds = new Set(result.charts.map((chart) => chart.kind));
    expect(chartKinds.has("bar")).toBe(true);
    expect(chartKinds.has("stackedBar")).toBe(true);
    expect(chartKinds.has("horizontalBar")).toBe(true);
    expect(chartKinds.has("donut")).toBe(true);
  });

  it("uses a year column for year-wise charts when the data covers several years", () => {
    const rows = [
      { OrderDate: "2024-01-15", Region: "North", Sales: 100 },
      { OrderDate: "2024-06-20", Region: "South", Sales: 150 },
      { OrderDate: "2025-02-11", Region: "North", Sales: 220 },
      { OrderDate: "2025-09-03", Region: "South", Sales: 180 },
    ];
    const result = generateDashboardFromRows(rows, "orders.csv", "test");
    const dateChart = result.charts.find((chart) => chart.xKey === "OrderDate Year");
    expect(dateChart).toMatchObject({ kind: "line", yKey: "Sales" });
    expect(result.charts.some((chart) => chart.xKey === "OrderDate")).toBe(false);
  });

  it("uses averages for survey scores and age, omits year totals, and builds more comparisons", () => {
    const rows = [
      { survey_year: 2024, birth_year: 1994, age: 30, gender: "Woman", device: "Mobile", region: "North", values_alignment_importance: 4, annual_sales: 2400 },
      { survey_year: 2025, birth_year: 1988, age: 36, gender: "Man", device: "Desktop", region: "South", values_alignment_importance: 3, annual_sales: 1800 },
      { survey_year: 2025, birth_year: 2000, age: 24, gender: "Woman", device: "Mobile", region: "North", values_alignment_importance: 5, annual_sales: 3100 },
    ];

    const result = generateDashboardFromRows(rows, "survey.csv", "test");
    const kpis = result.dashboard.widgets.filter((widget) => widget.kind === "kpi");
    expect(kpis.find((widget) => widget.kind === "kpi" && widget.field === "age")).toMatchObject({ aggregation: "AVERAGE", title: "Average Age" });
    expect(kpis.find((widget) => widget.kind === "kpi" && widget.field === "values_alignment_importance")).toMatchObject({ aggregation: "AVERAGE" });
    expect(kpis.some((widget) => widget.kind === "kpi" && /year/i.test(widget.field))).toBe(false);
    expect(new Set(kpis.map((widget) => widget.kind === "kpi" ? widget.field : "")).size).toBe(kpis.length);
    expect(result.dashboard.widgets.some((widget) => widget.kind === "text" && widget.title.startsWith("Key finding"))).toBe(false);
    expect(result.charts.length).toBeGreaterThan(3);
    expect(result.charts.every((chart) => chart.aggregation !== "SUM" || chart.yKey === "annual_sales")).toBe(true);
  });
});
