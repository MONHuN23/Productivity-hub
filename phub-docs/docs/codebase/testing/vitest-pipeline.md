# Vitest, Lint & Verify Pipeline

- **Category:** `testing`
- **Last Updated:** 2026-11-29 — Configured Vitest, ESLint flat config, `npm run verify`, and GitHub Actions CI workflow in M0.1.
- **Verified Against:** `Task M0.1`

## Purpose

Owns the automated local and CI verification pipeline (`npm run verify`) that enforces strict TypeScript compilation, Next.js ESLint rules, and Vitest unit tests before any task can be marked `IMPLEMENTED_UNVERIFIED`.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `vitest.config.mts` | ESM Vitest configuration (`node` environment, `tests/**/*.test.ts(x)`, `@` path alias to `src/`) |
| `tests/spikes/remark-crlf.test.ts` | M0.2 spike: remark-gfm checkbox offsets on LF vs CRLF (4 tests) |
| `tests/smoke.test.ts` | Initial bootstrap smoke test verifying Vitest runner wiring and `@/lib/utils` |
| `eslint.config.mjs` | ESLint v9 flat config combining `eslint-config-next/core-web-vitals` and `typescript` |
| `.github/workflows/ci.yml` | Free GitHub Actions CI workflow running `npm ci` and `npm run verify` on push/PR |
| `package.json` | Defines `typecheck`, `lint`, `test`, and composite `verify` npm scripts |

## Entry Points

- `npm run verify` (`package.json`) — Runs `npm run typecheck && npm run lint && npm run test` sequentially.
- `npm run typecheck` (`package.json`) — Runs `tsc --noEmit --incremental false` across the project.
- `npm run lint` (`package.json`) — Runs `eslint .` using `eslint.config.mjs`.
- `npm run test` (`package.json`) — Runs `vitest run` in non-watch mode.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](../frontend/app-shell.md) — `tests/smoke.test.ts` imports `cn` from `src/lib/utils.ts`.
- **Key external packages / services:**
  - `remark`, `remark-gfm`, `unist-util-visit` — used by the CRLF spike test.
  - `vitest` — Unit test runner.
  - `eslint`, `eslint-config-next` — Static linting for Next.js and TypeScript.
  - `typescript` — Strict typechecker.

## Dependent Modules (What Uses This Module)

- None yet (used directly by developers, agents, and GitHub Actions CI).

## Important Implementation Details & Invariants

- `vitest.config.mts` uses the `.mts` extension so Vite loads ESM syntax natively without CommonJS deprecation warnings.
- `typecheck` passes `--incremental false` so `tsc --noEmit` does not emit `tsconfig.tsbuildinfo` artifacts into the repo root.
- `npm run verify` is offline-capable and requires no Docker or live Supabase/AI credentials.
