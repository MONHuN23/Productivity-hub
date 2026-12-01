# Calendar UI (`/calendar`)

- **Category:** `frontend`
- **Last Updated:** 2026-12-01 — Implemented the desktop month grid, selected-day panel, pure calendar helpers and all 4 UI states on `/calendar` in `M5.1`.
- **Verified Against:** `Task M5.1`

## Purpose

Owns the `/calendar` Desktop workspace: a month grid (honouring `user_settings.week_starts_on`) with per-day badges for due tasks and `fixed_days` habit check-ins, plus a right-hand panel for the selected day (tasks due, clickable `fixed_days` habits, weekly-target progress bars, quick-add task). All calendar days are `YYYY-MM-DD` strings handled by `src/lib/domain/dates.ts`; no `date-fns` is needed.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(app)/calendar/page.tsx` | Server Component: `getUser()`, then RLS reads of `user_settings`, due-dated `tasks`, `habits`, `habit_logs`, `goals`, `projects`; computes `today` with `getTodayLocal(timezone)` |
| `src/app/(app)/calendar/loading.tsx` | Skeleton loading state |
| `src/components/calendar/CalendarWorkspace.tsx` | Client orchestrator: month/selection state, banners (offline, error, success), task toggle, quick-add insert, habit check-in toggle, `TaskModal` host |
| `src/components/calendar/MonthGrid.tsx` | Accessible `role="grid"` month table with prev/next/Today controls, roving tab stop and arrow / Page Up / Page Down navigation |
| `src/components/calendar/SelectedDayPanel.tsx` | Selected-day tasks, habit checkboxes, weekly-target progress bars, quick-add form |
| `src/lib/calendar/calendar-helpers.ts` | Pure helpers: month keys, `buildMonthMatrix`, `groupTasksByDueDate`, `getFixedDayHabitsForDate`, `getWeeklyTargetProgress`, `buildDaySummaries`, `getHabitStartDate`, label formatters |

## Entry Points

- `CalendarPage` (`src/app/(app)/calendar/page.tsx`) — Fallbacks: timezone `UTC`, week start Monday; read errors become `loadError`, goal/project read errors a `secondaryWarning`.
- `buildMonthMatrix(monthKey, weekStartsOn)` — Rows of 7 consecutive `MonthCell`s covering the month (4–6 weeks).
- `getFixedDayHabitsForDate`, `getWeeklyTargetProgress`, `buildDaySummaries` — Per-day habit/task grouping used for badges and the panel.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Renders inside `AppShellLayout`; uses `cn()` and theme tokens.
  - [frontend/habits.md](habits.md) — Reuses `HabitRecord`/`HabitLogRecord`, `normalizeHabitRecord`, `formatHabitSchedule`, `formatLongLocalDate`, `habitLogToggleSchema`, `isDuplicateKeyError`, `mapHabitError`.
  - [frontend/tasks-and-projects.md](tasks-and-projects.md) — Reuses `TaskModal` (new optional `defaultDueDate` prop), `taskSchema`, `buildQuickToggleUpdate`, `mapTaskError`, and the task/goal/project normalizers and `sortTasks`.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — `LOGIN_PATH`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — `createServerSupabaseClient()` (page) and `createBrowserSupabaseClient()` (workspace).
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads `tasks`, `habits`, `habit_logs`, `goals`, `projects`, `user_settings`; writes `tasks` and `habit_logs`.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — `addDays`, `compareDates`, `eachDayOfRange`, `getTodayLocal`, `getWeekday`, `getWeekRange`, `getWeekStart`, `getOrderedWeekdays`, `isLocalDate`, `isValidTimeZone`.
- **Key external packages / services:** `zod` (via reused schemas), `lucide-react`.

## Dependent Modules (What Uses This Module)

- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/calendar/calendar-helpers.test.ts` (18 tests: Mon/Sun weeks, month edges, 4- and 6-week months, DST months and creation-instant mapping); the server-only boundary test now also covers the 3 calendar `"use client"` components.

## Important Implementation Details & Invariants

- **Local dates only:** grid, grouping and week ranges use string dates; a habit's creation date is mapped to the user's zone with `getTodayLocal(zone, instant)` so a `fixed_days` habit is never scheduled before the day it existed.
- **Habit rules:** only active `fixed_days` habits are clickable; a stray check-in on an unscheduled day stays visible so it can be undone; future-day check-ins are blocked. `weekly_target` habits show a progress bar for the selected date's week (distinct logged days, capped at 100 %) but are logged on `/habits`.
- **Idempotent check-ins:** insert omits `user_id` (DB default + RLS) and treats Postgres `23505` as already-done; delete matches `habit_id` + `completed_date`.
- **Quick add:** validated with `taskSchema` (status `todo`, priority `medium`, `due_date` = selected day) before insert; archived tasks are not shown.
- **Accessibility:** grid headers with full weekday names, day buttons with descriptive `aria-label`s (`aria-pressed`, `aria-current="date"`), single roving tab stop, `aria-live` month and day headings, native labelled checkboxes, progress bars with `aria-valuetext`. Touch targets follow the desktop-only (`≥ 1024px`) scope.
- **4 UI states:** `loading.tsx` skeleton and per-row spinners; empty-calendar card with links to `/tasks` and `/habits`; SSR error card with Retry plus inline error banners; offline banner, disabled writes and network-error mapping.
