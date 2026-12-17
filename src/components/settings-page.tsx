"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Check, CircleAlert, KeyRound, LoaderCircle, LockKeyhole, Moon, Save, Sun, UserRound } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export function SettingsPage() {
  const { data: session } = authClient.useSession();
  const [name, setName] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [shareSample, setShareSample] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [aiReady, setAiReady] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);

  useEffect(() => {
    let localTheme: "light" | "dark" = "light";
    try { localTheme = localStorage.getItem("chart-studio-theme") === "dark" ? "dark" : "light"; } catch { /* Use the default theme when storage is unavailable. */ }
    setTheme(localTheme);
    document.documentElement.dataset.theme = localTheme;
    fetch("/api/ai/status").then((result) => result.json()).then((data) => setAiReady(Boolean(data.configured))).catch(() => undefined);
    fetch("/api/auth/status").then((result) => result.json()).then((data) => setGoogleReady(Boolean(data.googleConfigured))).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!session?.user) return;
    setName(session.user.name || "");
    fetch("/api/settings/profile").then((response) => response.ok ? response.json() : null).then((data) => {
      if (!data) return;
      setName(data.name || ""); setTheme(data.preferences?.theme === "dark" ? "dark" : "light"); setShareSample(Boolean(data.preferences?.shareSampleWithAI));
      document.documentElement.dataset.theme = data.preferences?.theme === "dark" ? "dark" : "light";
      try { localStorage.setItem("chart-studio-theme", data.preferences?.theme === "dark" ? "dark" : "light"); } catch { /* The current theme is already applied in memory. */ }
    }).catch(() => undefined);
  }, [session?.user?.id]);

  function changeTheme(value: "light" | "dark") {
    setTheme(value); document.documentElement.dataset.theme = value;
    try { localStorage.setItem("chart-studio-theme", value); } catch { /* Theme still applies for this session. */ }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setNotice("");
    if (!session?.user) { setNotice("Sign in to save account preferences. The selected theme is saved on this device."); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/settings/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, theme, shareSampleWithAI: shareSample }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Settings could not be saved.");
      setNotice("Your profile and preferences are saved.");
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Settings could not be saved."); }
    finally { setSaving(false); }
  }
  async function deleteAccount() {
    if (!session?.user) { setNotice("Sign in before deleting an account."); return; }
    const confirmation = window.prompt("Type DELETE to remove your account and its saved projects.");
    if (confirmation !== "DELETE") return;
    const response = await fetch("/api/account", { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setNotice(result.error || "Account deletion failed."); return; }
    await authClient.signOut().finally(() => window.location.assign("/login"));
  }

  return <main className="content">
    <div className="page-title-row"><div><h1>Settings</h1><p>Keep your workspace comfortable and your account up to date.</p></div></div>
    {notice && <div className="toast" role="status" style={{ position: "relative", right: "auto", bottom: "auto", marginBottom: 13 }}>{notice}</div>}
    <div className="settings-layout">
      <form onSubmit={(event) => void save(event)} className="settings-main">
        <section className="card settings-card"><div className="settings-section-head"><span className="stat-icon violet"><UserRound size={15} /></span><div><h2>Profile</h2><p>How you show up in Chart Studio.</p></div></div><div className="settings-fields"><label className="field-label">Display name<input className="field-control" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} disabled={!session?.user} /></label><label className="field-label">Email address<input className="field-control" value={session?.user?.email || "Sign in to manage your account"} disabled /></label><label className="field-label">Google sign-in<div className="field-control settings-status">{googleReady ? <><Check size={12} color="#288b68" /> Available for this workspace</> : <><CircleAlert size={12} color="#ba8244" /> OAuth credentials not configured</>}</div></label></div></section>
        <section className="card settings-card"><div className="settings-section-head"><span className="stat-icon blue"><Sun size={15} /></span><div><h2>Appearance</h2><p>Choose the look that feels right for you.</p></div></div><div className="theme-options"><button type="button" className={`theme-option${theme === "light" ? " selected" : ""}`} onClick={() => changeTheme("light")}><span className="theme-swatch light-swatch"><i /><i /><i /></span><strong>Light</strong><small>Calm, bright workspace</small></button><button type="button" className={`theme-option${theme === "dark" ? " selected" : ""}`} onClick={() => changeTheme("dark")}><span className="theme-swatch dark-swatch"><i /><i /><i /></span><strong><Moon size={11} /> Dark</strong><small>Easy on the eyes at night</small></button></div></section>
        <section className="card settings-card"><div className="settings-section-head"><span className="stat-icon violet"><LockKeyhole size={15} /></span><div><h2>AI privacy</h2><p>You decide what gets shared with Groq Cloud.</p></div></div><label className="toggle-row settings-privacy"><input type="checkbox" checked={shareSample} onChange={(event) => setShareSample(event.target.checked)} /><span><strong>Allow sample rows when I ask for analysis</strong><small>Without this setting, Chart Studio sends only column names, types and summary statistics. You can change this for each request, too.</small></span></label><div className="settings-status" style={{ marginTop: 13 }}>{aiReady ? <><Check size={12} color="#288b68" /> Groq Cloud is configured</> : <><CircleAlert size={12} color="#ba8244" /> Groq Cloud needs a server API key and model ID</>}</div></section>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 14 }}><span style={{ color: "#a0a6b2", fontSize: 9 }}>{session?.user ? `Signed in as ${session.user.email}` : "Sign in to sync settings across devices."}</span><button className="action-primary" disabled={saving || !session?.user}>{saving ? <LoaderCircle size={13} className="spin" /> : <Save size={13} />} Save changes</button></div>
      </form>
      <aside className="settings-aside"><section className="card settings-card"><div className="settings-section-head"><span className="stat-icon green"><KeyRound size={15} /></span><div><h2>Connected services</h2><p>External services power cloud features.</p></div></div><div className="service-row"><span className="service-mark">M</span><div><strong>MongoDB Atlas</strong><small>Cloud project storage</small></div><span className="service-dot" /></div><div className="service-row"><span className="service-mark resend">R</span><div><strong>Resend</strong><small>Email verification codes</small></div><span className="service-dot" /></div><div className="service-row"><span className="service-mark groq">G</span><div><strong>Groq Cloud</strong><small>AI analysis and ideas</small></div><span className={`service-dot${aiReady ? " ready" : ""}`} /></div><p className="field-help" style={{ marginTop: 13 }}>Service credentials are configured on the server and are never shown in this page.</p></section><section className="card settings-card"><h2 style={{ margin: 0, color: "#434b5e", fontSize: 11 }}>Account</h2><p style={{ color: "#969dac", fontSize: 9, lineHeight: 1.6 }}>Sign out on this device, or permanently remove your account and saved cloud projects.</p><button className="action-secondary" style={{ width: "100%" }} disabled={!session?.user} onClick={() => { void authClient.signOut().finally(() => window.location.assign("/login")); }}>Sign out</button><button className="danger-button" disabled={!session?.user} onClick={() => void deleteAccount()}>Delete account and cloud data</button><Link href="/privacy" className="text-link" style={{ display: "flex", marginTop: 12 }}>Read privacy policy</Link></section></aside>
    </div>
  </main>;
}

