"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUp, CheckCircle2, CircleAlert, Lightbulb, LockKeyhole, Sparkles, WandSparkles } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { calculateKpiValue, summarizeDataset } from "@/lib/kpi";
import { buildExistingSummary, buildInsightContext } from "@/lib/ai-context";
import { buildTryAskingPrompts } from "@/lib/ai-prompts";
import { newId } from "@/lib/workspace-store";
import type { AiDashboardSuggestion as DashboardSuggestion, AiInsight as Insight, AiKpiSuggestion as KpiSuggestion, AiMessage as Message, AiMode as AgentMode, AiRecommendation as Recommendation } from "@/lib/types";

const initialMessages: Message[] = [{ role: "assistant", text: "Your dataset is ready. Ask about its columns, metrics, charts, or dashboard ideas. Chart Studio calculates displayed KPIs from your data." }];

export function AiAnalyst() {
  const router = useRouter();
  const rows = useWorkspaceStore((state) => state.rows);
  const charts = useWorkspaceStore((state) => state.charts);
  const dashboards = useWorkspaceStore((state) => state.dashboards);
  const addChart = useWorkspaceStore((state) => state.addChart);
  const saveChart = useWorkspaceStore((state) => state.saveChart);
  const addWidget = useWorkspaceStore((state) => state.addWidget);
  const createDashboard = useWorkspaceStore((state) => state.createDashboard);
  const aiMessages = useWorkspaceStore((state) => state.aiMessages);
  const aiMode = useWorkspaceStore((state) => state.aiMode);
  const setAiMessages = useWorkspaceStore((state) => state.setAiMessages);
  const setAiMode = useWorkspaceStore((state) => state.setAiMode);
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const mode: AgentMode = aiMode;
  const setMode = setAiMode;
  const [question, setQuestion] = useState("");
  const [sharing, setSharing] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const messages = aiMessages.length ? aiMessages : initialMessages;
  const bottomRef = useRef<HTMLDivElement>(null);
  const summary = useMemo(() => summarizeDataset(rows, 0), [rows]);
  const prompts = useMemo(() => buildTryAskingPrompts(rows, mode, dashboards.length > 0), [rows, mode, dashboards.length]);

  useEffect(() => { fetch("/api/ai/status").then((response) => response.json()).then((status) => setConfigured(Boolean(status.configured))).catch(() => setConfigured(false)); }, []);
  useEffect(() => { if (session?.user) fetch("/api/settings/profile").then((response) => response.ok ? response.json() : null).then((profile) => { if (profile) setSharing(Boolean(profile.preferences?.shareSampleWithAI)); }).catch(() => undefined); }, [session?.user?.id]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [aiMessages, sending]);

  async function send(event?: FormEvent, text = question) {
    event?.preventDefault();
    const prompt = text.trim();
    if (!prompt || sending) return;
    setQuestion(""); setError(""); const nextMessages: Message[] = [...messages, { role: "user", text: prompt }]; setAiMessages(nextMessages); setSending(true);
    try {
      const requestSummary = sharing ? { ...summary, sample: rows.slice(0, 8) } : summary;
      const context = mode === "insights" ? buildInsightContext(rows, charts, dashboards) : undefined;
      const existing = buildExistingSummary(charts, dashboards);
      const response = await fetch("/api/ai/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: prompt, mode, summary: requestSummary, ...(context ? { context } : {}), ...(existing.charts.length || existing.kpis.length ? { existing } : {}), shareSample: sharing }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The AI service could not answer right now.");
      const modelNotice = result.modelFallbackFrom && result.modelUsed ? `\n\nUsing ${result.modelUsed}, which is available to this Groq key, instead of ${result.modelFallbackFrom}. Set GROQ_MODEL=${result.modelUsed} in .env.local and restart to use it directly.` : "";
      const existingValues = new Set<number>();
      for (const item of dashboards) for (const widget of item.widgets) {
        if (widget.kind !== "kpi") continue;
        const value = calculateKpiValue(rows, widget.field, widget.aggregation);
        if (Number.isFinite(value)) existingValues.add(Math.round(value * 100) / 100);
      }
      const kpis = (result.kpis ?? []).filter((item: KpiSuggestion) => {
        const value = calculateKpiValue(rows, item.field, item.aggregation);
        if (!Number.isFinite(value)) return false;
        const rounded = Math.round(value * 100) / 100;
        if (existingValues.has(rounded)) return false;
        existingValues.add(rounded);
        return true;
      });
      setAiMessages([...nextMessages, { role: "assistant", text: `${result.answer}${modelNotice}`, recommendations: result.recommendations ?? [], kpis, insights: result.insights ?? [], dashboard: result.dashboard }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The AI service could not answer right now.");
    } finally { setSending(false); }
  }

  function addRecommendation(item: Recommendation) {
    const chart = addChart(item.chartType);
    saveChart({ ...chart, title: item.name, kind: item.chartType, ...(item.dimension ? { xKey: item.dimension } : {}), yKey: item.column, aggregation: item.aggregation });
    router.push(`/app/charts?id=${encodeURIComponent(chart.id)}`);
  }

  function useKpi(item: KpiSuggestion) {
    addWidget({ id: newId(), kind: "kpi", title: item.title, field: item.field, aggregation: item.aggregation, format: item.format });
    router.push("/app/dashboards");
  }

  function buildDashboard(suggestion: DashboardSuggestion) {
    createDashboard(suggestion.title);
    for (const item of suggestion.charts) {
      const chart = addChart(item.chartType);
      saveChart({ ...chart, title: item.title, kind: item.chartType, xKey: item.dimension, yKey: item.metric, aggregation: item.aggregation });
      addWidget({ id: `ai-${chart.id}`, kind: "chart", chartId: chart.id });
    }
    router.push("/app/dashboards");
  }

  if (!rows.length) return <main className="content"><div className="empty-state card"><span className="empty-state-icon"><Sparkles size={18} /></span><h1>Upload data before asking AI</h1><p>The analyst uses the columns and values in your uploaded dataset.</p><Link className="action-primary" href="/app">Upload file <ArrowRight size={13} /></Link></div></main>;

  return (
    <main className="content">
      <div className="page-title-row"><div><h1>Your data analyst</h1><p>A thoughtful second perspective on the numbers you already have.</p></div><div className="page-actions"><span className="demo-badge" style={{ color: configured ? "#258760" : "#a56d2d", background: configured ? "#f3fbf7" : "#fff9ef", borderColor: configured ? "#dff1e7" : "#f0e6d8" }}>{configured ? <CheckCircle2 size={12} /> : <CircleAlert size={12} />}{configured ? "Groq configured" : "Groq not configured"}</span></div></div>
      {!configured && <div className="card" style={{ marginBottom: 13, padding: "12px 14px", color: "#8a6a42", background: "#fffcf6", fontSize: 10, lineHeight: 1.55 }}>To enable cloud analysis, add <code>GROQ_API_KEY</code> and <code>GROQ_MODEL</code> to your server environment, then restart the app.</div>}
      <div className="ai-layout">
        <section className="card chat-panel">
          <div className="chat-head"><span className="chat-bot-icon"><WandSparkles size={16} /></span><div style={{ flex: 1 }}><strong>Chart Studio AI</strong><small>{configured ? (mode === "insights" ? "Insights mode · explains changes and suggests actions" : "Chart suggestions mode · add any chart in one click") : "Ready when Groq Cloud is configured"}</small></div><span className="online-dot" title="Data loaded" /></div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 12 }} role="group" aria-label="Agent mode">
            <button type="button" aria-pressed={mode === "charts"} title="Suggest charts that you can add with one click" className={mode === "charts" ? "action-primary" : "action-secondary"} style={{ minHeight: 29, padding: "6px 10px", fontSize: 9 }} onClick={() => setMode("charts")}>Chart suggestions</button>
            <button type="button" aria-pressed={mode === "insights"} title="Explain changes in the data and recommend business actions" className={mode === "insights" ? "action-primary" : "action-secondary"} style={{ minHeight: 29, padding: "6px 10px", fontSize: 9 }} onClick={() => setMode("insights")}>Insights &amp; actions</button>
          </div>
          <div className="chat-messages" aria-live="polite">
            {messages.map((message, index) => <div key={`${message.role}-${index}`} className={`chat-message${message.role === "user" ? " user" : ""}`}><div>{message.text}</div>{message.insights?.length ? <div style={{ display: "grid", gap: 7, marginTop: 10 }}>{message.insights.map((item, itemIndex) => <div key={`${item.title}-${itemIndex}`} style={{ padding: 10, border: "1px solid #e9eaf0", borderRadius: 8, background: "#fff" }}><div style={{ display: "flex", alignItems: "center", gap: 6, color: "#465065", fontSize: 9, fontWeight: 700 }}><Lightbulb size={11} color="#6c5ce7" />{item.title}</div>{item.finding && <p style={{ margin: "6px 0", color: "#687185", fontSize: 9 }}>{item.finding}</p>}{item.suggestion && <p style={{ margin: "6px 0 0", color: "#4a6b55", fontSize: 9 }}><strong>Action:</strong> {item.suggestion}</p>}</div>)}</div> : null}{message.recommendations?.length ? <div style={{ display: "grid", gap: 7, marginTop: 10 }}>{message.recommendations.map((item, itemIndex) => <div key={`${item.name}-${itemIndex}`} style={{ padding: 10, border: "1px solid #e9eaf0", borderRadius: 8, background: "#fff" }}><div style={{ display: "flex", alignItems: "center", gap: 6, color: "#465065", fontSize: 9, fontWeight: 700 }}><Sparkles size={11} color="#6c5ce7" />{item.name}</div><p style={{ margin: "6px 0", color: "#8a92a2", fontSize: 9 }}>{item.description}</p><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}><span style={{ color: "#a1a7b4", fontSize: 8 }}>{item.aggregation} · {item.column} · {item.chartType}</span><button className="text-link" onClick={() => addRecommendation(item)}>Use this chart <ArrowRight size={10} /></button></div></div>)}</div> : null}{message.kpis?.length ? <div style={{ display: "grid", gap: 7, marginTop: 10 }}>{message.kpis.map((item, itemIndex) => <div key={`${item.title}-${itemIndex}`} style={{ padding: 10, border: "1px solid #e9eaf0", borderRadius: 8, background: "#fff" }}><div style={{ display: "flex", alignItems: "center", gap: 6, color: "#465065", fontSize: 9, fontWeight: 700 }}><Sparkles size={11} color="#6c5ce7" />{item.title}</div><p style={{ margin: "6px 0", color: "#8a92a2", fontSize: 9 }}>KPI card · new for this dashboard</p><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}><span style={{ color: "#a1a7b4", fontSize: 8 }}>{item.aggregation} · {item.field} · {item.format}</span><button className="text-link" onClick={() => useKpi(item)}>Use this KPI <ArrowRight size={10} /></button></div></div>)}</div> : null}{message.dashboard && <div style={{ marginTop: 10, padding: 11, border: "1px solid #e9e5ff", borderRadius: 8, background: "#fbfaff" }}><strong style={{ color: "#4b5265", fontSize: 9 }}>Dashboard idea · {message.dashboard.title}</strong><p style={{ margin: "5px 0 9px", color: "#8a92a2", fontSize: 9 }}>{message.dashboard.charts.map((item) => item.title).join(" · ")}</p><button className="action-primary" style={{ minHeight: 30 }} onClick={() => buildDashboard(message.dashboard!)}>Build editable dashboard <ArrowRight size={11} /></button></div>}</div>)}
            {sending && <div className="chat-message">Thinking through the dataset…</div>}
            <div ref={bottomRef} />
          </div>
          {error && <div role="alert" style={{ padding: "8px 4px", color: "#b95259", fontSize: 9 }}>{error}{error.toLowerCase().includes("sign in") && <> <Link href="/login" style={{ color: "#6254d2", fontWeight: 700 }}>Sign in</Link></>}</div>}
          <form className="chat-compose" onSubmit={(event) => void send(event)}><textarea value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={mode === "insights" ? "Ask why a metric moved or what action to take…" : "Ask about your metrics, trends, or the next chart to build…"} aria-label="Ask the AI analyst" /><button className="action-primary" aria-label="Send question" disabled={sending || !question.trim()} style={{ width: 37, height: 37, padding: 0, flex: "none", borderRadius: 8 }}><ArrowUp size={15} /></button></form>
        </section>
        <aside className="chat-side">
          <section className="card" style={{ padding: 15 }}><div className="panel-heading"><div><h2>Try asking</h2><p>Start with a question that matters</p></div></div><div className="suggestion-list">{prompts.map((prompt) => <button className="suggestion" key={prompt} onClick={() => { setQuestion(prompt); void send(undefined, prompt); }}>{prompt}<ArrowRight size={11} style={{ marginLeft: "auto" }} /></button>)}</div></section>
          <section className="card" style={{ padding: 15 }}><div className="panel-heading"><div><h2>Your dataset</h2><p>Summary shared with the analyst</p></div></div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 13 }}><div className="card" style={{ padding: 10, boxShadow: "none" }}><span style={{ display: "block", color: "#989fad", fontSize: 8 }}>ROWS</span><strong style={{ display: "block", marginTop: 5, color: "#41495d", fontSize: 14 }}>{summary.rowCount.toLocaleString()}</strong></div><div className="card" style={{ padding: 10, boxShadow: "none" }}><span style={{ display: "block", color: "#989fad", fontSize: 8 }}>COLUMNS</span><strong style={{ display: "block", marginTop: 5, color: "#41495d", fontSize: 14 }}>{summary.columns.length}</strong></div></div><div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 12 }}>{summary.columns.map((column) => <span key={column.name} className="demo-badge" style={{ color: "#777f90", borderColor: "#eceef3", background: "#fafbfc", fontWeight: 500 }}>{column.name}<small style={{ color: "#a4aab6" }}>{column.type}</small></span>)}</div></section>
          <section className="privacy-callout"><strong><LockKeyhole size={13} /> Your data, your call</strong><span>We send column names and basic statistics for analysis. Sample rows are excluded unless you opt in below. The API key stays on the server.</span><label className="toggle-row" style={{ alignItems: "flex-start", marginTop: 11, color: "#6d7484" }}><input type="checkbox" checked={sharing} onChange={(event) => setSharing(event.target.checked)} /><span>I consent to share up to 8 sample rows with Groq Cloud for this analysis.</span></label><small style={{ display: "block", marginTop: 8, color: "#a1a7b3", fontSize: 8 }}>{sessionPending ? "Checking sign-in…" : session?.user ? `Signed in as ${session.user.email}` : "Sign in to use Groq Cloud analysis."}</small></section>
        </aside>
      </div>
    </main>
  );
}

