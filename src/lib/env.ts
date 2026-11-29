import { z } from "zod";

/**
 * Public (browser-safe) environment.
 *
 * This module is safe to import from Client Components. Server-only secrets
 * live in `@/lib/server-env` and must never be imported from here.
 *
 * Next.js inlines `NEXT_PUBLIC_*` values into client bundles only for literal
 * `process.env.NAME` reads, so `getPublicEnv()` reads each variable by name.
 */

/** Thrown when environment variables are missing or invalid. Lists variable names only, never values. */
export class EnvValidationError extends Error {
  constructor(scope: "public" | "server", problems: readonly string[]) {
    super(
      `Invalid ${scope} environment variables:\n` +
        problems.map((problem) => `- ${problem}`).join("\n") +
        "\nSet them in .env.local (see .env.local.example).",
    );
    this.name = "EnvValidationError";
  }
}

/** Turns Zod issues into `NAME: message` lines. Zod 4 does not copy input values into issues by default. */
export function formatEnvIssues(issues: z.ZodError["issues"]): string[] {
  return issues.map((issue) => {
    const name = issue.path.map(String).join(".") || "(root)";
    return `${name}: ${issue.message}`;
  });
}

/** Treats blank values (`NAME=` in a .env file) as unset. */
export function emptyToUndefined(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https only; plain http is allowed for a local Supabase CLI stack. No embedded credentials. */
function isAllowedSupabaseUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username !== "" || url.password !== "") return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && LOCAL_HOSTNAMES.has(url.hostname);
}

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "is required" })
      .trim()
      .refine(isAllowedSupabaseUrl, "must be an https URL (plain http only for localhost)"),
  ),
  // Only a publishable key may ship to the browser. This rejects `sb_secret_…`
  // keys and legacy JWT keys (anon or service_role) pasted by mistake.
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "is required" })
      .trim()
      .startsWith("sb_publishable_", "must be a Supabase publishable key (sb_publishable_…)"),
  ),
});

export type PublicEnv = {
  readonly supabaseUrl: string;
  readonly supabasePublishableKey: string;
};

/** Pure parser: validates a plain object (used by tests and by `getPublicEnv`). */
export function parsePublicEnv(source: Readonly<Record<string, string | undefined>>): PublicEnv {
  const result = publicEnvSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError("public", formatEnvIssues(result.error.issues));
  }
  return {
    supabaseUrl: result.data.NEXT_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: result.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

let cachedPublicEnv: PublicEnv | undefined;

/** Validated public env, parsed once per runtime. Throws `EnvValidationError` on the first call if invalid. */
export function getPublicEnv(): PublicEnv {
  cachedPublicEnv ??= parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return cachedPublicEnv;
}
