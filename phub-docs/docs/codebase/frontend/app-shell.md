# App Shell, Theme & Desktop Sidebar

- **Category:** `frontend`
- **Last Updated:** 2026-12-06 — Widened `AppShellLayout` main content container from `max-w-4xl` to `max-w-6xl` (`M6.1`).
- **Verified Against:** `Task M6.1`

## Purpose

Owns the root Next.js App Router shell, global warm-neutral Tailwind CSS v4 theme tokens (`--background`, `--sidebar`, `--card`, `--border`, etc.), shadcn/ui configuration, shared `cn()` helper, and the authenticated Desktop (`≥ 1024px`) workspace shell with its persistent left navigation sidebar and placeholder routes for sections arriving in `M2`–`M5`.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/layout.tsx` | Root HTML/body layout with `<html lang="en">` and app metadata |
| `src/app/globals.css` | Tailwind CSS v4 entry point and warm neutral OKLCH light/dark CSS custom properties |
| `src/app/(app)/layout.tsx` | Authenticated Desktop shell (`≥ 1024px`) with defense-in-depth `getUser()` check, skip-to-content link, `<Sidebar />`, and `max-w-6xl` main container |
| `src/components/layout/Sidebar.tsx` | Persistent left navigation (`Dashboard`, `Goals`, `Habits`, `Tasks`, `Projects`, `Calendar`, `Settings`), active-route indicator, signed-in email, and Sign Out action |
| `src/components/layout/SectionPlaceholder.tsx` | Shared calm empty-state placeholder primitive (no active routes use it after `M5.2`) |
| `src/lib/utils.ts` | Shared `cn()` helper combining `clsx` and `tailwind-merge` |
| `components.json` | shadcn/ui CLI configuration (`new-york` style, `lucide` icons, `@/*` aliases) |
| `next.config.ts` | Next.js configuration (`reactStrictMode: true`, `agentRules: false`, `experimental.proxyClientMaxBodySize` = 24 MiB so the proxy never truncates `/api/documents/*` uploads; see [backend/document-sync-api.md](../backend/document-sync-api.md)) |
| `postcss.config.mjs` | PostCSS plugin config enabling `@tailwindcss/postcss` |

## Entry Points

- `RootLayout` (`src/app/layout.tsx`) — Wraps all App Router routes and loads `globals.css`.
- `AppShellLayout` (`src/app/(app)/layout.tsx`) — Verifies the signed-in user via `createServerSupabaseClient().auth.getUser()`, redirects logged-out visitors to `/login`, and renders `<Sidebar />` alongside `<main id="main-content">`.
- `Sidebar` (`src/components/layout/Sidebar.tsx`) — Client Component rendering primary links, active-route state (`aria-current="page"`), and `supabase.auth.signOut()` with loading/offline error handling.
- `cn(...inputs)` (`src/lib/utils.ts`) — Merges conditional Tailwind class strings safely.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [database/supabase-clients.md](../database/supabase-clients.md) — `AppShellLayout` calls `createServerSupabaseClient()`, and `Sidebar` calls `createBrowserSupabaseClient()` for sign-out.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — `AppShellLayout` and `Sidebar` import `LOGIN_PATH` from `src/lib/auth/routes.ts`.
  - [frontend/auth-and-settings.md](auth-and-settings.md) — `Sidebar` uses `mapAuthError()` from `src/lib/validation/auth.ts` for safe sign-out error copy.
- **Key external packages / services:**
  - `next`, `react`, `react-dom` — App Router runtime and SSR/static rendering.
  - `tailwindcss`, `@tailwindcss/postcss` — Tailwind CSS v4 styling pipeline.
  - `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react` — Utility and icon foundation.

## Dependent Modules (What Uses This Module)

- [frontend/auth-and-settings.md](auth-and-settings.md) — Auth and Settings pages render inside `RootLayout` / `AppShellLayout` and use `cn()` and shared theme tokens.
- [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — `/goals` renders inside `AppShellLayout` and uses `cn()` and shared theme tokens.
- [frontend/habits.md](habits.md) — `/habits` renders inside `AppShellLayout` and uses `cn()` and shared theme tokens.
- [frontend/calendar.md](calendar.md) — `/calendar` renders inside `AppShellLayout` and uses `cn()` and shared theme tokens.
- [frontend/dashboard.md](dashboard.md) — `/` renders inside `AppShellLayout` and uses `cn()` and shared theme tokens.
- [frontend/tasks-and-projects.md](tasks-and-projects.md) — `/tasks`, `/projects`, and `/projects/[id]` render inside `AppShellLayout` and use `cn()` and shared theme tokens.
- [frontend/document-sync-ui.md](document-sync-ui.md) — `DocumentSyncPanel` and `SyncReviewModal` use `cn()` and shared theme tokens.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/smoke.test.ts` imports and verifies `cn()`, and `tests/architecture/server-only-boundary.test.ts` verifies `Sidebar.tsx` cannot reach server-only modules.

## Important Implementation Details & Invariants

- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) is enforced across all `src/` files via `tsconfig.json`.
- `AppShellLayout` performs a server-side `supabase.auth.getUser()` check in addition to `src/proxy.ts` so protected pages fail closed even if a route path changes.
- No server-only secrets or `src/lib/ai/*` modules may ever be imported into Client Components or browser bundles.
- Root `<html lang="en">` reflects the Phase 1 English-only Desktop prototype scope (`min-w-[1024px]` shell).
