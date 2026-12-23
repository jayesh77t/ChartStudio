"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { WorkspacePanels } from "@/components/workspace-panels";
import {
  Activity, BarChart3, ChevronDown, CircleHelp, FileChartColumn, FileSpreadsheet,
  FolderKanban, LayoutDashboard, LogOut, Moon, Plus, Search, Settings2, Sparkles,
  Sun, Table2, Bell, ChartNoAxesCombined,
} from "lucide-react";
import { hydrateWorkspace } from "@/lib/workspace-store";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { authClient } from "@/lib/auth-client";
import { WORKSPACE_STORAGE_ERROR_EVENT } from "@/lib/workspace-storage";

const nav = [
  { label: "Upload & build", href: "/app", icon: LayoutDashboard },
  { label: "My projects", href: "/app/projects", icon: FolderKanban },
  { label: "Data editor", href: "/app/data", icon: Table2 },
  { label: "Chart builder", href: "/app/charts", icon: BarChart3 },
  { label: "Dashboards", href: "/app/dashboards", icon: FileChartColumn },
  { label: "AI analyst", href: "/app/ai", icon: Sparkles },
];

const titleByPath: Record<string, string> = {
  "/app": "Upload & build", "/app/projects": "My projects", "/app/data": "Data editor", "/app/import": "Import data",
  "/app/charts": "Chart builder", "/app/dashboards": "Dashboards",
  "/app/ai": "AI data analyst", "/app/settings": "Settings",
};

export function WorkspaceFrame({ children }: { children?: React.ReactNode }) {
  void children;
  const pathname = usePathname();
  const [viewPath, setViewPath] = useState(pathname);
  const { data: session } = authClient.useSession();
  const [dark, setDark] = useState(false);
  const [search, setSearch] = useState("");
  const [storageError, setStorageError] = useState(false);
  const hasRows = useWorkspaceStore((state) => state.rows.length > 0);
  const cloudProjectId = useWorkspaceStore((state) => state.cloudProjectId);
  const currentPathname = viewPath.split("?")[0];
  const title = titleByPath[currentPathname] ?? "Workspace";
  const displayName = session?.user?.name || session?.user?.email?.split("@")[0] || "Workspace";
  const initial = displayName.slice(0, 1).toUpperCase();

  useEffect(() => { setViewPath(pathname); }, [pathname]);
  const navigate = useCallback((href: string) => {
    window.history.pushState(null, "", href);
    setViewPath(href);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    void hydrateWorkspace();
    try { setDark(localStorage.getItem("chart-studio-theme") === "dark"); } catch { setDark(false); }
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem("chart-studio-theme", dark ? "dark" : "light"); } catch { /* Theme still applies for this session. */ }
  }, [dark]);
  useEffect(() => {
    const handleStorageError = () => setStorageError(true);
    window.addEventListener(WORKSPACE_STORAGE_ERROR_EVENT, handleStorageError);
    return () => window.removeEventListener(WORKSPACE_STORAGE_ERROR_EVENT, handleStorageError);
  }, []);

  function runSearch() {
    const query = search.trim();
    if (!query) return;
    const { charts, rows } = useWorkspaceStore.getState();
    const normalized = query.toLowerCase();
    const keywordRoutes: [string[], string][] = [
      [["ai", "analyst", "question", "insight"], "/app/ai"],
      [["dashboard", "presentation", "kpi"], "/app/dashboards"],
      [["project", "cloud"], "/app/projects"],
      [["chart", "visualization", "graph"], "/app/charts"],
      [["dataset", "data", "spreadsheet", "csv"], "/app/data"],
    ];
    const chart = charts.find((item) => item.title.toLowerCase().includes(normalized));
    const column = Object.keys(rows[0] ?? {}).find((key) => key.toLowerCase().includes(normalized));
    if (chart) navigate(`/app/charts?id=${encodeURIComponent(chart.id)}`);
    else if (column) navigate(`/app/data?q=${encodeURIComponent(column)}`);
    else {
      const route = keywordRoutes.find(([words]) => words.some((word) => normalized.includes(word)))?.[1];
      navigate(route ?? `/app/data?q=${encodeURIComponent(query)}`);
    }
  }

  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="sidebar-brand"><Link className="brand-lockup" href="/app"><span className="brand-mark"><ChartNoAxesCombined size={17} /></span><span>chart<span className="brand-accent">studio</span></span></Link></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Workspace navigation">
          {nav.map(({ label, href, icon: Icon }) => {
            const active = href === "/app" ? currentPathname === href : currentPathname === href || currentPathname.startsWith(`${href}/`);
            return <a key={href} className={`side-link${active ? " active" : ""}`} href={href} title={label} aria-current={active ? "page" : undefined} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return; event.preventDefault(); navigate(href); }}><Icon size={16} strokeWidth={1.8} /><span>{label}</span>{label === "AI analyst" && <span className="side-count">NEW</span>}</a>;
          })}
        </nav>
        <hr className="side-separator" />
        <div className="workspace-label">PREFERENCES</div>
        <nav className="side-nav" aria-label="Preferences">
          <a className={`side-link${currentPathname === "/app/settings" ? " active" : ""}`} href="/app/settings" onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return; event.preventDefault(); navigate("/app/settings"); }}><Settings2 size={16} strokeWidth={1.8} /><span>Settings</span></a>
          <Link className="side-link" href="/terms"><CircleHelp size={16} strokeWidth={1.8} /><span>Help & support</span></Link>
        </nav>
        <div className="side-footer">
          <div className="ai-promo"><span><Sparkles size={14} /> A thought partner for data</span><p>Get a fresh perspective on your metrics with Groq AI.</p><Link href="/app/ai">Try the AI analyst ↗</Link></div>
          <div className="profile-row"><span className="profile-avatar">{initial}</span><div className="profile-info"><strong>{displayName}</strong><small>{session?.user?.email ?? "Saved on this device"}</small></div>{session?.user ? <button className="icon-button" title="Sign out" aria-label="Sign out" onClick={() => { void authClient.signOut().finally(() => window.location.assign("/login")); }}><LogOut size={15} /></button> : <Link className="icon-button" href="/login" title="Sign in" aria-label="Sign in"><Plus size={15} /></Link>}</div>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span>/</span><strong>{title}</strong></div>
          <div className="topbar-actions">
            <label className="searchbox"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") runSearch(); }} placeholder="Search your workspace" aria-label="Search your workspace" /><kbd className="kbd">↵</kbd></label>
            <span className="demo-badge"><Activity size={12} /> {cloudProjectId ? "Cloud saved" : session?.user ? "Signed in" : hasRows ? "Saved locally" : "No dataset"}</span>
            <button className="icon-button" title={dark ? "Switch to light theme" : "Switch to dark theme"} aria-label="Toggle theme" onClick={() => setDark((value) => !value)}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
            <button className="icon-button" title="Notifications" aria-label="Notifications"><Bell size={15} /></button>
            <Link href={session?.user ? "/app/settings" : "/login"} className="topbar-avatar" title={session?.user?.name ?? "Sign in"}>{initial}</Link>
          </div>
        </header>
        {storageError && <div role="alert" className="card" style={{ margin: "12px 22px 0", padding: "10px 13px", color: "#9c4d3f", borderColor: "#f0d8d2", background: "#fff8f6", fontSize: 10 }}>Browser storage could not save your latest changes. Keep this tab open and export your data from the Data editor before leaving.</div>}
        <WorkspacePanels path={viewPath} />
      </div>
    </div>
  );
}

