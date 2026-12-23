import type { Aggregation, CellValue, ColumnSummary, DataRow, DatasetSummary } from "./types";

export function toNumber(value: CellValue | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value.replace(/[,$₹€£%\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function aggregate(values: CellValue[], method: Aggregation): number {
  const numbers = values.map(toNumber).filter((value): value is number => value !== null);
  if (method === "COUNT") return values.filter((value) => value !== null && value !== "").length;
  if (method === "COUNT DISTINCT") return new Set(values.filter((value) => value !== null && value !== "").map(String)).size;
  if (numbers.length === 0) return 0;
  if (method === "SUM") return numbers.reduce((total, value) => total + value, 0);
  if (method === "AVERAGE") return numbers.reduce((total, value) => total + value, 0) / numbers.length;
  if (method === "MIN") return Math.min(...numbers);
  if (method === "MAX") return Math.max(...numbers);
  const ordered = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

export function calculateKpiValue(rows: DataRow[], field: string, method: Aggregation): number {
  if (field === "__row_count__") return rows.length;
  if (field === "__completeness__") {
    const columns = Object.keys(rows[0] ?? {});
    if (!rows.length || !columns.length) return 0;
    let filled = 0;
    for (const row of rows) for (const column of columns) {
      const value = row[column];
      if (value !== null && value !== undefined && value !== "") filled++;
    }
    return (filled / (rows.length * columns.length)) * 100;
  }
  return aggregate(rows.map((row) => row[field]), method);
}

export function isDateLike(value: CellValue | undefined): boolean {
  if (typeof value !== "string" || !/\d/.test(value)) return false;
  const text = value.trim();
  if (/[-/T:]/.test(text) && !Number.isNaN(Date.parse(text))) return true;
  if (/^[a-z]{3,9}\s+\d{4}$/i.test(text) && !Number.isNaN(Date.parse(text))) return true;
  return /^\d{1,2}[-/]\d{1,2}[-/]\d{4}\b/.test(text);
}

export function inferColumnType(rows: DataRow[], key: string): ColumnSummary["type"] {
  const values = rows.map((row) => row[key]).filter((value) => value !== null && value !== undefined && value !== "");
  if (!values.length) return "category";
  const numericCount = values.filter((value) => toNumber(value) !== null).length;
  const numbers = values.map(toNumber).filter((value): value is number => value !== null);
  if (/(^|[_\s-])(year|years)([_\s-]|$)/i.test(key) && numbers.length / values.length >= 0.8 && numbers.filter((value) => value >= 1800 && value <= 2200).length / numbers.length >= 0.8) return "date";
  if (numericCount / values.length >= 0.8) return "number";
  const dateCount = values.filter(isDateLike).length;
  if (dateCount / values.length >= 0.8) return "date";
  return "category";
}

export interface ColumnProfile { name: string; type: ColumnSummary["type"]; unique: number; }

const profileCache = new WeakMap<DataRow[], ColumnProfile[]>();

export function profileColumns(rows: DataRow[]): ColumnProfile[] {
  const cached = profileCache.get(rows);
  if (cached) return cached;
  const names = Object.keys(rows[0] ?? {});
  const profiles = names.map((name) => ({ name, nonEmpty: 0, numeric: 0, dates: 0, years: 0, uniqueValues: new Set<string>() }));
  for (const row of rows) for (const profile of profiles) {
    const value = row[profile.name];
    if (value === null || value === undefined || value === "") continue;
    profile.nonEmpty++;
    profile.uniqueValues.add(String(value));
    const number = toNumber(value);
    if (number !== null) {
      profile.numeric++;
      if (number >= 1800 && number <= 2200) profile.years++;
    } else if (isDateLike(value)) profile.dates++;
  }
  const result: ColumnProfile[] = profiles.map((profile) => {
    const type: ColumnProfile["type"] = /(^|[_\s-])(year|years)([_\s-]|$)/i.test(profile.name) && profile.nonEmpty > 0 && profile.years / profile.nonEmpty >= 0.8
      ? "date"
      : profile.nonEmpty > 0 && profile.numeric / profile.nonEmpty >= 0.8
        ? "number"
        : profile.nonEmpty > 0 && profile.dates / profile.nonEmpty >= 0.8
          ? "date"
          : "category";
    return { name: profile.name, type, unique: profile.uniqueValues.size };
  });
  profileCache.set(rows, result);
  return result;
}

const identifierName = /(^|[_\s-])(id|uuid|guid|code|zip|postal|phone|ssn|hash)($|[_\s-])/i;
const timeName = /(^|[_\s-])(year|years|date|timestamp|birth|survey_year|submitted|created|updated)($|[_\s-])/i;
const additiveMeasureName = /revenue|sales|amount|profit|cost|quantity|units?|orders?|volume|spend|balance|transactions?/i;
const averagedMeasureName = /age|salary|income|price|score|rating|rate|percent|pct|margin|ratio|average|avg|importance|alignment|index|satisfaction|likelihood|duration/i;

export function isIdentifierColumn(name: string): boolean {
  return identifierName.test(name);
}

export function isTimeColumn(name: string): boolean {
  return timeName.test(name);
}

export function preferredAggregation(name: string): "SUM" | "AVERAGE" {
  if (averagedMeasureName.test(name)) return "AVERAGE";
  return additiveMeasureName.test(name) ? "SUM" : "AVERAGE";
}

export function recommendedMeasures(rows: DataRow[]): string[] {
  return recommendedMeasuresFromProfiles(profileColumns(rows), rows.length);
}

export function recommendedMeasuresFromProfiles(columns: ColumnProfile[], rowCount: number): string[] {
  return columns
    .filter((column) => column.type === "number" && !isIdentifierColumn(column.name) && !isTimeColumn(column.name))
    .filter((column) => {
      const explicitlyMetric = additiveMeasureName.test(column.name) || averagedMeasureName.test(column.name);
      return explicitlyMetric || rowCount < 5 || column.unique < rowCount * 0.85;
    })
    .sort((left, right) => {
      const rank = (name: string) => additiveMeasureName.test(name) ? 0 : averagedMeasureName.test(name) ? 1 : 2;
      return rank(left.name) - rank(right.name);
    })
    .map((column) => column.name);
}

const summaryCache = new WeakMap<DataRow[], Map<number, DatasetSummary>>();

export function summarizeDataset(rows: DataRow[], maxSample = 12): DatasetSummary {
  const cached = summaryCache.get(rows)?.get(maxSample);
  if (cached) return cached;
  const profiles = profileColumns(rows);
  const profileByName = new Map(profiles.map((profile) => [profile.name, profile]));
  const keys = profiles.map((profile) => profile.name);
  const columns = keys.map((name) => {
    const values = rows.map((row) => row[name]);
    const profile = profileByName.get(name)!;
    const type = profile.type;
    const numbers = values.map(toNumber).filter((value): value is number => value !== null);
    return {
      name,
      type,
      nulls: values.filter((value) => value === null || value === undefined || value === "").length,
      unique: profile.unique,
      ...(type === "number" && numbers.length ? {
        min: Math.min(...numbers),
        max: Math.max(...numbers),
        average: numbers.reduce((sum, value) => sum + value, 0) / numbers.length,
      } : {}),
    } satisfies ColumnSummary;
  });
  const summary = { rowCount: rows.length, columns, sample: rows.slice(0, maxSample) };
  const bySample = summaryCache.get(rows) ?? new Map<number, DatasetSummary>();
  bySample.set(maxSample, summary);
  summaryCache.set(rows, bySample);
  return summary;
}

export function formatNumber(value: number, options?: { currency?: boolean; compact?: boolean }): string {
  const formatter = new Intl.NumberFormat("en-US", {
    ...(options?.currency ? { style: "currency", currency: "USD", maximumFractionDigits: 0 } : {}),
    ...(options?.compact ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 2 }),
  });
  return formatter.format(value);
}

