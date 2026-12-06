# Dashboard Overview UI (`/`)

- **Category:** `frontend`
- **Last Updated:** 2026-12-06 — `M6.3` rolled out `ProgressRing` (`lg`/`sm`/`xs`), semantic `--success`/`--warning` tokens, overdue `CalendarClock` markers, and directional arrow micro-interactions across `ProgressOverview.tsx`.
- **Verified Against:** `Task M6.3`

## Purpose

Owns the authenticated Desktop Dashboard (`/`) that surfaces overdue and due-today tasks, today's scheduled and weekly-target habits, and three live progress overview cards (Life Areas & Goals, 7-Day Habit Consistency, and Active Projects). Single-click task completions and habit check-ins persist under RLS and immediately recompute all overview metrics client-side before `router.refresh()`.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(app)/page.tsx` | Server Component verifying the signed-in user and loading `user_settings`, `life_areas`, `goals`, `projects`, `tasks`, active `habits`, `habit_goals`, and `habit_logs` under RLS |
| `src/app/(app)/loading.tsx` | Skeleton loading state matching the Dashboard Today + 3-card Progress Overview layout |
| `src/components/dashboard/DashboardWorkspace.tsx` | Client container managing live `tasks` and `habitLogs` state, single-click RLS toggles, live progress recomputation, onboarding empty state, error Retry card, and offline detection |
| `src/components/dashboard/TodayPanel.tsx` | Today section displaying overdue + due-today tasks (quick complete via `buildQuickToggleUpdate`, with project badges linking to `/projects/[id]` and goal badges linking to `/goals/[id]`) and today's `fixed_days` + `weekly_target` habits (quick check-in via `habit_logs`) |
| `src/components/dashboard/ProgressOverview.tsx` | Three-card Desktop overview rendering Life Areas & Goals (`lg` + `xs` `ProgressRing`, goal links to `/goals/[id]`), 7-day habit consistency (`lg` + `xs` `ProgressRing` with semantic tones), and Active Projects (`sm` `ProgressRing`, overdue `CalendarClock`, directional arrows linking to `/projects/[id]` without nested links) |
| `src/lib/dashboard/dashboard-helpers.ts` | Pure grouping, filtering, sorting, and metric roll-up helpers (`selectDashboardTodayTasks`, `selectDashboardTodayHabits`, `computeOverallHabitConsistency7d`, `buildDashboardGoalOverview`, `buildDashboardActiveProjects`, `isDashboardEmpty`) |

## Entry Points

- `DashboardPage` (`src/app/(app)/page.tsx`) — Defense-in-depth `getUser()` check, computes local `today` via `getTodayLocal(timezone)` (fallback `"UTC"`) and `weekStartsOn` (fallback `1`), fetches user rows in parallel under RLS, and renders `<DashboardWorkspace />`.
- `DashboardWorkspace` (`src/components/dashboard/DashboardWorkspace.tsx`) — Interactive `/` client workspace performing validated browser Supabase mutations (`tasks` quick-toggle, `habit_logs` insert/delete) and propagating updates immediately to `ProgressOverview`.
- `selectDashboardTodayTasks`, `selectDashboardTodayHabits`, `computeOverallHabitConsistency7d`, `buildDashboardGoalOverview`, `buildDashboardActiveProjects`, `isDashboardEmpty` (`src/lib/dashboard/dashboard-helpers.ts`) — Pure Dashboard selectors and metric roll-ups.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Renders inside `AppShellLayout` and uses `ProgressRing`, `cn()`, and shared theme tokens.
  - [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — Uses `buildGoalProgressSummaries()`, `normalizeGoalRecord()`, `formatLocalDateDisplay()`, `EMPTY_GOAL_PROGRESS_SUMMARY`, and `normalizeHexColor()`.
  - [frontend/habits.md](habits.md) — Uses `computeHabitMetrics()`, `toHabitSchedule()`, `normalizeHabitRecord()`, `formatLongLocalDate()`, `habitLogToggleSchema`, `isDuplicateKeyError()`, and `mapHabitError()`.
  - [frontend/tasks-and-projects.md](tasks-and-projects.md) — Uses `computeProjectCompletionStats()`, `sortProjects()`, `normalizeProjectRecord()`, `normalizeTaskRecord()`, `buildQuickToggleUpdate()`, and `mapTaskError()`.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — `DashboardPage` imports `LOGIN_PATH` from `src/lib/auth/routes.ts`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — `DashboardPage` calls `createServerSupabaseClient()`; `DashboardWorkspace` calls `createBrowserSupabaseClient()`.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads `user_settings`, `life_areas`, `goals`, `projects`, `tasks`, `habits`, `habit_goals`, and `habit_logs`, and writes `tasks` and `habit_logs`, under RLS.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — Uses `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `compareDates`, and `getSevenDayConsistency`.
- **Key external packages / services:**
  - `lucide-react` — UI and status icons.

## Dependent Modules (What Uses This Module)

- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/dashboard/dashboard-helpers.test.ts` (7 tests) covers Today task/habit selection, recently completed overdue retention, 7-day consistency averaging, Life Area goal grouping, active project stats, and empty-workspace detection; `tests/architecture/server-only-boundary.test.ts` verifies all 3 `"use client"` components (`DashboardWorkspace`, `TodayPanel`, `ProgressOverview`) cannot reach server-only modules.

## Important Implementation Details & Invariants

- **Local dates only:** `DashboardPage` computes `today` once via `getTodayLocal(timezone)` and never uses `toISOString().slice(0, 10)`. Overdue and due-today buckets strictly use `compareDates(due_date, today)`.
- **Immediate metric propagation:** Toggling a task (`buildQuickToggleUpdate` preserving `completed_at` rules) or habit check-in (`habitLogToggleSchema` + idempotent `23505` handling) updates local client state first so `buildGoalProgressSummaries`, `computeOverallHabitConsistency7d`, and `buildDashboardActiveProjects` recalculate immediately before `router.refresh()`.
- **Overdue undo continuity:** Overdue tasks completed during the current session stay visible (checked off with strikethrough) in the Today panel via `recentlyCompletedTaskIds` so the user can undo immediately without the row disappearing abruptly.
- **4 UI states & safe error copy:** Covers loading (`loading.tsx` + per-row toggle spinners), empty (brand-new workspace onboarding with 4 direct CTAs to `/goals`, `/habits`, `/tasks`, `/projects`, plus per-card empty states), error (SSR Retry card, partial-load warning banner, and dismissible inline banners mapped via `mapTaskError`/`mapHabitError`), and offline (`online`/`offline` listeners disabling quick-toggles with a calm status banner).
