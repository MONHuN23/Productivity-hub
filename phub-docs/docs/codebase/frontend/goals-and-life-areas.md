# Life Areas & Goals UI (`/goals`, `/goals/[id]`)

- **Category:** `frontend`
- **Last Updated:** 2026-12-06 — `M6.4` applied progressive disclosure to `GoalDetailWorkspace.tsx` (collapsing the 3 inline "Link existing…" forms behind header `+ Link existing` toggle buttons with `aria-expanded`/`aria-controls`, Escape/Close focus return, and calm empty notices) and simplified `GoalCard.tsx` / `GoalsWorkspace.tsx` by removing the footer `Auto`/`Manual` toggle and inline slider while keeping them on `/goals/[id]` and `GoalModal`.
- **Verified Against:** `Task M6.4`

## Purpose

Owns the `/goals` and `/goals/[id]` Desktop workspaces for organizing long-term goals by life area (`public.life_areas` and `public.goals`). Computes live automatic progress from linked tasks and projects (`getGoalProgress`), surfaces 7-day habit consistency (`getSevenDayConsistency`), provides RLS-backed CRUD with Zod validation and delete guards on `/goals`, and delivers a dedicated Goal Detail Hub on `/goals/[id]` for direct goal-side creation, linking, and non-destructive unlinking of projects, standalone tasks, and habits across loading, empty, error, and offline UI states.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(app)/goals/page.tsx` | Server Component loading `user_settings`, `life_areas`, `goals`, `projects`, `tasks`, `habits`, `habit_goals`, and 7-day `habit_logs` via `createServerSupabaseClient()` |
| `src/app/(app)/goals/loading.tsx` | Skeleton loading state for `/goals` |
| `src/app/(app)/goals/[id]/page.tsx` | Dynamic Server Component validating `isValidUuid(id)`, running 9 parallel RLS queries (`user_settings`, target `goal`, `life_areas`, `goals`, `projects`, `tasks`, `habits`, all user `habit_goals`, and `habit_logs` ordered `completed_date DESC`), and rendering `<GoalDetailWorkspace />` or `<GoalNotFoundView />` |
| `src/app/(app)/goals/[id]/loading.tsx` | Skeleton loading state for `/goals/[id]` |
| `src/components/goals/GoalsWorkspace.tsx` | Client Component orchestrating grouped Life Areas, status filters, starter areas button, reordering, and CRUD modals |
| `src/components/goals/GoalDetailWorkspace.tsx` | Client Goal Detail Hub rendering Option C dual-meter `ProgressRing` cards (deliverables vs. 7-day habit consistency), overdue `CalendarClock` markers, inline `Auto`/`Manual` controls, quick-add standalone task bar, linked Projects (`ProgressRing` + `Open project →`) / Standalone Tasks / Habits (`ProgressRing` weekly & 7-day rings) sections with collapsible `+ Link existing` toggle panels (`aria-expanded`/`aria-controls`, move-from-other-goal warning, empty-candidate notice, Escape/Close focus return), explicit Unlink actions, and CRUD modals |
| `src/components/goals/GoalCard.tsx` | Calmer goal card linking to `/goals/[id]` (title + "Open hub" directional arrow), displaying status badge, target date (with overdue `CalendarClock`), accessible `md` `ProgressRing` (`role="progressbar"`), mode summary (`Automatic progress` / `Manual override`), breakdown text, and Edit/Delete actions (progress mode switching lives on `/goals/[id]` and `GoalModal`) |
| `src/components/goals/GoalModal.tsx` | Accessible Create/Edit Goal dialog with Zod validation and `auto` vs. `manual` progress controls |
| `src/components/goals/DeleteGoalDialog.tsx` | Confirmation dialog explaining safe unlink (`set null`) and `habit_goals` link cleanup before deleting a goal |
| `src/components/life-areas/LifeAreaModal.tsx` | Accessible Create/Edit Life Area dialog with preset swatches, hex color picker, and `sort_order` input |
| `src/components/life-areas/DeleteLifeAreaDialog.tsx` | Delete guard dialog blocking deletion when goals exist and handling Postgres `23503` FK restrict cleanly |
| `src/components/ui/ModalDialog.tsx` | Shared accessible dialog primitive (`role="dialog"`, `aria-modal`, focus trap, Escape/backdrop close, focus restoration) |
| `src/lib/validation/life-areas.ts` | Zod `lifeAreaSchema`, `STARTER_LIFE_AREAS`, preset colors, and `mapLifeAreaError()` (`23503`, `23505`, offline) |
| `src/lib/validation/goals.ts` | Zod `goalSchema` & `goalProgressUpdateSchema`, normalizers, and `mapGoalError()` |
| `src/lib/goals/progress-summary.ts` | Pure mapping helper computing per-goal `GoalProgressSummary` via domain functions plus UTC-safe `formatLocalDateDisplay()` |
| `src/lib/goals/goal-detail-helpers.ts` | Pure Goal Detail Hub selectors partitioning linked projects, standalone tasks (excluding tasks in `linkedProjectIds` to prevent double counting), linked habits, and link-picker candidates |

## Entry Points

- `GoalsPage` (`src/app/(app)/goals/page.tsx`) — Verifies the signed-in user, computes `today` via `getTodayLocal(timezone)` (fallback `"UTC"`), queries user rows under RLS, builds progress summaries, and renders `<GoalsWorkspace />`.
- `GoalDetailPage` (`src/app/(app)/goals/[id]/page.tsx`) — Awaits `params`, validates `isValidUuid(id)` pre-query, loads the target goal and related user records across 9 parallel RLS queries, and renders `<GoalDetailWorkspace />` or zero-existence-oracle `<GoalNotFoundView />`.
- `GoalsWorkspace` (`src/components/goals/GoalsWorkspace.tsx`) — Interactive `/goals` client workspace performing validated browser Supabase mutations and refreshing server state via `router.refresh()`.
- `GoalDetailWorkspace` (`src/components/goals/GoalDetailWorkspace.tsx`) — Interactive `/goals/[id]` client hub managing goal progress controls plus goal-side creation, linking, unlinking, and toggling of projects, standalone tasks, and habits.
- `lifeAreaSchema`, `STARTER_LIFE_AREAS`, `mapLifeAreaError` (`src/lib/validation/life-areas.ts`) — Pure Life Area validation, starter seed definitions, and safe error copy.
- `goalSchema`, `goalProgressUpdateSchema`, `mapGoalError` (`src/lib/validation/goals.ts`) — Pure Goal validation and safe error copy.
- `buildGoalProgressSummaries`, `resolveEffectiveGoalPercent`, `formatLocalDateDisplay` (`src/lib/goals/progress-summary.ts`) — Pure wiring between DB rows and `src/lib/domain/*`.
- `src/lib/goals/goal-detail-helpers.ts` — Pure partitioning, double-count filtering, and link-picker selection helpers for `/goals/[id]`.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Renders inside `AppShellLayout`, uses `ProgressRing`, theme tokens, and `cn()` from `src/lib/utils.ts`.
  - [frontend/tasks-and-projects.md](tasks-and-projects.md) — `/goals/[id]` reuses `ProjectModal`, `DeleteProjectDialog`, `TaskModal`, `TaskRow`, `DeleteTaskDialog`, `isValidUuid`, `projectGoalLinkSchema`, `taskGoalLinkSchema`, `quickGoalTaskSchema`, `buildQuickToggleUpdate`, `mapProjectError`, `mapTaskError`, and `src/lib/projects/project-helpers.ts`.
  - [frontend/habits.md](habits.md) — `/goals/[id]` reuses `HabitModal`, `DeleteHabitDialog`, `habitGoalLinkSchema`, `habitLogToggleSchema`, `isDuplicateKeyError`, `mapHabitError`, `computeHabitMetrics`, and `normalizeHabitRecord`.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — `GoalsPage` and `GoalDetailPage` import `LOGIN_PATH` from `src/lib/auth/routes.ts`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — Server pages call `createServerSupabaseClient()`; workspace and modal components call `createBrowserSupabaseClient()`.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads/writes `life_areas`, `goals`, `projects`, `tasks`, `habits`, `habit_goals`, and `habit_logs`; reads `user_settings` under RLS.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — Uses `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `subtractDays`, `compareDates`, `getGoalProgress`, and `getSevenDayConsistency`.
- **Key external packages / services:**
  - `zod` — Client-side validation matching PostgreSQL CHECK constraints before every mutation.
  - `lucide-react` — UI and status icons.

## Dependent Modules (What Uses This Module)

- [frontend/app-shell.md](app-shell.md) — `ProgressRing` (`src/components/ui/ProgressRing.tsx`) uses `normalizeHexColor()` from `src/lib/validation/life-areas.ts`.
- [frontend/habits.md](habits.md) — `HabitModal` and `DeleteHabitDialog` reuse `ModalDialog`; `/habits` uses `normalizeGoalStatus` (`src/lib/validation/goals.ts`) and `isLikelyNetworkFailure` / `MappedCrudError` (`src/lib/validation/life-areas.ts`), and `HabitCard` links linked-goal pills to `/goals/[id]`.
- [frontend/tasks-and-projects.md](tasks-and-projects.md) — `TaskModal`, `DeleteTaskDialog`, `ProjectModal`, and `DeleteProjectDialog` reuse `ModalDialog`; `/tasks`, `/projects`, and `/projects/[id]` reuse `formatLocalDateDisplay`, `normalizeGoalStatus`, `normalizeHexColor`, and `isLikelyNetworkFailure` / `MappedCrudError`, and link goal badges to `/goals/[id]`.
- [frontend/document-sync-ui.md](document-sync-ui.md) — `SyncReviewModal` reuses `ModalDialog` and `formatLocalDateDisplay`.
- [frontend/dashboard.md](dashboard.md) — `/` (`DashboardPage`, `DashboardWorkspace`, `TodayPanel`, `ProgressOverview`, `dashboard-helpers.ts`) reuses `buildGoalProgressSummaries`, `normalizeGoalRecord`, `formatLocalDateDisplay`, `EMPTY_GOAL_PROGRESS_SUMMARY`, and `normalizeHexColor`, and links directly to `/goals/[id]`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/validation/{life-areas,goals}.test.ts` and `tests/lib/goals/{progress-summary,goal-detail-helpers}.test.ts` test validation, error mapping, progress wiring, and Goal Detail Hub partitioning; `tests/architecture/server-only-boundary.test.ts` verifies `"use client"` components cannot reach server-only modules.

## Important Implementation Details & Invariants

- **Exact DB CHECK alignment:** `goals.status` strictly uses `active | completed | archived` (matching `20261129205651_initial_schema.sql`), `goals.title` is 1–200 chars, `life_areas.name` is 1–80 chars, and `manual_progress` is integer `0..100` (required when `progress_mode === "manual"`).
- **RLS-owned `user_id`:** Client inserts/updates omit `user_id`, relying on PostgreSQL `default auth.uid()` and RLS `(select auth.uid()) = user_id`.
- **Route UUID validation & zero existence oracle (`/goals/[id]`):** `GoalDetailPage` validates `isValidUuid(id)` before querying PostgreSQL (avoiding `22P02` errors on malformed slugs) and renders the same generic `<GoalNotFoundView />` for invalid, missing, or other-user goal IDs.
- **9 parallel RLS queries & full `habit_goals` preservation:** `GoalDetailPage` loads all user `habit_goals` (so editing a linked habit from `/goals/[id]` preserves links to other goals) and fetches `habit_logs` ordered `completed_date DESC` for accurate streaks and 7-day consistency.
- **Option C dual-meter progress & double-count guard:** `GoalDetailWorkspace` presents deliverable progress (`getGoalProgress`) separately from 7-day habit consistency (`getSevenDayConsistency`). Tasks whose `project_id` is in `linkedProjectIds` are excluded from the Standalone Tasks section and quick-link picker so project tasks roll up only once through their parent project.
- **Safe goal-side linking & non-destructive unlink:** Reassigning a project or task currently linked to another goal surfaces a move-from-other-goal warning before updating `goal_id`, and all project, task, and habit Unlink actions are explicitly labeled and non-destructive (detaching from this goal without deleting the underlying record).
- **Life Area delete guard (`on delete restrict`):** `DeleteLifeAreaDialog` blocks deletion in the UI whenever `goalCount > 0`, and `mapLifeAreaError()` maps Postgres `23503` to plain English if a concurrent goal exists.
- **Local dates only:** `GoalsPage` and `GoalDetailPage` compute `today` with `getTodayLocal(timezone)`. Target dates are validated with `isLocalDate()` and formatted with `timeZone: "UTC"` so host timezones never shift the displayed day.
- **No raw error leakage & 4 UI states:** Every Supabase/network error passes through `mapLifeAreaError()` / `mapGoalError()` (or reused task/project/habit mappers) or generic SSR fallbacks; `/goals` and `/goals/[id]` cover loading (`loading.tsx` + mutation spinners), empty states, error (inline/SSR banners with Retry), and offline (`online`/`offline` listeners + network-error detection).
