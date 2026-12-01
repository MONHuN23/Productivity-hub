# Dates, Habit Streaks & Goal Progress

- **Category:** `domain`
- **Last Updated:** 2026-12-01 — Added `frontend/calendar.md` (`M5.1`) as a dependent caller (module code unchanged).
- **Verified Against:** `Task M1.2`

## Purpose

Pure TypeScript logic for calendar dates, habit streaks and progress percentages. It owns every rule about "which day is it", "is the streak alive" and "how far along is this goal", so UI and server code only fetch rows, map them to these plain inputs and render the result. No DB, Supabase, React or Next.js imports (Core Invariant 3).

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/lib/domain/dates.ts` | `YYYY-MM-DD` validation, arithmetic, weekdays, weeks; `getTodayLocal` (the only zone-aware function) |
| `src/lib/domain/habit-streaks.ts` | `fixed_days` / `weekly_target` streaks and 7-day consistency |
| `src/lib/domain/goal-progress.ts` | Project completion % and goal `auto` / `manual` progress |

## Entry Points

- `getTodayLocal(timeZone, now?)` (`dates.ts`) — today in an IANA zone as `YYYY-MM-DD`; `now` is injectable for tests; throws `RangeError` on an unknown zone.
- `isLocalDate`, `isValidTimeZone` (`dates.ts`) — boolean validators for boundary code (Zod `refine`).
- `addDays`, `subtractDays`, `differenceInDays(to, from)`, `compareDates` (-1/0/1, sort comparator), `eachDayOfRange(start, end)` (`dates.ts`).
- `getWeekday` (0 = Sunday), `getOrderedWeekdays(weekStartsOn)`, `getWeekStart`, `getWeekRange` → `{ start, end }` inclusive (`dates.ts`).
- `getFixedDaysStreak({ daysOfWeek, logs, today })` → `{ streak, todayScheduled, todayLogged }` (`habit-streaks.ts`).
- `getWeeklyTargetStreak({ targetPerWeek, logs, today, weekStartsOn })` → `{ currentWeek, currentWeekCount, target, currentWeekMet, completedPastWeeks, streak }` (`habit-streaks.ts`).
- `getHabitStreak(schedule, logs, today, weekStartsOn)` — dispatches on the `HabitSchedule` union; result is tagged by `scheduleType` (`habit-streaks.ts`).
- `getSevenDayConsistency(schedule, logs, today)` → `{ percent: number | null, completed, possible }` (`habit-streaks.ts`).
- `getProjectCompletion({ status, tasks })` and `getGoalProgress({ progressMode, manualProgress, tasks, projects })` → 0–100 integers (`goal-progress.ts`).

## Dependencies (What This Module Uses)

- **Internal modules:** None (`habit-streaks.ts` imports `dates.ts` inside this module).
- **Key external packages / services:**
  - `@date-fns/tz` — `TZDate.tz(zone, instant)` in `getTodayLocal` only.

## Dependent Modules (What Uses This Module)

- [backend/document-sync-api.md](../backend/document-sync-api.md) — `/analyze` calls `getTodayLocal` for the prompt date; `loadUserSettings` uses `isValidTimeZone` to fall back to `UTC`.
- [frontend/calendar.md](../frontend/calendar.md) — `/calendar` (`calendar-helpers.ts`, `MonthGrid.tsx`, `CalendarWorkspace.tsx`, `page.tsx`) calls `addDays`, `compareDates`, `eachDayOfRange`, `getTodayLocal`, `getWeekday`, `getWeekRange`, `getWeekStart`, `getOrderedWeekdays`, `isLocalDate`, and `isValidTimeZone`.
- [frontend/goals-and-life-areas.md](../frontend/goals-and-life-areas.md) — `/goals` (`page.tsx`, `GoalCard.tsx`, `src/lib/validation/goals.ts`, `src/lib/goals/progress-summary.ts`) calls `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `subtractDays`, `compareDates`, `getGoalProgress`, and `getSevenDayConsistency`.
- [frontend/habits.md](../frontend/habits.md) — `/habits` (`page.tsx`, `HabitModal.tsx`, `src/lib/validation/habits.ts`, `src/lib/habits/habit-metrics.ts`) calls `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `compareDates`, `getOrderedWeekdays`, `getWeekday`, `getWeekRange`, `getHabitStreak`, and `getSevenDayConsistency`.
- [frontend/tasks-and-projects.md](../frontend/tasks-and-projects.md) — `/tasks`, `/projects`, and `/projects/[id]` (`page.tsx`, `TaskRow.tsx`, `ProjectCard.tsx`, `ProjectDetailWorkspace.tsx`, `src/lib/validation/{tasks,projects}.ts`, `src/lib/projects/project-helpers.ts`) call `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `compareDates`, and `getProjectCompletion`.
- [frontend/document-sync-ui.md](../frontend/document-sync-ui.md) — `SyncReviewModal` calls `isLocalDate` before formatting proposal due-date badges.
- [frontend/dashboard.md](../frontend/dashboard.md) — `/` (`DashboardPage`, `TodayPanel`, `ProgressOverview`, `dashboard-helpers.ts`) calls `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `compareDates`, and `getSevenDayConsistency`.
- [domain/document-parsers-patcher.md](document-parsers-patcher.md) — `buildProgressSummary` (`markdown-patcher.ts`) calls `getTodayLocal(timeZone, instant)` for the summary dates.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/domain/*` focused tests, `tests/unit/domain.test.ts` exhaustive suite (44 tests), and the `tests/architecture/domain-purity.test.ts` import guard.

