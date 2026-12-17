import { describe, expect, it } from "vitest";
import { chunkDatasetRows, measureRowsJsonBytes } from "./dataset-size";

describe("dataset size and chunking", () => {
  it("measures UTF-8 JSON and chunks rows without changing their order", () => {
    const rows = [
      { region: "North", value: 12, note: "café" },
      { region: "South", value: 19, note: "a longer note" },
      { region: "East", value: 7, note: "end" },
    ];
    const expectedSize = new TextEncoder().encode(JSON.stringify(rows)).byteLength;
    const packed = chunkDatasetRows(rows, 64);
    expect(packed.byteSize).toBe(expectedSize);
    expect(measureRowsJsonBytes(rows)).toBe(expectedSize);
    expect(packed.chunks.flat()).toEqual(rows);
    expect(packed.chunks.every((chunk) => new TextEncoder().encode(JSON.stringify(chunk)).byteLength <= 64)).toBe(true);
  });

  it("stops counting once the configured limit is crossed", () => {
    const rows = [{ value: "x".repeat(80) }, { value: "y".repeat(80) }];
    expect(measureRowsJsonBytes(rows, 40)).toBeGreaterThan(40);
  });
});
