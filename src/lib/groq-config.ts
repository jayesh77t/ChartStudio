export function normalizeGroqBaseUrl(value?: string): string | undefined {
  const baseUrl = value?.trim();
  if (!baseUrl) return undefined;
  return baseUrl.replace(/(?:\/openai\/v1)+\/?$/i, "").replace(/\/+$/, "");
}
