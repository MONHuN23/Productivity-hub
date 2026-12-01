# Life Areas & Goals UI (`/goals`)

- **Category:** `frontend`
- **Last Updated:** 2026-11-29 — Added `frontend/tasks-and-projects.md` (`M2.3`) as a dependent module reusing `ModalDialog`, `formatLocalDateDisplay`, `normalizeGoalStatus`, `normalizeHexColor`, and `isLikelyNetworkFailure`/`MappedCrudError`.
- **Verified Against:** `Task M2.1`

## Purpose

Owns the `/goals` Desktop workspace for organizing long-term goals by life area (`public.life_areas` and `public.goals`). Computes live automatic progress from linked tasks and projects (`getGoalProgress`), surfaces 7-day habit consistency (`getSevenDayConsistency`), and provides RLS-backed CRUD with Zod validation, delete guards, and loading, empty, error, and offline UI states.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(app)/goals/page.tsx` | Server Component loading `user_settings`, `life_areas`, `goals`, `projects`, `tasks`, `habits`, `habit_goals`, and 7-day `habit_logs` via `createServerSupabaseClient()` |
| `src/app/(app)/goals/loading.tsx` | Skeleton loading state for `/goals` |
| `src/components/goals/GoalsWorkspace.tsx` | Client Component orchestrating grouped Life Areas, status filters, starter areas button, reordering, quick progress updates, and modals |
| `src/components/goals/GoalCard.tsx` | Goal card displaying status badge, target date, accessible progress bar (`role="progressbar"`), breakdown summary, inline `Auto`/`Manual` toggle, and manual slider |
| `src/components/goals/GoalModal.tsx` | Accessible Create/Edit Goal dialog with Zod validation and `auto` vs. `manual` progress controls |
| `src/components/goals/DeleteGoalDialog.tsx` | Confirmation dialog explaining safe unlink (`set null`) and `habit_goals` link cleanup before deleting a goal |
| `src/components/life-areas/LifeAreaModal.tsx` | Accessible Create/Edit Life Area dialog with preset swatches, hex color picker, and `sort_order` input |
| `src/components/life-areas/DeleteLifeAreaDialog.tsx` | Delete guard dialog blocking deletion when goals exist and handling Postgres `23503` FK restrict cleanly |
| `src/components/ui/ModalDialog.tsx` | Shared accessible dialog primitive (`role="dialog"`, `aria-modal`, focus trap, Escape/backdrop close, focus restoration) |
| `src/lib/validation/life-areas.ts` | Zod `lifeAreaSchema`, `STARTER_LIFE_AREAS`, preset colors, and `mapLifeAreaError()` (`23503`, `23505`, offline) |
| `src/lib/validation/goals.ts` | Zod `goalSchema` & `goalProgressUpdateSchema`, normalizers, and `mapGoalError()` |
| `src/lib/goals/progress-summary.ts` | Pure mapping helper computing per-goal `GoalProgressSummary` via domain functions plus UTC-safe `formatLocalDateDisplay()` |

## Entry Points

- `GoalsPage` (`src/app/(app)/goals/page.tsx`) — Verifies the signed-in user, computes `today` via `getTodayLocal(timezone)` (fallback `"UTC"`), queries user rows under RLS, builds progress summaries, and renders `<GoalsWorkspace />`.
- `GoalsWorkspace` (`src/components/goals/GoalsWorkspace.tsx`) — Interactive `/goals` client workspace performing validated browser Supabase mutations and refreshing server state via `router.refresh()`.
- `lifeAreaSchema`, `STARTER_LIFE_AREAS`, `mapLifeAreaError` (`src/lib/validation/life-areas.ts`) — Pure Life Area validation, starter seed definitions, and safe error copy.
- `goalSchema`, `goalProgressUpdateSchema`, `mapGoalError` (`src/lib/validation/goals.ts`) — Pure Goal validation and safe error copy.
- `buildGoalProgressSummaries`, `resolveEffectiveGoalPercent`, `formatLocalDateDisplay` (`src/lib/goals/progress-summary.ts`) — Pure wiring between DB rows and `src/lib/domain/*`.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Renders inside `AppShellLayout`, uses theme tokens and `cn()` from `src/lib/utils.ts`.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — `GoalsPage` imports `LOGIN_PATH` from `src/lib/auth/routes.ts`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — `GoalsPage` calls `createServerSupabaseClient()`; workspace and modal components call `createBrowserSupabaseClient()`.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads/writes `life_areas` and `goals`; reads `user_settings`, `projects`, `tasks`, `habits`, `habit_goals`, and `habit_logs` under RLS.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — Uses `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `subtractDays`, `compareDates`, `getGoalProgress`, and `getSevenDayConsistency`.
- **Key external packages / services:**
  - `zod` — Client-side validation matching PostgreSQL CHECK constraints before every mutation.
  - `lucide-react` — UI and status icons.

## Dependent Modules (What Uses This Module)

- [frontend/habits.md](habits.md) — `HabitModal` and `DeleteHabitDialog` reuse `ModalDialog`; `/habits` uses `normalizeGoalStatus` (`src/lib/validation/goals.ts`) and `isLikelyNetworkFailure` / `MappedCrudError` (`src/lib/validation/life-areas.ts`).
- [frontend/tasks-and-projects.md](tasks-and-projects.md) — `TaskModal`, `DeleteTaskDialog`, `ProjectModal`, and `DeleteProjectDialog` reuse `ModalDialog`; `/tasks`, `/projects`, and `/projects/[id]` reuse `formatLocalDateDisplay`, `normalizeGoalStatus`, `normalizeHexColor`, and `isLikelyNetworkFailure` / `MappedCrudError`.
- [frontend/document-sync-ui.md](document-sync-ui.md) — `SyncReviewModal` reuses `ModalDialog` and `formatLocalDateDisplay`.
- [frontend/dashboard.md](dashboard.md) — `/` (`DashboardPage`, `DashboardWorkspace`, `TodayPanel`, `ProgressOverview`, `dashboard-helpers.ts`) reuses `buildGoalProgressSummaries`, `normalizeGoalRecord`, `formatLocalDateDisplay`, `EMPTY_GOAL_PROGRESS_SUMMARY`, and `normalizeHexColor`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/validation/{life-areas,goals}.test.ts` and `tests/lib/goals/progress-summary.test.ts` test validation, error mapping, and progress wiring; `tests/architecture/server-only-boundary.test.ts` verifies all 7 `"use client"` components cannot reach server-only modules.

## Important Implementation Details & Invariants

- **Exact DB CHECK alignment:** `goals.status` strictly uses `active | completed | archived` (matching `20261129205651_initial_schema.sql`), `goals.title` is 1–200 chars, `life_areas.name` is 1–80 chars, and `manual_progress` is integer `0..100` (required when `progress_mode === "manual"`).
- **RLS-owned `user_id`:** Client inserts/updates omit `user_id`, relying on PostgreSQL `default auth.uid()` and RLS `(select auth.uid()) = user_id`.
- **Life Area delete guard (`on delete restrict`):** `DeleteLifeAreaDialog` blocks deletion in the UI whenever `goalCount > 0`, and `mapLifeAreaError()` maps Postgres `23503` to plain English if a concurrent goal exists.
- **Local dates only:** `GoalsPage` computes `today` with `getTodayLocal(timezone)` and queries `habit_logs` for `[subtractDays(today, 6), today]`. Target dates are validated with `isLocalDate()` and formatted with `timeZone: "UTC"` so host timezones never shift the displayed day.
- **No raw error leakage & 4 UI states:** Every Supabase/network error passes through `mapLifeAreaError()` / `mapGoalError()` or generic SSR fallbacks; `/goals` covers loading (`loading.tsx` + mutation spinners), empty (Starter Areas CTA, per-area empty state, empty filter state), error (inline/SSR banners with Retry), and offline (`online`/`offline` listeners + network-error detection).