## Important Implementation Details & Invariants

- **Dates are strings.** Arithmetic converts `YYYY-MM-DD` to a day number (days since 1970-01-01, UTC components only) and back, so host zone and DST can never drop or repeat a day. Never use `new Date("YYYY-MM-DD")` or `toISOString().slice(0, 10)` for calendar dates.
- **Malformed input throws `RangeError`** (bad format, overflow like `2026-02-30`, non-integer day offsets, `targetPerWeek` outside 1–7). These are contract violations; DB rows already satisfy them.
- **Input contract** (from [database/schema-and-rls.md](../database/schema-and-rls.md) CHECKs, mapped by the caller): `days_of_week` 0 = Sunday; `week_starts_on` 0 | 1; `target_per_week` 1–7; task status `todo | in_progress | done | archived`; project status `active | completed | archived`; `manual_progress` 0–100 or null. Inputs are plain objects, not DB row types.
- **Edge-case rules confirmed by the user (2026-11-29):**
  - Logs are deduplicated; logs dated after `today` are ignored.
  - `fixed_days`: only scheduled days count. A log on an unscheduled day neither adds to nor breaks the streak. `weekly_target`: a log on any day counts for its week.
  - Mid-day grace: a scheduled, not-yet-logged `today` is skipped, so the streak runs through the previous scheduled day.
  - `weekly_target` `streak` = consecutive past weeks that met the target + 1 if the current week already met it; an unfinished current week never breaks it. `currentWeekCount` can exceed the target.
  - 7-day consistency window = `today - 6 … today`. `fixed_days`: logged scheduled days / scheduled days, with a pending today left out of the denominator; `percent` is `null` when there is no scheduled day to measure. `weekly_target`: distinct logged days / `targetPerWeek`, capped at 100.
  - Project %: `completed` status → 100; otherwise done / non-archived tasks; no countable tasks → 0.
  - Goal `auto`: average of direct non-archived tasks (done 100, else 0) and non-archived linked projects' %. A direct task whose `projectId` is one of the passed projects (archived included) counts only through that project. Nothing to average → 0. Goal status does not change the value.
  - Goal `manual`: `manualProgress`, clamped to 0–100; null → 0.
  - Percentages are rounded once at the end (goal averages use unrounded project values).
- **Caller duties:** pass only non-archived habits; pass the goal's own tasks (`goal_id`) and its projects (`goal_id`) each with their tasks; compute `today` once per request with `getTodayLocal(user_settings.timezone)`.
- The exhaustive suite (IANA/fractional zones, DST transitions, Mon/Sun weeks, streak matrix, 7-day consistency, goal/project cases) lives in `tests/unit/domain.test.ts` (`M1.2`).
