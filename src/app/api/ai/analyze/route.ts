import { headers } from "next/headers";
import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { preferredAggregation } from "@/lib/kpi";
import { groqModelAccessMessage, isModelAvailabilityError, selectAvailableFallback } from "@/lib/groq-models";
import { normalizeGroqBaseUrl } from "@/lib/groq-config";
import { MAX_DATASET_ROWS } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  question: z.string().trim().min(1).max(1200),
  summary: z.object({
    rowCount: z.number().int().min(0).max(MAX_DATASET_ROWS),
    columns: z.array(z.object({ name: z.string().max(100), type: z.enum(["number", "date", "category"]), nulls: z.number().int().nonnegative(), unique: z.number().int().nonnegative(), min: z.number().optional(), max: z.number().optional(), average: z.number().optional() })).max(100),
    sample: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(8).optional(),
  }),
  shareSample: z.boolean().default(false),
});
const responseSchema = z.object({
  answer: z.string().max(3000),
  recommendations: z.array(z.object({
    name: z.string().max(100),
    description: z.string().max(400),
    column: z.string().max(100),
    dimension: z.string().max(100).optional(),
    aggregation: z.enum(["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"]),
    chartType: z.enum(["bar", "line", "pie", "donut", "area", "scatter", "horizontalBar", "stackedBar", "radar", "treemap", "bubble", "histogram", "boxplot", "funnel", "heatmap", "stackedArea", "stepLine"]),
  })).max(6).default([]),
  dashboard: z.object({
    title: z.string().max(100),
    charts: z.array(z.object({ title: z.string().max(100), dimension: z.string().max(100), metric: z.string().max(100), aggregation: z.enum(["SUM", "AVERAGE", "COUNT", "COUNT DISTINCT", "MIN", "MAX", "MEDIAN"]), chartType: z.enum(["bar", "line", "pie", "donut", "area", "scatter", "horizontalBar", "stackedBar", "radar", "treemap", "bubble", "histogram", "boxplot", "funnel", "heatmap", "stackedArea", "stepLine"]) })).max(12),
  }).optional(),
});

const requestTimes = new Map<string, number[]>();
const MODEL = process.env.GROQ_MODEL?.trim();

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

  const { question, summary, shareSample } = parsed.data;
  const compactSummary = {
    rowCount: summary.rowCount,
    columns: summary.columns.map(({ name, type, nulls, unique, min, max, average }) => ({ name, type, nulls, unique, min, max, average })),
    ...(shareSample && summary.sample?.length ? { sample: summary.sample } : {}),
  };
  try {
    const baseURL = normalizeGroqBaseUrl(process.env.GROQ_BASE_URL) ?? "https://api.groq.com";
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY, baseURL });
    const messages = [
      {
        role: "system" as const,
        content: "You are Chart Studio's data analyst. Use only the supplied dataset summary. Do not invent calculated values: when a result requires a calculation, explain the method and let the application calculate it. Recommend sensible aggregations; never sum identifiers. Return one JSON object with keys answer and recommendations (objects with name, description, column, optional dimension, aggregation, chartType). If the user asks to create or outline a dashboard, also return dashboard with title and charts (title, dimension, metric, aggregation, chartType). Use only exact column names from the dataset, only supported aggregation values, and only supported chart types. Keep answers concise. Do not return code, SQL, or database commands.",
      },
      { role: "user" as const, content: `Dataset summary (sample rows included only when the user opted in):\n${JSON.stringify(compactSummary)}\n\nQuestion: ${question}` },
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
    const output = responseSchema.safeParse(decoded);
    if (!output.success) return NextResponse.json({ error: "The AI response could not be validated. Please try a shorter question." }, { status: 502 });
    const columnByName = new Map(summary.columns.map((column) => [column.name, column]));
    const validColumns = new Set(columnByName.keys());
    const safeAggregation = (name: string, aggregation: z.infer<typeof responseSchema>["recommendations"][number]["aggregation"]) => {
      const column = columnByName.get(name);
      if (!column) return aggregation;
      if (column.type !== "number" && (aggregation === "SUM" || aggregation === "AVERAGE" || aggregation === "MEDIAN" || aggregation === "MIN" || aggregation === "MAX")) return "COUNT" as const;
      if (column.type === "number" && aggregation === "SUM") return preferredAggregation(name);
      return aggregation;
    };
    const recommendations = output.data.recommendations
      .filter((item) => validColumns.has(item.column) && (!item.dimension || validColumns.has(item.dimension)))
      .map((item) => ({ ...item, aggregation: safeAggregation(item.column, item.aggregation) }));
    const dashboard = output.data.dashboard ? {
      title: output.data.dashboard.title,
      charts: output.data.dashboard.charts.filter((item) => validColumns.has(item.dimension) && validColumns.has(item.metric)).map((item) => ({ ...item, aggregation: safeAggregation(item.metric, item.aggregation) })),
    } : undefined;
    return NextResponse.json({ answer: output.data.answer, recommendations, ...(dashboard?.charts.length ? { dashboard } : {}), modelUsed: activeModel, ...(activeModel !== MODEL ? { modelFallbackFrom: MODEL } : {}) });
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
        : status === 429
            ? "Groq's request or token limit was reached. Please wait and try again."
            : status === 400
              ? `Groq rejected the request${error.message ? `: ${error.message.slice(0, 240)}` : ". Check the configured model and request options."}`
              : "The AI service could not complete this request. Check the server logs for the Groq error and try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

