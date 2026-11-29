import { afterEach, describe, expect, it, vi } from "vitest";

import { EnvValidationError } from "@/lib/env";
import { parseServerEnv } from "@/lib/server-env";

describe("parseServerEnv", () => {
  it("defaults the provider to gemini", () => {
    expect(parseServerEnv({ GEMINI_API_KEY: "gemini-key" })).toEqual({
      aiDefaultProvider: "gemini",
      geminiApiKey: "gemini-key",
      openaiApiKey: undefined,
    });
  });

  it("treats blank values as unset", () => {
    const env = parseServerEnv({ AI_DEFAULT_PROVIDER: " ", GEMINI_API_KEY: "gemini-key", OPENAI_API_KEY: "" });
    expect(env.aiDefaultProvider).toBe("gemini");
    expect(env.openaiApiKey).toBeUndefined();
  });

  it("requires the Gemini key when Gemini is the default provider", () => {
    expect(() => parseServerEnv({ AI_DEFAULT_PROVIDER: "gemini", GEMINI_API_KEY: "  " })).toThrow(
      /GEMINI_API_KEY: is required when AI_DEFAULT_PROVIDER=gemini/,
    );
  });

  it("requires the OpenAI key only when OpenAI is the default provider", () => {
    expect(() => parseServerEnv({ AI_DEFAULT_PROVIDER: "openai", GEMINI_API_KEY: "gemini-key" })).toThrow(
      /OPENAI_API_KEY: is required when AI_DEFAULT_PROVIDER=openai/,
    );
    expect(parseServerEnv({ AI_DEFAULT_PROVIDER: "openai", OPENAI_API_KEY: "openai-key" })).toEqual({
      aiDefaultProvider: "openai",
      geminiApiKey: undefined,
      openaiApiKey: "openai-key",
    });
  });

  it("rejects an unknown provider", () => {
    expect(() => parseServerEnv({ AI_DEFAULT_PROVIDER: "claude", GEMINI_API_KEY: "gemini-key" })).toThrow(
      EnvValidationError,
    );
  });

  it("never echoes key values in the error message", () => {
    let message = "";
    try {
      parseServerEnv({ AI_DEFAULT_PROVIDER: "bogus-provider", GEMINI_API_KEY: "AIza_DO_NOT_PRINT" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("AI_DEFAULT_PROVIDER");
    expect(message).not.toContain("AIza_DO_NOT_PRINT");
    expect(message).not.toContain("bogus-provider");
  });
});

describe("server-env browser guard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("throws when the module is evaluated in a browser", async () => {
    vi.resetModules();
    vi.stubGlobal("window", {});
    await expect(import("@/lib/server-env")).rejects.toThrow(/server-only/);
  });

  it("reads the server variables from process.env on the server", async () => {
    vi.resetModules();
    vi.stubEnv("AI_DEFAULT_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "openai-key");
    vi.stubEnv("GEMINI_API_KEY", "");
    const { getServerEnv } = await import("@/lib/server-env");
    expect(getServerEnv().aiDefaultProvider).toBe("openai");
  });
});
