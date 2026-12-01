import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AiProviderUnavailableError,
  GEMINI_MODEL_ID,
  OPENAI_MODEL_ID,
  createModelFromEnv,
  resolveAiProvider,
} from "@/lib/ai/provider";
import { AiTaskSchema, DocumentAnalysisSchema, MAX_AI_TASKS } from "@/lib/ai/schemas";

const VALID_TASK = {
  title: "  Draft the budget  ",
  status: "todo",
  priority: "high",
  due_date: "2026-12-24",
  section: "Planning",
  evidence_quote: "We need to draft the budget.",
  source_location: "line 3",
  confidence: 0.9,
} as const;

describe("DocumentAnalysisSchema (§7.2)", () => {
  it("accepts a valid task and trims strings", () => {
    const task = AiTaskSchema.parse(VALID_TASK);
    expect(task.title).toBe("Draft the budget");
  });

  it.each([
    ["title over 300 chars", { title: "a".repeat(301) }],
    ["blank title", { title: "   " }],
    ["evidence over 500 chars", { evidence_quote: "a".repeat(501) }],
    ["blank evidence", { evidence_quote: " " }],
    ["section over 80 chars", { section: "s".repeat(81) }],
    ["location over 120 chars", { source_location: "l".repeat(121) }],
    ["confidence above 1", { confidence: 1.01 }],
    ["confidence below 0", { confidence: -0.1 }],
    ["archived status", { status: "archived" }],
    ["impossible date", { due_date: "2026-02-30" }],
    ["non-ISO date", { due_date: "24/12/2026" }],
  ])("rejects %s", (_label, override) => {
    expect(AiTaskSchema.safeParse({ ...VALID_TASK, ...override }).success).toBe(false);
  });

  it(`caps tasks at ${MAX_AI_TASKS} and the summary at 500 chars`, () => {
    const tasks = Array.from({ length: MAX_AI_TASKS }, () => VALID_TASK);
    expect(DocumentAnalysisSchema.safeParse({ summary: "ok", tasks }).success).toBe(true);
    expect(DocumentAnalysisSchema.safeParse({ summary: "ok", tasks: [...tasks, VALID_TASK] }).success).toBe(false);
    expect(DocumentAnalysisSchema.safeParse({ summary: "s".repeat(501), tasks: [] }).success).toBe(false);
  });
});

describe("AI provider factory", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("uses the user setting when valid, else the env default", () => {
    expect(resolveAiProvider("openai", "gemini")).toBe("openai");
    expect(resolveAiProvider("gemini", "openai")).toBe("gemini");
    expect(resolveAiProvider("claude", "gemini")).toBe("gemini");
    expect(resolveAiProvider(null, "openai")).toBe("openai");
    expect(resolveAiProvider(undefined, "gemini")).toBe("gemini");
  });

  it("defaults to Gemini and switches to OpenAI via the setting", () => {
    const env = { aiDefaultProvider: "gemini", geminiApiKey: "g-test", openaiApiKey: "o-test" } as const;
    const gemini = createModelFromEnv(env);
    expect(gemini).toMatchObject({ provider: "gemini", modelId: GEMINI_MODEL_ID });
    const openai = createModelFromEnv(env, "openai");
    expect(openai).toMatchObject({ provider: "openai", modelId: OPENAI_MODEL_ID });
  });

  it("throws AiProviderUnavailableError (without any key text) when the chosen provider has no key", () => {
    const env = { aiDefaultProvider: "gemini", geminiApiKey: "secret-gemini-key", openaiApiKey: undefined } as const;
    let caught: unknown;
    try {
      createModelFromEnv(env, "openai");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AiProviderUnavailableError);
    expect((caught as AiProviderUnavailableError).reason).toBe("missing_key");
    expect(String((caught as Error).message)).not.toContain("secret-gemini-key");
  });

  it("maps an invalid server env to env_invalid instead of leaking the env error", async () => {
    vi.stubEnv("AI_DEFAULT_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "");
    const { createLanguageModel, AiProviderUnavailableError: FreshError } = await import("@/lib/ai/provider");
    let caught: unknown;
    try {
      createLanguageModel();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(FreshError);
    expect((caught as AiProviderUnavailableError).reason).toBe("env_invalid");
    expect((caught as Error).message).not.toMatch(/GEMINI_API_KEY/);
  });
});
