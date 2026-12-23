import { headers } from "next/headers";
import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { preferredAggregation } from "@/lib/kpi";
import { normalizeAggregation, normalizeChartType } from "@/lib/groq-response";
import type { Aggregation } from "@/lib/types";
import { groqModelAccessMessage, isModelAvailabilityError, selectAvailableFallback } from "@/lib/groq-models";
import { normalizeGroqBaseUrl } from "@/lib/groq-config";
import { MAX_DATASET_ROWS } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const aggregationSchema = z.enum(["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"]);
const requestSchema = z.object({
  question: z.string().trim().min(1).max(1200),
  mode: z.enum(["charts", "insights"]).default("charts"),
  summary: z.object({
    rowCount: z.number().int().min(0).max(MAX_DATASET_ROWS),
    columns: z.array(z.object({ name: z.string().max(100), type: z.enum(["number", "date", "category"]), nulls: z.number().int().nonnegative(), unique: z.number().int().nonnegative(), min: z.number().optional(), max: z.number().optional(), average: z.number().optional() })).max(100),
    sample: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(8).optional(),
  }),
  context: z.object({
    groups: z.array(z.object({
      dimension: z.string().max(100),
      metric: z.string().max(100),
      aggregation: aggregationSchema,
      series: z.array(z.object({ label: z.string().max(160), value: z.number() })).max(100),
    })).max(48),
    dashboards: z.array(z.object({
      name: z.string().max(100),
      kpis: z.array(z.object({ title: z.string().max(160), value: z.string().max(80) })).max(24),
      charts: z.array(z.string().max(240)).max(24),
    })).max(6),
  }).optional(),
  existing: z.object({
    kpis: z.array(z.object({ title: z.string().max(160), field: z.string().max(100), aggregation: aggregationSchema, format: z.string().max(20) })).max(60),
    charts: z.array(z.object({ title: z.string().max(160), dimension: z.string().max(100), metric: z.string().max(100), aggregation: aggregationSchema, chartType: z.string().max(40) })).max(60),
  }).optional(),
  shareSample: z.boolean().default(false),
});
function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asText(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const requestTimes = new Map<string, number[]>();
const MODEL = process.env.GROQ_MODEL?.trim();
const MAX_DATA_MESSAGE_CHARS = 12_500;

function allowRequest(userId: string): boolean {
  const now = Date.now();
  const recent = (requestTimes.get(userId) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 12) return false;
  recent.push(now);
  requestTimes.set(userId, recent);
  return true;
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Sign in to use the Groq AI analyst." }, { status: 401 });
  if (!process.env.GROQ_API_KEY || !MODEL) return NextResponse.json({ error: "Groq Cloud is not configured yet. Add GROQ_API_KEY and GROQ_MODEL on the server." }, { status: 503 });
  if (!allowRequest(session.user.id)) return NextResponse.json({ error: "You have reached the AI request limit. Try again in a minute." }, { status: 429 });

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 2_500_000) return NextResponse.json({ error: "This request is too large. Import a smaller dataset." }, { status: 413 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The analysis request is invalid." }, { status: 400 });

  const { question, mode, summary, shareSample, context, existing } = parsed.data;
  const compactSummary = {
    rowCount: summary.rowCount,
    columns: summary.columns.map(({ name, type, nulls, unique, min, max, average }) => ({ name, type, nulls, unique, min, max, average })),
    ...(shareSample && summary.sample?.length ? { sample: summary.sample } : {}),
  };
  try {
    const baseURL = normalizeGroqBaseUrl(process.env.GROQ_BASE_URL) ?? "https://api.groq.com";
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY, baseURL });
    const sharedRules = "The dashboard already contains the items in existing.charts and existing.kpis. Never suggest a chart or KPI that is already there: skip any item with the same metric, dimension, aggregation and chart type, or the same name. Suggest NEW charts and KPIs only. If the user asks for something that already exists, say so and offer a different one. When the user asks for KPIs or new metrics, return kpis: up to 6 objects with title, field (an exact column name, or __row_count__ for record count, or __completeness__ for data completeness), aggregation and format (number, currency or percent). Do not repeat a KPI whose title or field and aggregation match existing.kpis. Make each KPI differ in field or aggregation so no two KPIs show the same value. COUNT on a column with no blanks returns the row count; do not use COUNT to mean a condition, and do not make two KPIs that count the same rows. Use sensible KPI titles and never sum identifiers.";
    const chartPrompt = `You are Chart Studio's data analyst. Use only the supplied dataset summary. Do not invent calculated values: when a result requires a calculation, explain the method and let the application calculate it. Recommend sensible aggregations; never sum identifiers. ${sharedRules} Return one JSON object with keys answer, recommendations (objects with name, description, column, optional dimension, aggregation, chartType) and kpis (when the user asks for KPIs or when useful). If the user asks to create or outline a dashboard, also return dashboard with title and charts (title, dimension, metric, aggregation, chartType). Use only exact column names from the dataset. aggregation must be uppercase and exactly one of: SUM, AVERAGE, COUNT, COUNT DISTINCT, MIN, MAX, MEDIAN. chartType must be exactly one of: bar, line, pie, donut, area, scatter, horizontalBar, stackedBar, radar, treemap, bubble, histogram, boxplot, funnel, heatmap, stackedArea, stepLine. Return at most 6 recommendations. Keep answers concise. Do not return code, SQL, or database commands.`;
    const insightPrompt = `You are Chart Studio's business insights analyst. Use only the supplied dataset summary, grouped aggregates, and dashboard summary. Explain why metrics move (for example, why revenue dropped this year compared to last year). Quote only numbers that appear in the supplied data; never invent values. Keep the exact dimension name in each finding and take every number from the group for that same dimension and metric. Never swap one date column for another: a column such as last_update or updated tells when the record was updated, not when the sale or event happened. For sales or activity over time, use the event date dimension (for example release_date Year), not an update date. If the question refers to a chart, use that chart's dimension. If the data cannot prove a cause, say that clearly and suggest what to check next. Give practical recommendations and solutions for better business decisions. ${sharedRules} Return one JSON object with keys answer (a short executive summary) and insights (up to 5 objects with title, finding, suggestion). You may also return recommendations (chart objects with name, description, column, optional dimension, aggregation, chartType) when a supporting chart helps, and kpis when the user asks for KPIs or new metrics. Use only exact column names from the dataset. aggregation must be uppercase and exactly one of: SUM, AVERAGE, COUNT, COUNT DISTINCT, MIN, MAX, MEDIAN. chartType must be exactly one of: bar, line, pie, donut, area, scatter, horizontalBar, stackedBar, radar, treemap, bubble, histogram, boxplot, funnel, heatmap, stackedArea, stepLine. Keep answers concise. Do not return code, SQL, or database commands.`;
    const buildDataMessage = (contextToSend: typeof context) => `Dataset summary (sample rows included only when the user opted in):\n${JSON.stringify(compactSummary)}${existing ? `\n\nAlready on the dashboard (do not suggest these again):\n${JSON.stringify(existing)}` : ""}${contextToSend ? `\n\nGrouped aggregates and dashboard summary (calculated by the app from the dataset):\n${JSON.stringify(contextToSend)}` : ""}`;
    let fittedContext = context;
    let dataMessage = buildDataMessage(fittedContext);
    while (dataMessage.length > MAX_DATA_MESSAGE_CHARS && fittedContext?.groups.length) {
      fittedContext = { ...fittedContext, groups: fittedContext.groups.slice(0, Math.floor(fittedContext.groups.length * 0.75)) };
      dataMessage = buildDataMessage(fittedContext);
    }
    const messages = [
      { role: "system" as const, content: mode === "insights" ? insightPrompt : chartPrompt },
      { role: "user" as const, content: `${dataMessage}\n\nQuestion: ${question}` },
    ];
    const createCompletion = (model: string) => {
      const gptOssModel = /^openai\/gpt-oss-(20b|120b)$/i.test(model);
      return groq.chat.completions.create({
        model,
        temperature: 0.25,
        max_completion_tokens: 3000,
        ...(gptOssModel ? { reasoning_format: "hidden" as const, reasoning_effort: "low" as const } : {}),
        response_format: { type: "json_object" },
        messages,
      });
    };
    let activeModel = MODEL;
    let completion: Awaited<ReturnType<typeof createCompletion>>;
    try {
      completion = await createCompletion(activeModel);
    } catch (cause) {
      if (!isModelAvailabilityError(cause)) throw cause;
      let availableModels: string[];
      try {
        const catalog = await groq.models.list();
        availableModels = catalog.data.map((item) => item.id);
      } catch {
        throw cause;
      }
      const fallback = selectAvailableFallback(MODEL, availableModels);
      if (!fallback) throw cause;
      activeModel = fallback;
      completion = await createCompletion(activeModel);
    }
    const content = completion.choices[0]?.message?.content;
    if (!content) return NextResponse.json({ error: "The AI service returned an empty response. Please try again." }, { status: 502 });
    let decoded: unknown;
    try {
      decoded = JSON.parse(content);
    } catch {
      return NextResponse.json({ error: "Groq returned an invalid JSON response. Please try again." }, { status: 502 });
    }
    const root = asRecord(decoded);
    const answer = asText(root?.answer, 3000);
    if (!root || !answer) return NextResponse.json({ error: "The AI response could not be validated. Please try a shorter question." }, { status: 502 });
    const columnByName = new Map(summary.columns.map((column) => [column.name, column]));
    const validColumns = new Set(columnByName.keys());
    const safeAggregation = (name: string, rawAggregation: unknown): Aggregation => {
      const column = columnByName.get(name);
      const aggregation = normalizeAggregation(rawAggregation);
      if (!column) return aggregation ?? "COUNT";
      if (column.type !== "number") return aggregation === "COUNT" || aggregation === "COUNT DISTINCT" ? aggregation : "COUNT";
      if (aggregation === "COUNT" || aggregation === "COUNT DISTINCT" || aggregation === "AVERAGE" || aggregation === "MEDIAN" || aggregation === "MIN" || aggregation === "MAX") return aggregation;
      return preferredAggregation(name);
    };
    const existingCharts = existing?.charts ?? [];
    const existingChartKeys = new Set(existingCharts.map((item) => `${item.chartType}|${item.aggregation}|${item.metric}|${item.dimension}`.toLowerCase()));
    const existingChartTitles = new Set(existingCharts.map((item) => item.title.trim().toLowerCase()));
    const seenCharts = new Set<string>();
    const recommendations = asArray(root.recommendations).flatMap((entry) => {
      const item = asRecord(entry);
      if (!item) return [];
      const name = asText(item.name, 100);
      const column = asText(item.column, 100);
      if (!name || !column || !validColumns.has(column)) return [];
      const dimension = asText(item.dimension, 100);
      if (dimension && !validColumns.has(dimension)) return [];
      const aggregation = safeAggregation(column, item.aggregation);
      const chartType = normalizeChartType(item.chartType);
      const key = `${chartType}|${aggregation}|${column}|${dimension ?? ""}`.toLowerCase();
      if (existingChartKeys.has(key) || existingChartTitles.has(name.toLowerCase()) || seenCharts.has(key)) return [];
      seenCharts.add(key);
      return [{
        name,
        description: asText(item.description, 400) ?? "",
        column,
        ...(dimension ? { dimension } : {}),
        aggregation,
        chartType,
      }];
    }).slice(0, 6);
    const existingKpis = existing?.kpis ?? [];
    const existingKpiKeys = new Set(existingKpis.map((item) => `${item.field}|${item.aggregation}`.toLowerCase()));
    const existingKpiTitles = new Set(existingKpis.map((item) => item.title.trim().toLowerCase()));
    const seenKpis = new Set<string>();
    const kpis = asArray(root.kpis).flatMap((entry) => {
      const item = asRecord(entry);
      if (!item) return [];
      const field = asText(item.field, 100);
      if (!field) return [];
      const isDerived = field === "__row_count__" || field === "__completeness__";
      if (!isDerived && !validColumns.has(field)) return [];
      const title = asText(item.title, 100) ?? (field === "__row_count__" ? "Record count" : field === "__completeness__" ? "Data completeness" : field);
      let aggregation = field === "__row_count__" ? "COUNT" : field === "__completeness__" ? "AVERAGE" : safeAggregation(field, item.aggregation);
      const kpiColumn = columnByName.get(field);
      if (kpiColumn && kpiColumn.type !== "number" && aggregation === "COUNT" && (kpiColumn.nulls === 0 || kpiColumn.unique === summary.rowCount)) aggregation = "COUNT DISTINCT";
      const rawFormat = asText(item.format, 20)?.toLowerCase();
      const format = field === "__completeness__" ? "percent" : rawFormat === "currency" || rawFormat === "percent" ? rawFormat : "number";
      const key = `${field}|${aggregation}`.toLowerCase();
      if (existingKpiKeys.has(key) || existingKpiTitles.has(title.toLowerCase()) || seenKpis.has(key)) return [];
      seenKpis.add(key);
      return [{ title, field, aggregation, format }];
    }).slice(0, 6);
    const insights = asArray(root.insights).flatMap((entry) => {
      const item = asRecord(entry);
      if (!item) return [];
      const title = asText(item.title, 140);
      const finding = asText(item.finding, 700);
      const suggestion = asText(item.suggestion, 700);
      if (!title || (!finding && !suggestion)) return [];
      return [{ title, ...(finding ? { finding } : {}), ...(suggestion ? { suggestion } : {}) }];
    }).slice(0, 5);
    const rawDashboard = asRecord(root.dashboard);
    const dashboard = rawDashboard ? {
      title: asText(rawDashboard.title, 100) ?? "AI dashboard",
      charts: asArray(rawDashboard.charts).flatMap((entry) => {
        const item = asRecord(entry);
        if (!item) return [];
        const dimension = asText(item.dimension, 100);
        const metric = asText(item.metric, 100);
        if (!dimension || !metric || !validColumns.has(dimension) || !validColumns.has(metric)) return [];
        return [{
          title: asText(item.title, 100) ?? `${metric} by ${dimension}`,
          dimension,
          metric,
          aggregation: safeAggregation(metric, item.aggregation),
          chartType: normalizeChartType(item.chartType),
        }];
      }).slice(0, 12),
    } : undefined;
    return NextResponse.json({ answer, recommendations, ...(kpis.length ? { kpis } : {}), ...(insights.length ? { insights } : {}), ...(dashboard?.charts.length ? { dashboard } : {}), modelUsed: activeModel, ...(activeModel !== MODEL ? { modelFallbackFrom: MODEL } : {}) });
  } catch (cause) {
    const error = cause as { status?: number; code?: string; message?: string };
    const status = Number(error.status) || 0;
    console.error("[ai/analyze] Groq request failed", { status, code: error.code, message: error.message?.slice(0, 300) });
    const message = isModelAvailabilityError(cause)
      ? groqModelAccessMessage(MODEL, cause)
      : status === 401
      ? "Groq rejected the API key. Check GROQ_API_KEY on the server and restart the app."
      : status === 403
        ? "Groq denied this request. Check your API key, project access, and model permissions."
        : status === 429 || status === 413 || (error.code === "rate_limit_exceeded" && /tokens per minute|request too large/i.test(error.message ?? ""))
            ? "Groq's request or token limit was reached. Please wait a minute and try again."
            : status === 400
              ? `Groq rejected the request${error.message ? `: ${error.message.slice(0, 240)}` : ". Check the configured model and request options."}`
              : "The AI service could not complete this request. Check the server logs for the Groq error and try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

