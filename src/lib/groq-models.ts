const fallbackPreference = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
  "meta-models/muse-spark-open",
];

export function isModelAvailabilityError(error: unknown): boolean {
  const value = error as { status?: number; code?: string; message?: string };
  const code = value?.code?.toLowerCase() ?? "";
  return /model_(not_found|decommissioned|terms_required|permission_blocked)/.test(code)
    || (Number(value?.status) === 404 && /model/i.test(value?.message ?? ""));
}

export function selectAvailableFallback(configuredModel: string, availableModels: string[]): string | null {
  const available = new Set(availableModels);
  return fallbackPreference.find((model) => model !== configuredModel && available.has(model)) ?? null;
}

export function groqModelAccessMessage(model: string, error: unknown): string {
  const value = error as { code?: string; message?: string };
  const code = value?.code?.toLowerCase() ?? "";
  if (code === "model_terms_required") return `Accept Groq's terms for ${model} in your Groq console, or set GROQ_MODEL to a model available to your key.`;
  if (code.includes("permission_blocked_org")) return `Your Groq organization blocks ${model}. Enable it in Groq model permissions, or choose a model available to your key.`;
  if (code.includes("permission_blocked_project")) return `Your Groq project blocks ${model}. Enable it in project model permissions, or choose a model available to your key.`;
  if (code === "model_decommissioned") return `Groq has retired ${model}. Set GROQ_MODEL to an active model available to your key.`;
  if (code === "model_not_found") return `${model} is not available to this Groq API key. Check the model ID or choose one enabled for its project.`;
  return `Groq could not use ${model}. Check whether it is enabled for this API key and project.`;
}
