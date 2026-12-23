import { profileColumns } from "./kpi";
import type { CellValue, DataRow } from "./types";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function derivedColumnNames(keys: Iterable<string>): Set<string> {
  const keySet = new Set(keys);
  const names = new Set<string>();
  for (const key of keySet) {
    if (!key.endsWith(" Year")) continue;
    const base = key.slice(0, -5);
    if (keySet.has(`${base} Month`)) {
      names.add(key);
      names.add(`${base} Month`);
    }
  }
  return names;
}

function datePartNames(source: string) {
  return { year: `${source} Year`, month: `${source} Month` };
}

function parseDateParts(value: CellValue): { year: number; month: number } | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  const iso = /^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?/.exec(text);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    return year >= 1800 && year <= 2200 && month >= 1 && month <= 12 ? { year, month } : null;
  }
  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) {
    const date = new Date(parsed);
    return { year: date.getFullYear(), month: date.getMonth() + 1 };
  }
  const dayFirst = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/.exec(text);
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = Number(dayFirst[2]);
    const year = Number(dayFirst[3]);
    if (year >= 1800 && year <= 2200 && month >= 1 && month <= 12 && day >= 1 && day <= 31) return { year, month };
  }
  return null;
}

function formatMonth(year: number, month: number) {
  return `${MONTH_LABELS[month - 1] ?? month} ${year}`;
}

function findDateSources(rows: DataRow[]): string[] {
  const derived = derivedColumnNames(Object.keys(rows[0]));
  return profileColumns(rows)
    .filter((column) => column.type === "date" && !derived.has(column.name))
    .map((column) => column.name)
    .filter((name) => rows.some((row) => parseDateParts(row[name]) !== null));
}

export function withDateParts(rows: DataRow[]): DataRow[] {
  if (!rows.length) return rows;
  const keys = new Set(Object.keys(rows[0]));
  const targets = findDateSources(rows)
    .map((source) => ({ source, ...datePartNames(source) }))
    .filter((target) => !keys.has(target.year) || !keys.has(target.month));
  if (!targets.length) return rows;
  return rows.map((row) => {
    const next: DataRow = { ...row };
    for (const target of targets) {
      const parts = parseDateParts(row[target.source]);
      if (!keys.has(target.year)) next[target.year] = parts ? parts.year : "";
      if (!keys.has(target.month)) next[target.month] = parts ? formatMonth(parts.year, parts.month) : "";
    }
    return next;
  });
}

export function dateDrillHierarchy(keys: Iterable<string>, xKey: string): string[] | null {
  const keySet = new Set(keys);
  const derived = derivedColumnNames(keySet);
  for (const source of keySet) {
    if (derived.has(source) || !keySet.has(`${source} Year`) || !keySet.has(`${source} Month`)) continue;
    const year = `${source} Year`;
    const month = `${source} Month`;
    if (xKey === source || xKey === year) return [year, month, source];
    if (xKey === month) return [month, source];
  }
  return null;
}
