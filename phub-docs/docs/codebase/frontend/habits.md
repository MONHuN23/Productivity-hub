# Habits UI & Daily Check-In (`/habits`)

- **Category:** `frontend`
- **Last Updated:** 2026-12-06 — `M6.3` upgraded `HabitCard.tsx` with `ProgressRing` (`md` weekly target ring + `sm` 7-day consistency ring) and directional `ChevronRight` micro-interactions on linked goal pills.
- **Verified Against:** `Task M6.3`

## Purpose

Owns the `/habits` Desktop workspace for building and tracking daily and weekly-target routines (`public.habits`, `public.habit_goals`, and `public.habit_logs`). Supports multi-goal linking, single-click today check-ins using the user's local calendar date (`getTodayLocal`), live streak and weekly counter recalculation via pure domain functions, archive/restore/delete flows, and loading, empty, error, and offline UI states.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(app)/habits/page.tsx` | Server Component loading `user_settings`, `habits`, `habit_goals`, `habit_logs`, `goals`, and `life_areas` via `createServerSupabaseClient()` |
| `src/app/(app)/habits/loading.tsx` | Skeleton loading state for `/habits` |
| `src/components/habits/HabitsWorkspace.tsx` | Client Component orchestrating active/archived views, schedule & goal filters, today check-in toggles, archive/restore, and modals |
| `src/components/habits/HabitCard.tsx` | Habit card displaying single-click today check-in toggle, schedule/rest-day badges, live streak badge, `md` weekly-target `ProgressRing` + `sm` 7-day consistency `ProgressRing`, and linked goal pills with directional `ChevronRight` linking directly to `/goals/[id]` |
| `src/components/habits/HabitModal.tsx` | Accessible Create/Edit Habit dialog with `fixed_days` / `weekly_target` schedule controls, Life-Area-grouped multi-goal checkboxes, and safe M:N link syncing |
| `src/components/habits/DeleteHabitDialog.tsx` | Confirmation dialog explaining permanent deletion of habit, goal links, and check-in history before deleting |
| `src/lib/validation/habits.ts` | Zod `habitSchema` (discriminated union matching DB CHECKs), `habitLogToggleSchema`, `habitGoalLinkSchema`, `isDuplicateKeyError()`, and `mapHabitError()` |
| `src/lib/habits/sync-helpers.ts` | Pure M:N link differ (`diffHabitGoalLinks`) and insert-first safe sync helper (`syncHabitGoalLinks`) with partial-failure reconciliation |
| `src/lib/habits/habit-metrics.ts` | Pure wiring between DB rows and `src/lib/domain/{dates,habit-streaks}` (`computeHabitMetrics`, `formatHabitSchedule`, `normalizeHabitRecord`, `formatLongLocalDate`) |

## Entry Points

