import { describe, expect, it } from "vitest";
import { normalizeGroqBaseUrl } from "./groq-config";

describe("Groq base URL normalization", () => {
  it("removes SDK endpoint suffixes from configured hosts", () => {
    expect(normalizeGroqBaseUrl("https://api.groq.com/openai/v1")).toBe("https://api.groq.com");
    expect(normalizeGroqBaseUrl("https://api.groq.com/openai/v1/openai/v1/")).toBe("https://api.groq.com");
    expect(normalizeGroqBaseUrl("https://proxy.example/groq/")).toBe("https://proxy.example/groq");
    expect(normalizeGroqBaseUrl(undefined)).toBeUndefined();
  });
});
