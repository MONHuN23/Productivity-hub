import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

import { AI_PROVIDERS, type AiProvider, type ServerEnv, getServerEnv } from "@/lib/server-env";

/**
 * Server-only AI model factory (design doc §7, §10).
 *
 * `gemini` is the $0 default; `openai` is an opt-in toggle through
 * `user_settings.ai_provider` or `AI_DEFAULT_PROVIDER`. Keys are read only through
 * `getServerEnv()` and are passed straight to the provider factory; they are never
 * logged, returned or put into an error message. This module creates no DB client
 * and registers no tools: the model can only return text / JSON.
 */

/** Verified live in M0.2 (free tier, structured output OK). */
export const GEMINI_MODEL_ID = "gemini-3.5-flash-lite";
/** Opt-in paid provider. Not verified live yet (the user owns that check). */
export const OPENAI_MODEL_ID = "gpt-5.4-mini";

/**
 * Per-call provider options for `generateText`. OpenAI's strict JSON-schema mode rejects
 * keywords such as `maxLength` / `format`, so the strict §7.2 schema is sent non-strict and
 * re-validated with Zod afterwards. Gemini ignores the `openai` key.
 */
export const AI_PROVIDER_OPTIONS = { openai: { strictJsonSchema: false } } as const;

export type AiUnavailableReason = "missing_key" | "env_invalid";

/** Thrown when no usable model can be built (no key / invalid server env). Never carries a key. */
export class AiProviderUnavailableError extends Error {
  readonly reason: AiUnavailableReason;

  constructor(reason: AiUnavailableReason) {
    super(reason === "missing_key" ? "The AI provider has no API key configured." : "The server AI environment is invalid.");
    this.name = "AiProviderUnavailableError";
    this.reason = reason;
  }
}

export interface ResolvedModel {
  provider: AiProvider;
  modelId: string;
  model: LanguageModel;
}

/** `user_settings.ai_provider` (a plain `text` column) if valid, else the env default. */
export function resolveAiProvider(userSetting: string | null | undefined, envDefault: AiProvider): AiProvider {
  return (AI_PROVIDERS as readonly string[]).includes(userSetting ?? "") ? (userSetting as AiProvider) : envDefault;
}

/** Pure factory over an already-parsed env (unit-testable without `process.env`). */
export function createModelFromEnv(env: ServerEnv, userSetting?: string | null): ResolvedModel {
  const provider = resolveAiProvider(userSetting, env.aiDefaultProvider);
  if (provider === "openai") {
    if (env.openaiApiKey === undefined) throw new AiProviderUnavailableError("missing_key");
    return { provider, modelId: OPENAI_MODEL_ID, model: createOpenAI({ apiKey: env.openaiApiKey })(OPENAI_MODEL_ID) };
  }
  if (env.geminiApiKey === undefined) throw new AiProviderUnavailableError("missing_key");
  return {
    provider,
    modelId: GEMINI_MODEL_ID,
    model: createGoogleGenerativeAI({ apiKey: env.geminiApiKey })(GEMINI_MODEL_ID),
  };
}

/**
 * Builds the model for one request. `userSetting` is the caller's `user_settings.ai_provider`
 * (read under the user's JWT by the route). Throws `AiProviderUnavailableError` instead of the
 * env error so callers degrade (§7.4) without ever seeing env details.
 */
export function createLanguageModel(userSetting?: string | null): ResolvedModel {
  let env: ServerEnv;
  try {
    env = getServerEnv();
  } catch {
    throw new AiProviderUnavailableError("env_invalid");
  }
  return createModelFromEnv(env, userSetting);
}
