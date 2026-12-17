import Papa from "papaparse";
import { MAX_DATASET_COLUMNS, MAX_DATASET_ROWS, MAX_IMPORT_FILE_BYTES } from "./limits";
import type { DataRow } from "./types";

function validateFileSize(file: File) {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error("Files must be 200 MB or smaller.");
}

export async function getExcelSheetNames(file: File): Promise<string[]> {
  validateFileSize(file);
  if (!/[.]xlsx?$/i.test(file.name)) return [];
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", bookSheets: true });
  return workbook.SheetNames;
}

export async function parseDatasetFile(file: File, sheetName?: string): Promise<DataRow[]> {
  validateFileSize(file);
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "csv" || file.type === "text/csv") {
    const result = await new Promise<Papa.ParseResult<DataRow>>((resolve, reject) => {
      Papa.parse<DataRow>(file, {
        header: true,
        skipEmptyLines: "greedy",
        dynamicTyping: true,
        preview: MAX_DATASET_ROWS + 1,
        worker: true,
        complete: resolve,
        error: reject,
      });
    });
    if (result.errors.some((error) => error.type === "Delimiter" || error.type === "Quotes")) {
      throw new Error("This CSV could not be read. Check that its columns and quotes are valid.");
    }
    return normalizeRows(result.data, result.meta.fields ?? []);
  }
  if (["xlsx", "xls"].includes(extension ?? "")) {
    const XLSX = await import("xlsx");
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array", cellDates: true, dense: true });
    const selectedSheet = sheetName && workbook.SheetNames.includes(sheetName) ? sheetName : workbook.SheetNames[0];
    const firstSheet = selectedSheet ? workbook.Sheets[selectedSheet] : undefined;
    if (!firstSheet) throw new Error("This workbook has no readable sheets.");
    const values = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "", raw: false, dateNF: "yyyy-mm-dd" });
    return normalizeRows(values as DataRow[], Object.keys(values[0] ?? {}));
  }
  throw new Error("Choose a .csv, .xlsx or .xls file.");
}

function normalizeRows(rows: DataRow[], fields: string[]): DataRow[] {
  if (rows.length > MAX_DATASET_ROWS) throw new Error(`A dataset can contain up to ${MAX_DATASET_ROWS.toLocaleString()} rows.`);
  if (fields.length > MAX_DATASET_COLUMNS) throw new Error(`A dataset can contain up to ${MAX_DATASET_COLUMNS} columns.`);
  const cleanedFields = fields.map((field, index) => field?.trim() || `Column ${index + 1}`);
  if (!cleanedFields.length) throw new Error("The file needs a header row with column names.");
  const uniqueFields = cleanedFields.map((field, index) => cleanedFields.indexOf(field) === index ? field : `${field} ${index + 1}`);
  const cleaned = rows.map((row) => Object.fromEntries(uniqueFields.map((key, index) => [key, normalizeValue(row[cleanedFields[index]])])) as DataRow);
  if (!cleaned.length) throw new Error("The file does not contain any data rows.");
  return cleaned;
}

function normalizeValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return String(value);
}

