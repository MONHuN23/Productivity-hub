# Environment Config (Public vs Server-Only)

- **Category:** `backend`
- **Last Updated:** 2026-12-01 — Added `testing/security-verification-scripts.md` (`M5.3` client-bundle secret audit, no code change here).
- **Verified Against:** `Task M5.3`

## Purpose

Validates environment variables with Zod and keeps the two trust levels in separate modules. `src/lib/env.ts` holds the browser-safe Supabase URL and publishable key. `src/lib/server-env.ts` holds the AI provider secrets, and browser code can never load it. Both fail fast with an error that lists variable names, never values.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/lib/env.ts` | Public env: `parsePublicEnv`, memoized `getPublicEnv`, plus the shared `EnvValidationError`, `formatEnvIssues` and `emptyToUndefined` helpers. Safe in Client Components. |
| `src/lib/server-env.ts` | Server-only env: `parseServerEnv`, memoized `getServerEnv`, `AI_PROVIDERS` / `AiProvider`. Throws when evaluated where `window` exists. |
| `.env.local.example` | The variable names (template only; real values live in the git-ignored `.env.local`). |

## Entry Points

- `getPublicEnv()` (`src/lib/env.ts`) — returns `{ supabaseUrl, supabasePublishableKey }`; throws `EnvValidationError` on the first call if either is missing or invalid.
- `getServerEnv()` (`src/lib/server-env.ts`) — returns `{ aiDefaultProvider, geminiApiKey, openaiApiKey }`; throws `EnvValidationError` if the default provider's key is missing. Never log its result.
- `parsePublicEnv(source)` / `parseServerEnv(source)` — pure parsers on a plain object (used by tests).

## Dependencies (What This Module Uses)

- **Internal modules:** None (`server-env.ts` imports the shared helpers from `env.ts`, inside this module).
- **Key external packages / services:**
  - `zod` — schemas, `preprocess` for blank-as-unset, `superRefine` for the provider-key rule.

## Dependent Modules (What Uses This Module)

- [database/supabase-clients.md](../database/supabase-clients.md) — all three Supabase factories call `getPublicEnv()`.
- [integrations/ai-document-analysis.md](../integrations/ai-document-analysis.md) — `createLanguageModel()` in `src/lib/ai/provider.ts` calls `getServerEnv()` and turns its error into `AiProviderUnavailableError('env_invalid')`, so env details never reach callers.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/env.test.ts` and `tests/lib/server-env.test.ts`; the boundary test treats `env.ts` as a browser module and `server-env.ts` as server-only.
- [testing/security-verification-scripts.md](../testing/security-verification-scripts.md) — `npm run audit:bundle` checks the built client output for server-only values/names (guard 1 below, verified on real build output); `npm run rls:check` refuses any non-`sb_publishable_` key.

`getServerEnv()` is called only from `src/lib/ai/provider.ts`.

## Important Implementation Details & Invariants

- **Literal reads only.** Next.js inlines `NEXT_PUBLIC_*` into client bundles only for literal `process.env.NAME` reads, so `getPublicEnv()` names each variable. A dynamic `process.env[name]` would be `undefined` in the browser.
- **Public rules:**
  - `NEXT_PUBLIC_SUPABASE_URL` must be `https:`. Plain `http:` is allowed only for `localhost`, `127.0.0.1` and `[::1]` (a local Supabase CLI stack). URLs with embedded credentials are rejected.
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must start with `sb_publishable_`. This rejects `sb_secret_…` keys and legacy JWT keys (anon or service_role) pasted by mistake. The project never uses `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Server rules:**
  - `AI_DEFAULT_PROVIDER` is `gemini` (the default when unset or blank) or `openai`.
  - The default provider's key (`GEMINI_API_KEY` or `OPENAI_API_KEY`) is required; the other key is optional.
  - Blank values (`NAME=`) count as unset.
- **Three guards keep server secrets out of the browser:**
  1. Next.js never inlines variables without the `NEXT_PUBLIC_` prefix.
  2. `server-env.ts` throws on evaluation in a browser.
  3. `tests/architecture/server-only-boundary.test.ts` fails `npm run verify` if any `"use client"` file, `env.ts` or `supabase/client.ts` can reach it through runtime imports.

  The `server-only` package is **not** installed (it needs the user's OK). TypeScript 6 checks side-effect imports by default, so `import "server-only"` would fail typecheck without it.
- **When it fails:** validation runs on the first call at runtime, not at build. A bad public env surfaces on the first request through the proxy as a 500 with the variable names in the server log. Validating in `next.config.ts` was skipped: Node 26 loads that file with its native TypeScript resolver, which needs explicit `.ts` import extensions.
- **No values in errors.** Zod 4 does not copy input values into issues by default. Messages are `NAME: reason` only, and tests assert that rejected values never appear.
- Results are memoized per runtime. Tests use `vi.stubEnv` together with `vi.resetModules()`.
