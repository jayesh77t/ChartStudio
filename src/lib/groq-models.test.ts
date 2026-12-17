import { describe, expect, it } from "vitest";
import { groqModelAccessMessage, isModelAvailabilityError, selectAvailableFallback } from "./groq-models";

describe("Groq model availability", () => {
  it("chooses the first preferred model visible to the configured API key", () => {
    expect(selectAvailableFallback("openai/gpt-oss-120b", ["unknown/model", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"])).toBe("openai/gpt-oss-20b");
    expect(selectAvailableFallback("openai/gpt-oss-120b", ["openai/gpt-oss-120b"])).toBeNull();
  });

  it("recognizes provider model access errors and gives account-specific guidance", () => {
    const error = { status: 400, code: "model_permission_blocked_project" };
    expect(isModelAvailabilityError(error)).toBe(true);
    expect(groqModelAccessMessage("openai/gpt-oss-120b", error)).toContain("project blocks");
    expect(isModelAvailabilityError({ status: 500, code: "internal_error" })).toBe(false);
  });
});
