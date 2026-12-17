import { describe, expect, it } from "vitest";
import { rowsToCsv } from "./export-data";

describe("CSV exports", () => {
  it("quotes values and neutralizes spreadsheet formulas in text", () => {
    expect(rowsToCsv([{ Name: "=IMPORTXML(1)", Amount: -12 }])).toBe('"Name","Amount"\r\n"\'=IMPORTXML(1)","-12"');
  });
});
