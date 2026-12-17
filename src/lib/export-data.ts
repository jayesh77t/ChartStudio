import type { DataRow } from "./types";

function safeCell(value: unknown): string {
  const raw = String(value ?? "");
  const protectedValue = typeof value === "string" && /^[=+@\-]/.test(raw) ? `'${raw}` : raw;
  return `"${protectedValue.replace(/"/g, '""')}"`;
}

export function rowsToCsv(rows: DataRow[]): string {
  if (!rows.length) return "";
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return [keys.map(safeCell).join(","), ...rows.map((row) => keys.map((key) => safeCell(row[key])).join(","))].join("\r\n");
}

export function downloadTextFile(contents: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function downloadDashboardPdf(element: HTMLElement | null, name: string) {
  if (!element) return;
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const canvas = await html2canvas(element, { scale: 2, backgroundColor: "#f7f8fc", useCORS: true });
  const pdf = new jsPDF({ orientation: canvas.width > canvas.height ? "landscape" : "portrait", unit: "px", format: [canvas.width, canvas.height] });
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, canvas.width, canvas.height);
  pdf.save(`${name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "dashboard"}.pdf`);
}

export async function downloadDashboardPng(element: HTMLElement | null, name: string) {
  if (!element) return;
  const { default: html2canvas } = await import("html2canvas");
  const canvas = await html2canvas(element, { scale: 2, backgroundColor: "#f7f8fc", useCORS: true });
  const link = document.createElement("a");
  link.download = `${name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "dashboard"}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

