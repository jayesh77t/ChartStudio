"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileSpreadsheet, LoaderCircle, Sparkles, Upload } from "lucide-react";
import { generateDashboardFromRows } from "@/lib/dashboard-generator";
import { getExcelSheetNames, parseDatasetFile } from "@/lib/import-data";
import { MAX_DATASET_ROWS } from "@/lib/limits";
import { newId, useWorkspaceStore } from "@/lib/workspace-store";

export function DatasetOnboarding() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const rows = useWorkspaceStore((state) => state.rows);
  const fileName = useWorkspaceStore((state) => state.fileName);
  const dashboardExists = useWorkspaceStore((state) => state.dashboards.length > 0);
  const setRows = useWorkspaceStore((state) => state.setRows);
  const setGeneratedDashboard = useWorkspaceStore((state) => state.setGeneratedDashboard);
  const [busy, setBusy] = useState(false);
  const [building, setBuilding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState("");

  async function importFile(file: File, sheetName?: string) {
    setBusy(true);
    setError("");
    try {
      const data = await parseDatasetFile(file, sheetName);
      setRows(data, file.name);
      setPendingFile(null);
      setSheets([]);
      setSheet("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The file could not be imported.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseFile(file?: File) {
    if (!file) return;
    if (rows.length && !window.confirm("Replace the current dataset and its dashboard with this file?")) return;
    setError("");
    if (/\.xlsx?$/i.test(file.name)) {
      setBusy(true);
      try {
        const options = await getExcelSheetNames(file);
        if (options.length > 1) {
          setPendingFile(file);
          setSheets(options);
          setSheet(options[0]);
          return;
        }
        await importFile(file, options[0]);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "The workbook could not be read.");
      } finally {
        setBusy(false);
      }
    } else {
      await importFile(file);
    }
  }

  async function buildDashboard() {
    if (!rows.length) return;
    setBuilding(true);
    setError("");
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const generated = generateDashboardFromRows(rows, fileName, `auto-${newId()}`);
      setGeneratedDashboard(generated.charts, generated.dashboard);
      router.push("/app/dashboards");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The dashboard could not be built.");
      setBuilding(false);
    }
  }

  const columns = Object.keys(rows[0] ?? {});
  const preview = rows.slice(0, 3);

  return (
    <main className="content">
      <div className="page-title-row">
        <div><h1>Build a dashboard from your data</h1><p>Upload a spreadsheet, then let Chart Studio select useful metrics and charts from its columns.</p></div>
      </div>

      {!rows.length ? (
        <label className={`file-drop${dragging ? " dragging" : ""}`} style={{ minHeight: 235, justifyContent: "center", marginTop: 24 }} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void chooseFile(event.dataTransfer.files?.[0]); }}>
          <span className="file-drop-icon"><Upload size={22} /></span>
          <span><strong>{busy ? "Reading your file…" : "Choose or drop your data file"}</strong><small>CSV, XLSX or XLS · up to 200 MB · {MAX_DATASET_ROWS.toLocaleString()} rows max</small></span>
          <input type="file" accept=".csv,.xlsx,.xls,text/csv" hidden onChange={(event) => { void chooseFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
        </label>
      ) : (
        <>
          <section className="card" style={{ padding: 18, marginTop: 20 }}>
            <div className="panel-heading" style={{ alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                <span className="activity-icon"><FileSpreadsheet size={17} /></span>
                <div><h2>{fileName}</h2><p>{rows.length.toLocaleString()} rows · {columns.length} columns · saved in this browser</p></div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="action-secondary" onClick={() => fileInput.current?.click()}><Upload size={13} /> Replace file</button>
                <button className="action-primary" onClick={() => void buildDashboard()} disabled={building || busy}>{building ? <LoaderCircle size={13} className="spin" /> : <Sparkles size={13} />} {dashboardExists ? "Rebuild dashboard" : "Build dashboard"} <ArrowRight size={13} /></button>
                <input ref={fileInput} type="file" accept=".csv,.xlsx,.xls,text/csv" hidden onChange={(event) => { void chooseFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
              </div>
            </div>
            {preview.length > 0 && <div style={{ overflowX: "auto", marginTop: 15 }}><table className="data-table"><thead><tr>{columns.slice(0, 8).map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{preview.map((row, index) => <tr key={index}>{columns.slice(0, 8).map((column) => <td key={column}>{String(row[column] ?? "")}</td>)}</tr>)}</tbody></table></div>}
          </section>
          <p className="field-help" style={{ marginTop: 10 }}>The dashboard is generated from this file’s real columns and values. You can edit charts and metrics after it is built.</p>
        </>
      )}

      {sheets.length > 1 && pendingFile && <section className="card" style={{ padding: 12, marginTop: 12, display: "flex", alignItems: "center", gap: 9 }}><span style={{ color: "#6d5ddd", fontSize: 10 }}>Choose sheet</span><select className="field-control" style={{ width: 180 }} value={sheet} onChange={(event) => setSheet(event.target.value)}>{sheets.map((name) => <option key={name}>{name}</option>)}</select><button className="action-primary" disabled={busy} onClick={() => void importFile(pendingFile, sheet)}>Import sheet</button><button className="action-secondary" onClick={() => { setPendingFile(null); setSheets([]); }}>Cancel</button></section>}
      {error && <div role="alert" className="toast" style={{ position: "relative", right: "auto", bottom: "auto", marginTop: 12 }}>{error}</div>}
    </main>
  );
}