- `HabitsPage` (`src/app/(app)/habits/page.tsx`) — Verifies the signed-in user, computes `today` via `getTodayLocal(timezone)` (fallback `"UTC"`) and `weekStartsOn` (fallback `1`), queries user rows under RLS, and renders `<HabitsWorkspace />`.
- `HabitsWorkspace` (`src/components/habits/HabitsWorkspace.tsx`) — Interactive `/habits` client workspace performing validated browser Supabase mutations and refreshing server state via `router.refresh()`.
- `habitSchema`, `habitLogToggleSchema`, `habitGoalLinkSchema`, `mapHabitError` (`src/lib/validation/habits.ts`) — Pure Habit validation, goal-link validation, and safe error copy.
- `diffHabitGoalLinks`, `syncHabitGoalLinks` (`src/lib/habits/sync-helpers.ts`) — Pure M:N `habit_goals` diffing and insert-then-delete recovery flow.
- `computeHabitMetrics`, `formatHabitSchedule`, `formatLongLocalDate` (`src/lib/habits/habit-metrics.ts`) — Live streak, weekly counter, and UTC-safe date formatting.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Renders inside `AppShellLayout`, uses `ProgressRing`, theme tokens, and `cn()` from `src/lib/utils.ts`.
  - [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — Reuses `ModalDialog` (`src/components/ui/ModalDialog.tsx`), `normalizeGoalStatus` (`src/lib/validation/goals.ts`), and `isLikelyNetworkFailure` / `MappedCrudError` (`src/lib/validation/life-areas.ts`).
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — `HabitsPage` imports `LOGIN_PATH` from `src/lib/auth/routes.ts`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — `HabitsPage` calls `createServerSupabaseClient()`; `HabitsWorkspace`, `HabitModal`, and `DeleteHabitDialog` call `createBrowserSupabaseClient()`.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads/writes `habits`, `habit_goals`, and `habit_logs`; reads `user_settings`, `goals`, and `life_areas` under RLS.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — Uses `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `compareDates`, `getOrderedWeekdays`, `getWeekday`, `getWeekRange`, `getHabitStreak`, and `getSevenDayConsistency`.
- **Key external packages / services:**
  - `zod` — Client-side validation matching PostgreSQL CHECK constraints before every mutation.
  - `lucide-react` — UI and status icons.

## Dependent Modules (What Uses This Module)

- [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — `/goals/[id]` (`GoalDetailPage`, `GoalDetailWorkspace`, `goal-detail-helpers.ts`) reuses `HabitModal`, `DeleteHabitDialog`, `habitGoalLinkSchema`, `habitLogToggleSchema`, `isDuplicateKeyError`, `mapHabitError`, `computeHabitMetrics`, and `normalizeHabitRecord`.
- [frontend/calendar.md](calendar.md) — `/calendar` reuses `HabitRecord`/`HabitLogRecord`, `normalizeHabitRecord`, `formatHabitSchedule`, `formatLongLocalDate`, `habitLogToggleSchema`, `isDuplicateKeyError`, and `mapHabitError` for date-based check-ins.
- [frontend/dashboard.md](dashboard.md) — `/` (`DashboardPage`, `DashboardWorkspace`, `dashboard-helpers.ts`) reuses `computeHabitMetrics`, `toHabitSchedule`, `normalizeHabitRecord`, `formatLongLocalDate`, `habitLogToggleSchema`, `isDuplicateKeyError`, and `mapHabitError`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/validation/habits.test.ts`, `tests/lib/habits/sync-helpers.test.ts`, and `tests/lib/habits/habit-metrics.test.ts` test validation, M:N sync recovery, and streak/weekly metrics; `tests/architecture/server-only-boundary.test.ts` verifies all 4 `"use client"` components cannot reach server-only modules.

## Important Implementation Details & Invariants

- **Exact DB CHECK alignment:** `habitSchema` enforces `title` 1–200 chars, `schedule_type` (`fixed_days | weekly_target`), non-empty deduplicated sorted `days_of_week` (`0..6`, `0 = Sunday`) with `target_per_week: null` for `fixed_days`, and integer `target_per_week` `1..7` with `days_of_week: null` for `weekly_target`.
- **Safe M:N `habit_goals` updates:** `syncHabitGoalLinks` computes minimal `toAdd`/`toRemove` diffs and runs inserts **before** deletes so existing links are never wiped on insert failure. On partial failure (e.g., insert succeeds, delete fails), it returns exact `reconciledGoalIds` matching persisted DB state so UI state never drifts; on create, if linking fails after habit insert, the created habit is surfaced immediately with a recovery banner to prevent duplicate creation.
- **Idempotent local-date check-ins:** Daily toggles write/delete `{ habit_id, completed_date: today }` (computed with `getTodayLocal(timezone)` and omitting `user_id` so Postgres `default auth.uid()` + RLS own isolation), guard per-habit against double clicks, and treat Postgres `23505` unique conflicts idempotently.
- **No raw error leakage & 4 UI states:** Every Supabase/network error maps through `mapHabitError()` or generic SSR fallbacks; `/habits` covers loading (`loading.tsx` + per-card/modal spinners), empty (first habit, archived empty, filtered empty with Clear filters), error (SSR Retry + inline banners), and offline (`online`/`offline` listeners + network-error detection).
