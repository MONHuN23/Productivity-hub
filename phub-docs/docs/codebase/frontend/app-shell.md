# App Shell & Styling Scaffold

- **Category:** `frontend`
- **Last Updated:** 2026-11-29 — Initial Next.js App Router, Tailwind CSS v4, shadcn/ui config, and placeholder home page created in M0.1.
- **Verified Against:** `Task M0.1`

## Purpose

Owns the root Next.js App Router shell, global Tailwind CSS v4 theme tokens, shadcn/ui configuration, and shared class-merging utility (`cn`) used by all future Desktop UI pages and components. Currently renders a minimal accessible Phase 1 placeholder screen at `/` while database and auth foundations are built in `M0.3`–`M0.5`.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/layout.tsx` | Root HTML/body layout with English `<html lang="en">` and app metadata |
| `src/app/page.tsx` | Placeholder Desktop home page rendered at `/` |
| `src/app/globals.css` | Tailwind CSS v4 entry point and light/dark CSS custom properties for shadcn/ui |
| `src/lib/utils.ts` | Shared `cn()` helper combining `clsx` and `tailwind-merge` |
| `components.json` | shadcn/ui CLI configuration (`new-york` style, `lucide` icons, `@/*` aliases) |
| `next.config.ts` | Next.js configuration (`reactStrictMode: true`) |
| `postcss.config.mjs` | PostCSS plugin config enabling `@tailwindcss/postcss` |

## Entry Points

- `RootLayout` (`src/app/layout.tsx`) — Wraps all App Router routes and loads `globals.css`.
- `HomePage` (`src/app/page.tsx`) — Static Server Component rendered at `/`.
- `cn(...inputs)` (`src/lib/utils.ts`) — Merges conditional Tailwind class strings safely.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - None
- **Key external packages / services:**
  - `next`, `react`, `react-dom` — App Router runtime and SSR/static rendering.
  - `tailwindcss`, `@tailwindcss/postcss` — Tailwind CSS v4 styling pipeline.
  - `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react` — shadcn/ui utility and icon foundation.

## Dependent Modules (What Uses This Module)

- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — Smoke test (`tests/smoke.test.ts`) imports and verifies `cn()` from `src/lib/utils.ts`.

## Important Implementation Details & Invariants

- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) is enforced across all `src/` files via `tsconfig.json`.
- No server-only secrets or `src/lib/ai/*` modules may ever be imported into Client Components or browser bundles.
- Root `<html lang="en">` reflects the Phase 1 English-only Desktop prototype scope.
