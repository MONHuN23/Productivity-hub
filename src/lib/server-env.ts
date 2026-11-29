import { z } from "zod";

import { EnvValidationError, emptyToUndefined, formatEnvIssues } from "@/lib/env";

/**
 * Server-only environment (AI provider secrets).
 *
 * Import this only from Route Handlers, Server Actions, Server Components and
 * `src/lib/ai/*`. Three guards keep it out of browser code:
 * 1. Next.js never inlines non-`NEXT_PUBLIC_*` variables into client bundles,
 *    so these values are `undefined` in the browser.
 * 2. The module throws as soon as it is evaluated in a browser.
 * 3. `tests/architecture/server-only-boundary.test.ts` fails `npm run verify`
 *    if any browser module can reach this file through its imports.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "@/lib/server-env is server-only and was imported into browser code. " +
      "Read server secrets in a Route Handler, Server Action or Server Component instead.",
  );
}

export const AI_PROVIDERS = ["gemini", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

const optionalSecret = z.preprocess(emptyToUndefined, z.string().trim().optional());

const serverEnvSchema = z
  .object({
    AI_DEFAULT_PROVIDER: z.preprocess(emptyToUndefined, z.enum(AI_PROVIDERS).default("gemini")),
    GEMINI_API_KEY: optionalSecret,
    OPENAI_API_KEY: optionalSecret,
  })
  .superRefine((env, ctx) => {
    // The default provider's key is required; the other provider stays optional.
    if (env.AI_DEFAULT_PROVIDER === "gemini" && env.GEMINI_API_KEY === undefined) {
      ctx.addIssue({ code: "custom", path: ["GEMINI_API_KEY"], message: "is required when AI_DEFAULT_PROVIDER=gemini" });
    }
    if (env.AI_DEFAULT_PROVIDER === "openai" && env.OPENAI_API_KEY === undefined) {
      ctx.addIssue({ code: "custom", path: ["OPENAI_API_KEY"], message: "is required when AI_DEFAULT_PROVIDER=openai" });
    }
  });

export type ServerEnv = {
  readonly aiDefaultProvider: AiProvider;
  readonly geminiApiKey: string | undefined;
  readonly openaiApiKey: string | undefined;
};

/** Pure parser: validates a plain object (used by tests and by `getServerEnv`). */
export function parseServerEnv(source: Readonly<Record<string, string | undefined>>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError("server", formatEnvIssues(result.error.issues));
  }
  return {
    aiDefaultProvider: result.data.AI_DEFAULT_PROVIDER,
    geminiApiKey: result.data.GEMINI_API_KEY,
    openaiApiKey: result.data.OPENAI_API_KEY,
  };
}

let cachedServerEnv: ServerEnv | undefined;

/** Validated server env, parsed once per runtime. Throws `EnvValidationError` on the first call if invalid. Never log the result. */
export function getServerEnv(): ServerEnv {
  cachedServerEnv ??= parseServerEnv({
    AI_DEFAULT_PROVIDER: process.env.AI_DEFAULT_PROVIDER,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  });
  return cachedServerEnv;
}
