"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowDown, ArrowDownToLine, ArrowUp, ChevronDown, Columns3, Eye, EyeOff, FileSpreadsheet, Filter, Pencil, Plus, RotateCcw, RotateCw, Search, Sparkles, Trash2, Upload, X } from "lucide-react";
import { downloadTextFile, rowsToCsv } from "@/lib/export-data";
import { generateDashboardFromRows } from "@/lib/dashboard-generator";
import { getExcelSheetNames, parseDatasetFile } from "@/lib/import-data";
import { MAX_DATASET_ROWS } from "@/lib/limits";
import { profileColumns } from "@/lib/kpi";
import { useWorkspaceStore } from "@/lib/workspace-store";
import type { DataRow } from "@/lib/types";

const datasetStatsCache = new WeakMap<DataRow[], { duplicateCount: number; missingCount: number }>();

export function DataEditor() {
  const router = useRouter();
  const params = useSearchParams();
  const rows = useWorkspaceStore((state) => state.rows);
  const fileName = useWorkspaceStore((state) => state.fileName);
  const hiddenColumns = useWorkspaceStore((state) => state.hiddenColumns);
  const dashboards = useWorkspaceStore((state) => state.dashboards);
  const setRows = useWorkspaceStore((state) => state.setRows);
  const setGeneratedDashboard = useWorkspaceStore((state) => state.setGeneratedDashboard);
  const updateCell = useWorkspaceStore((state) => state.updateCell);
  const addRow = useWorkspaceStore((state) => state.addRow);
  const removeRow = useWorkspaceStore((state) => state.removeRow);
  const addColumn = useWorkspaceStore((state) => state.addColumn);
  const removeColumn = useWorkspaceStore((state) => state.removeColumn);
  const renameColumn = useWorkspaceStore((state) => state.renameColumn);
  const toggleColumn = useWorkspaceStore((state) => state.toggleColumn);
  const undo = useWorkspaceStore((state) => state.undo);
  const redo = useWorkspaceStore((state) => state.redo);
  const fileInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const deferredSearch = useDeferredValue(search);
  const [sortKey, setSortKey] = useState("");
  const [sortDesc, setSortDesc] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState("");
  const [busy, setBusy] = useState(false);
  const [building, setBuilding] = useState(false);
  const [notice, setNotice] = useState("");

  const profiles = useMemo(() => profileColumns(rows), [rows]);
  const profileByName = useMemo(() => new Map(profiles.map((column) => [column.name, column])), [profiles]);
  const columns = Object.keys(rows[0] ?? {}).filter((name) => !hiddenColumns.includes(name));
  const allColumns = Object.keys(rows[0] ?? {});
  const { visible, matchingCount } = useMemo(() => {
    if (!deferredSearch && !sortKey) return { visible: rows.slice(0, 100).map((row, index) => ({ row, index })), matchingCount: rows.length };
    const normalizedSearch = deferredSearch.toLowerCase();
    const matching = rows.map((row, index) => ({ row, index })).filter(({ row }) => !normalizedSearch || Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(normalizedSearch)));
    if (sortKey) matching.sort((left, right) => {
      const a = left.row[sortKey]; const b = right.row[sortKey];
      const numberA = Number(a); const numberB = Number(b);
      const comparison = typeof a === "number" || typeof b === "number" ? numberA - numberB : String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });
      return sortDesc ? -comparison : comparison;
    });
    return { visible: matching.slice(0, 100), matchingCount: matching.length };
  }, [rows, deferredSearch, sortKey, sortDesc]);

  const { duplicateCount, missingCount } = useMemo(() => {
    const cached = datasetStatsCache.get(rows);
    if (cached) return cached;
    const seen = new Set<string>(); let duplicates = 0; let missing = 0;
    for (const row of rows) {
      const signature = JSON.stringify(row);
      if (seen.has(signature)) duplicates++; else seen.add(signature);
      missing += Object.values(row).filter((value) => value === "" || value === null || value === undefined).length;
    }
    const stats = { duplicateCount: duplicates, missingCount: missing };
    datasetStatsCache.set(rows, stats);
    return stats;
  }, [rows]);

  async function loadFile(file: File, sheetName?: string) {
    setBusy(true); setNotice("");
    try {
      const parsed = await parseDatasetFile(file, sheetName);
      setRows(parsed, file.name);
      setPendingFile(null); setSheets([]); setSheet("");
      setNotice(`Imported ${parsed.length.toLocaleString()} rows from ${file.name}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The file could not be imported.");
    } finally { setBusy(false); }
  }

  async function chooseFile(file?: File) {
    if (!file) return;
    if (file.name.toLowerCase().endsWith(".xlsx") || file.name.toLowerCase().endsWith(".xls")) {
      try {
        const options = await getExcelSheetNames(file);
        if (options.length > 1) { setPendingFile(file); setSheets(options); setSheet(options[0]); return; }
        await loadFile(file, options[0]);
      } catch (error) { setNotice(error instanceof Error ? error.message : "The workbook could not be read."); }
    } else await loadFile(file);
  }

  function importPasted() {
    const lines = pasteText.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) { setNotice("Paste a header row followed by at least one data row."); return; }
    const delimiter = lines[0].includes("\t") ? "\t" : ",";
    const headers = lines[0].split(delimiter).map((header, index) => header.trim() || `Column ${index + 1}`);
    const pasted: DataRow[] = lines.slice(1).map((line) => {
      const cells = line.split(delimiter);
      return Object.fromEntries(headers.map((header, index) => [header, cells[index]?.trim() ?? ""]));
    });
    setRows(pasted, "Pasted spreadsheet data"); setPasteText(""); setPasteOpen(false); setNotice(`Imported ${pasted.length} pasted rows.`);
  }

  function handleAddColumn() {
    const name = window.prompt("Name your new column");
    if (name) { addColumn(name); setNotice(`Added the “${name}” column.`); }
  }
  function handleRename(key: string) {
    const name = window.prompt("Rename column", key);
    if (name && name !== key) renameColumn(key, name);
  }

  async function buildDashboard() {
    if (!rows.length) return;
    setBuilding(true);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    try {
      const generated = generateDashboardFromRows(rows, fileName, `auto-${Date.now().toString(36)}`);
      setGeneratedDashboard(generated.charts, generated.dashboard);
      router.push("/app/dashboards");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "The dashboard could not be built.");
      setBuilding(false);
    }
  }

  if (!rows.length) return <main className="content"><div className="empty-state card"><span className="empty-state-icon"><Upload size={18} /></span><h1>Upload a dataset first</h1><p>Your imported columns and rows will appear here for review and editing.</p><Link className="action-primary" href="/app">Upload file and build dashboard <ArrowDownToLine size={13} /></Link></div></main>;

  return (
    <main className="content">
      <div className="page-title-row"><div><h1>Your data, ready to explore</h1><p>Clean, edit and shape your dataset before you build a chart.</p></div><div className="page-actions"><button className="action-secondary" onClick={() => setPasteOpen((value) => !value)}><Columns3 size={14} /> Paste data</button><button className="action-secondary" onClick={() => fileInput.current?.click()}><Upload size={14} /> Import file</button><button className="action-primary" onClick={() => void buildDashboard()} disabled={building}>{building ? <RotateCw className="spin" size={13} /> : <Sparkles size={14} />}{dashboards.length ? "Rebuild dashboard" : "Build dashboard"}</button><input ref={fileInput} type="file" accept=".csv,.xlsx,.xls,text/csv" hidden onChange={(event) => { void chooseFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></div></div>

      <section className="card" style={{ padding: 14, marginBottom: 13 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}><div style={{ display: "flex", alignItems: "center", gap: 10 }}><span className="activity-icon"><FileSpreadsheet size={16} /></span><div><strong style={{ display: "block", color: "#434b5f", fontSize: 10 }}>{fileName}</strong><span style={{ display: "block", color: "#99a0ad", fontSize: 9, marginTop: 4 }}>{rows.length.toLocaleString()} rows · {allColumns.length} columns · saved in this browser</span></div></div><div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}><span className="demo-badge">{missingCount.toLocaleString()} missing values</span><span className="demo-badge" style={{ color: duplicateCount ? "#b36e3a" : "#218766", background: duplicateCount ? "#fff9f1" : "#f3fbf7", borderColor: duplicateCount ? "#f3e4d4" : "#e2f2e9" }}>{duplicateCount.toLocaleString()} duplicate rows</span></div></div>
      </section>

      {pasteOpen && <section className="card" style={{ padding: 14, marginBottom: 13 }}><div className="panel-heading"><div><h2>Paste from a spreadsheet</h2><p>Include the column headers on the first line.</p></div><button className="icon-button" onClick={() => setPasteOpen(false)} aria-label="Close paste panel"><X size={15} /></button></div><textarea value={pasteText} onChange={(event) => setPasteText(event.target.value)} placeholder={'Month\tRegion\tRevenue\nJan\tWest\t12400'} style={{ width: "100%", minHeight: 110, marginTop: 11, border: "1px solid #e7e8ef", borderRadius: 8, padding: 10, outlineColor: "#a59af0", fontSize: 10 }} /><button className="action-primary" style={{ marginTop: 9 }} onClick={importPasted}>Import pasted rows <ArrowDownToLine size={13} /></button></section>}

      <label className={`file-drop${dragging ? " dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void chooseFile(event.dataTransfer.files?.[0]); }}>
        <span className="file-drop-icon"><Upload size={17} /></span><span><strong>{busy ? "Reading your file…" : "Drop a CSV or Excel file here"}</strong><small>Up to 200 MB · {MAX_DATASET_ROWS.toLocaleString()} rows max · .csv, .xlsx or .xls</small></span><input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={(event) => { void chooseFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      </label>
      {sheets.length > 1 && pendingFile && <section className="card" style={{ padding: 12, marginTop: 10, display: "flex", alignItems: "center", gap: 9 }}><span style={{ color: "#6d5ddd", fontSize: 10 }}>Choose sheet</span><select className="field-control" style={{ width: 180 }} value={sheet} onChange={(event) => setSheet(event.target.value)}>{sheets.map((name) => <option key={name}>{name}</option>)}</select><button className="action-primary" onClick={() => void loadFile(pendingFile, sheet)}>Import sheet</button><button className="action-secondary" onClick={() => { setPendingFile(null); setSheets([]); }}>Cancel</button></section>}
      {notice && <div className="toast" role="status" style={{ position: "relative", right: "auto", bottom: "auto", marginTop: 10 }}>{notice}</div>}

      <div className="section-heading"><h2>Dataset preview</h2><span style={{ color: "#9aa1af", fontSize: 9 }}>{columns.length} visible columns</span></div>
      <section className="card table-card">
        <div className="table-toolbar"><div className="table-toolbar-left"><label className="searchbox table-search"><Search size={13} /><input placeholder="Search all cells" value={search} onChange={(event) => setSearch(event.target.value)} /><kbd className="kbd">⌕</kbd></label><button className="action-secondary" onClick={handleAddColumn}><Plus size={13} /> Column</button><button className="action-secondary" onClick={addRow}><Plus size={13} /> Row</button></div><div className="table-toolbar-right"><button className="icon-button" title="Undo" aria-label="Undo" onClick={undo}><RotateCcw size={14} /></button><button className="icon-button" title="Redo" aria-label="Redo" onClick={redo}><RotateCw size={14} /></button><details style={{ position: "relative" }}><summary className="action-secondary" style={{ listStyle: "none" }}><Eye size={13} /> Columns <ChevronDown size={12} /></summary><div className="card" style={{ position: "absolute", zIndex: 3, top: 38, right: 0, minWidth: 155, padding: 8 }}>{allColumns.map((column) => <label key={column} className="toggle-row" style={{ padding: "6px 4px" }}><input type="checkbox" checked={!hiddenColumns.includes(column)} onChange={() => toggleColumn(column)} />{column}</label>)}</div></details><button className="action-secondary" onClick={() => downloadTextFile(rowsToCsv(rows), "chart-studio-data.csv", "text/csv;charset=utf-8") }><ArrowDownToLine size={13} /> Export CSV</button><button className="action-secondary" onClick={() => downloadTextFile(JSON.stringify(rows, null, 2), "chart-studio-data.json", "application/json")}>JSON</button></div></div>
        <div className="data-table-wrap"><table className="data-table"><thead><tr><th style={{ width: 42 }}>#</th>{columns.map((column) => <th key={column}><button onClick={() => { if (sortKey === column) setSortDesc((value) => !value); else { setSortKey(column); setSortDesc(false); } }} style={{ display: "inline-flex", alignItems: "center", gap: 5, border: 0, padding: 0, color: "inherit", background: "none", fontSize: "inherit", fontWeight: "inherit", cursor: "pointer" }}>{column}{sortKey === column && (sortDesc ? <ArrowDown size={10} /> : <ArrowUp size={10} />)}</button><span style={{ display: "block", marginTop: 4, color: "#b2b7c2", fontSize: 8, fontWeight: 450 }}>{profileByName.get(column)?.type ?? "category"} · <button style={{ border: 0, padding: 0, color: "#9ea5b2", background: "none", cursor: "pointer" }} title="Rename column" onClick={() => handleRename(column)}><Pencil size={9} /></button> <button style={{ border: 0, padding: 0, color: "#b8bdc7", background: "none", cursor: "pointer" }} title="Delete column" onClick={() => { if (window.confirm(`Delete “${column}” and its values?`)) removeColumn(column); }}><Trash2 size={9} /></button></span></th>)}<th style={{ width: 45 }}><Filter size={12} /></th></tr></thead><tbody>{visible.slice(0, 100).map(({ row, index }) => <tr key={index}><td style={{ color: "#a5abb7", fontSize: 9 }}>{String(index + 1).padStart(2, "0")}</td>{columns.map((column) => <td key={column}><input aria-label={`${column}, row ${index + 1}`} className={typeof row[column] === "number" ? "numeric" : ""} value={row[column] === null || row[column] === undefined ? "" : String(row[column])} onChange={(event) => updateCell(index, column, event.target.value)} /></td>)}<td><button className="icon-button" style={{ width: 25, height: 25 }} title="Delete row" aria-label={`Delete row ${index + 1}`} onClick={() => removeRow(index)}><Trash2 size={12} /></button></td></tr>)}</tbody></table></div>
        <div className="table-footer"><span>Showing {visible.length.toLocaleString()} of {matchingCount.toLocaleString()} matching rows · changes are saved in this browser</span>{matchingCount > 100 && <span>Import is capped at {MAX_DATASET_ROWS.toLocaleString()} rows for responsive editing</span>}</div>
      </section>
    </main>
  );
}

