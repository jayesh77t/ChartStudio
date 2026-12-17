"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowRight, Clock3, Cloud, FileSpreadsheet, FolderKanban, LoaderCircle, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { measureRowsJsonBytes } from "@/lib/dataset-size";
import { MAX_CLOUD_DATASET_BYTES } from "@/lib/limits";
import type { ChartSpec, DataRow, Widget } from "@/lib/types";

type CloudProject = { id: string; name: string; fileName?: string; rowCount?: number; updatedAt?: string };

export function ProjectsPage() {
  const { data: session, isPending } = authClient.useSession();
  const [projects, setProjects] = useState<CloudProject[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loadingId, setLoadingId] = useState("");
  const projectName = useWorkspaceStore((state) => state.projectName);
  const fileName = useWorkspaceStore((state) => state.fileName);
  const rows = useWorkspaceStore((state) => state.rows);
  const loadCloudProject = useWorkspaceStore((state) => state.loadCloudProject);

  async function refresh() {
    const response = await fetch("/api/projects", { cache: "no-store" });
    const result = await response.json();
    if (response.ok) setProjects(result.projects ?? []);
    else if (response.status !== 401) setNotice(result.error ?? "Cloud projects could not be loaded.");
  }

  useEffect(() => { if (session?.user) void refresh(); else setProjects([]); }, [session?.user?.id]);

  async function saveCloud() {
    if (!rows.length) { setNotice("Upload a dataset before saving a project."); return; }
    const state = useWorkspaceStore.getState();
    if (measureRowsJsonBytes(state.rows, MAX_CLOUD_DATASET_BYTES) > MAX_CLOUD_DATASET_BYTES) {
      setNotice("Cloud datasets are limited to 100 MB. Reduce the dataset size before saving it.");
      return;
    }
    setBusy(true); setNotice("");
    try {
      const response = await fetch(state.cloudProjectId ? `/api/projects/${state.cloudProjectId}` : "/api/projects", { method: state.cloudProjectId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: state.projectName, fileName: state.fileName, rows: state.rows, charts: state.charts, dashboards: state.dashboards, selectedDashboardId: state.selectedDashboardId, widgets: state.widgets }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Cloud save failed.");
      if (result.id) useWorkspaceStore.getState().setCloudProjectId(result.id);
      setNotice(`“${result.name}” is saved to your account.`);
      await refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Cloud save failed."); }
    finally { setBusy(false); }
  }

  async function openCloud(project: CloudProject) {
    setLoadingId(project.id); setNotice("");
    try {
      const response = await fetch(`/api/projects/${project.id}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Project could not be opened.");
      const rows = (result.dataset?.rows ?? []) as DataRow[];
      const charts = (result.project.charts ?? []) as ChartSpec[];
      const widgets = (result.project.widgets ?? []) as Widget[];
      const dashboards = result.project.dashboards ?? [];
      loadCloudProject({ id: project.id, name: result.project.name, fileName: result.dataset?.fileName ?? "Cloud dataset", rows, charts, widgets, dashboards, selectedDashboardId: result.project.selectedDashboardId });
      window.location.assign("/app");
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Project could not be opened."); }
    finally { setLoadingId(""); }
  }

  async function deleteCloud(project: CloudProject) {
    if (!window.confirm(`Delete “${project.name}” and its saved dataset?`)) return;
    const response = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
    const result = await response.json();
    if (response.ok) { setProjects((items) => items.filter((item) => item.id !== project.id)); setNotice(`“${project.name}” was deleted.`); }
    else setNotice(result.error || "Project could not be deleted.");
  }

  function renameLocal() {
    const name = window.prompt("Name this project", projectName);
    if (name?.trim()) useWorkspaceStore.getState().setProjectName(name.trim());
  }

  return <main className="content">
    <div className="page-title-row"><div><h1>Your projects</h1><p>Keep datasets, charts and dashboard work together. Cloud save limit: 100 MB per dataset.</p></div><div className="page-actions"><Link className="action-secondary" href="/app/data"><FileSpreadsheet size={13} /> Browse dataset</Link><button className="action-primary" onClick={saveCloud} disabled={busy || !session?.user || !rows.length}>{busy ? <LoaderCircle size={13} className="spin" /> : <Cloud size={13} />} Save current project to cloud</button></div></div>
    {notice && <div className="toast" role="status" style={{ position: "relative", right: "auto", bottom: "auto", margin: "0 0 12px" }}>{notice}{notice.toLowerCase().includes("sign in") && <Link href="/login" style={{ color: "#6051d4", fontWeight: 700 }}>Sign in</Link>}</div>}
    <div className="section-heading"><h2>Current dataset</h2><span style={{ color: "#9aa1af", fontSize: 9 }}>{rows.length ? "Saved in this browser" : "No file uploaded"}</span></div>
    {rows.length ? <section className="stat-grid" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}><article className="card stat-card"><div className="stat-top"><span>Dataset</span><span className="stat-icon violet"><FolderKanban size={15} /></span></div><div className="stat-value" style={{ fontSize: 16 }}>{projectName}</div><div className="stat-foot"><FileSpreadsheet size={11} /> {fileName} · {rows.length.toLocaleString()} rows</div><div style={{ display: "flex", gap: 8, marginTop: 14 }}><button className="action-secondary" onClick={renameLocal}>Rename</button><Link className="action-secondary" href="/app">Open <ArrowRight size={12} /></Link></div></article><article className="card stat-card"><div className="stat-top"><span>Storage</span><span className="stat-icon green"><ShieldCheck size={15} /></span></div><div className="stat-value" style={{ fontSize: 16 }}>Private to this device</div><div className="stat-foot">Your browser saves workspace changes automatically.</div></article><article className="card stat-card"><div className="stat-top"><span>Move across devices</span><span className="stat-icon blue"><Cloud size={15} /></span></div><div className="stat-value" style={{ fontSize: 16 }}>{session?.user ? "Cloud ready" : "Sign in to enable"}</div><div className="stat-foot">{session?.user ? "Save the current project to your account." : <Link href="/login" className="text-link">Connect your account <ArrowRight size={11} /></Link>}</div></article></section> : <div className="card empty-state"><span className="empty-state-icon"><FileSpreadsheet size={18} /></span><h3>No dataset yet</h3><p>Upload a file to generate a dashboard and manage its charts.</p><Link className="action-primary" href="/app">Upload file <ArrowRight size={13} /></Link></div>}
    <div className="section-heading"><h2>Cloud projects</h2><span style={{ color: "#9aa1af", fontSize: 9 }}>{projects.length} saved</span></div>
    {isPending ? <div className="card" style={{ padding: 20, color: "#969dac", fontSize: 10 }}>Checking account…</div> : !session?.user ? <div className="card empty-state"><span className="empty-state-icon"><Cloud size={18} /></span><h3>Your cloud workspace is waiting</h3><p>Sign in with email OTP or Google, then save this project to access it from another device.</p><Link className="action-primary" href="/login">Sign in or create an account <ArrowRight size={13} /></Link></div> : projects.length ? <div className="projects-grid">{projects.map((project) => <article key={project.id} className="card project-card"><div className="project-card-top"><span className="stat-icon violet"><FolderKanban size={16} /></span><button className="icon-button" aria-label={`Delete ${project.name}`} title="Delete project" onClick={() => void deleteCloud(project)}><Trash2 size={13} /></button></div><h3>{project.name}</h3><p>{project.fileName || "No dataset"}</p><div className="project-meta"><span><FileSpreadsheet size={11} />{project.rowCount ?? 0} rows</span><span><Clock3 size={11} />{project.updatedAt ? new Date(project.updatedAt).toLocaleDateString() : "Saved"}</span></div><button className="action-secondary" style={{ width: "100%", marginTop: 14 }} onClick={() => void openCloud(project)} disabled={loadingId === project.id}>{loadingId === project.id ? <LoaderCircle size={12} className="spin" /> : <ArrowDownToLine size={12} />} Open project</button></article>)}</div> : <div className="card empty-state"><span className="empty-state-icon"><FolderKanban size={18} /></span><h3>No cloud projects yet</h3><p>Upload a file and save the resulting project to your account.</p><button className="action-primary" onClick={saveCloud} disabled={busy || !rows.length}>{busy ? "Saving…" : "Save current project"}</button></div>}
  </main>;
}

