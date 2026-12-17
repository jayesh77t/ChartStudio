import type { DataRow } from "./types";

const encoder = new TextEncoder();

export function measureRowsJsonBytes(rows: DataRow[], stopAfter = Number.POSITIVE_INFINITY): number {
  let bytes = 2; // The opening and closing array brackets.
  for (let index = 0; index < rows.length; index++) {
    bytes += (index ? 1 : 0) + encoder.encode(JSON.stringify(rows[index])).byteLength;
    if (bytes > stopAfter) return bytes;
  }
  return bytes;
}

export function chunkDatasetRows(rows: DataRow[], maxChunkBytes: number): { chunks: DataRow[][]; byteSize: number } {
  const chunks: DataRow[][] = [];
  let current: DataRow[] = [];
  let currentBytes = 2;
  let byteSize = 2;

  for (const row of rows) {
    const rowBytes = encoder.encode(JSON.stringify(row)).byteLength;
    if (rowBytes + 2 > maxChunkBytes) throw new Error("A single row is too large to store safely in the cloud dataset.");
    if (current.length && currentBytes + rowBytes + 1 > maxChunkBytes) {
      chunks.push(current);
      current = [];
      currentBytes = 2;
    }
    const commaBytes = current.length ? 1 : 0;
    current.push(row);
    currentBytes += commaBytes + rowBytes;
    byteSize += (chunks.length || current.length > 1 ? 1 : 0) + rowBytes;
  }
  if (current.length) chunks.push(current);
  return { chunks, byteSize };
}
