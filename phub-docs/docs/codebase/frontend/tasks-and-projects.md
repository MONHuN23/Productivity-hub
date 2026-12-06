# Tasks & Projects UI (`/tasks`, `/projects`, `/projects/[id]`)

- **Category:** `frontend`
- **Last Updated:** 2026-12-06 — `M6.1` Project Detail & Tasks UX Overhaul: added `status: "open"` filter support, `isOpenTaskStatus()`, `splitTasksByCompletion()`, and `groupTasksByProject()` in `project-helpers.ts`; updated `/projects/[id]` with `Goals › [Goal] › [Project]` breadcrumb (or `Projects › [Project]` fallback), 2-row Quick-add bar with visible labels, and collapsed-by-default `Completed (N)` / `Archived (N)` disclosures; updated `/tasks` to default to `Open`, group project tasks into collapsible project accordions with sibling `Open project` links, separate `Standalone Tasks`, quiet down `TaskRow` into calm inline metadata + subtle clickable context chips, and match `tasks/loading.tsx` to the grouped layout.
- **Verified Against:** `Task M6.1`

## Purpose

Owns the `/tasks`, `/projects`, and `/projects/[id]` Desktop workspaces backed by `public.tasks` and `public.projects` under RLS. Supports standalone, goal-linked, and project-linked task CRUD with single-click completion toggles (`completed_at` management), multi-filter views, project completion progress bars (`getProjectCompletion`), milestone-grouped task management with inline quick-add, and hosting the M4.2 Document Sync panel on `/projects/[id]`.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(app)/tasks/page.tsx` | Server Component loading `user_settings`, `tasks`, `goals`, and `projects` under RLS and computing `today` via `getTodayLocal(timezone)` |
| `src/app/(app)/tasks/loading.tsx` | Skeleton loading state for `/tasks` mirroring the filter bar, collapsible project accordions, and standalone tasks section |
| `src/components/tasks/TasksWorkspace.tsx` | Client workspace defaulting to the `Open` status filter (`todo` + `in_progress`), with status/priority/goal/project filters, collapsible Project accordions (expand button + sibling `Open project` `<Link>`, expand/collapse all), a separate `Standalone Tasks` section, quick status toggle (`completed_at`), and task CRUD modals |
| `src/components/tasks/TaskRow.tsx` | Reusable task row displaying quick toggle, calm inline status/priority/due-date/milestone metadata, up to 2 subtle clickable Goal (`/goals/[id]`, gated by optional `showGoalLink`) and Project (`/projects/[id]`, gated by optional `showProjectLink`) context chips, optional non-destructive `onUnlink` action, and edit/delete actions |
| `src/components/tasks/TaskModal.tsx` | Accessible Create/Edit Task dialog reusing `ModalDialog` with Zod validation, optional goal/project links, and milestone suggestions |
| `src/components/tasks/DeleteTaskDialog.tsx` | Confirmation dialog (*Delete Task*) removing a task under RLS |
| `src/app/(app)/projects/page.tsx` | Server Component loading `user_settings`, `projects`, project-linked `tasks`, `goals`, and `life_areas` under RLS |
| `src/app/(app)/projects/loading.tsx` | Skeleton loading state for `/projects` |
| `src/components/projects/ProjectsWorkspace.tsx` | Client workspace with status, life area, and goal filters, project cards, and CRUD modals |
| `src/components/projects/ProjectCard.tsx` | Project card linking to `/projects/[id]` (and linked goal badge to `/goals/[id]`) with status, life area, goal, target date, and accessible completion progress bar |
| `src/components/projects/ProjectModal.tsx` | Accessible Create/Edit Project dialog reusing `ModalDialog` with Zod validation and optional goal/life-area links (plus optional `defaultGoalId`/`defaultLifeAreaId` create-mode defaults) |
| `src/components/projects/DeleteProjectDialog.tsx` | Confirmation dialog (*Delete Project*) explaining `tasks.project_id` set-null unlink and `project_documents` cascade delete |
| `src/app/(app)/projects/[id]/page.tsx` | Dynamic Server Component validating `id` UUID, loading the project, its tasks, goals, projects, life areas, and `timezone`, or rendering a safe not-found state |
| `src/app/(app)/projects/[id]/loading.tsx` | Skeleton loading state for `/projects/[id]` |
| `src/components/projects/ProjectDetailWorkspace.tsx` | Client hub displaying `Goals › [Goal] › [Project]` breadcrumb (or `Projects › [Project]` fallback), project completion bar, linked goal badge (`/goals/[id]`), 2-row inline quick-add task bar with visible labels, open milestone-grouped task sections (+ `Ungrouped`), collapsed-by-default `Completed (N)` and `Archived (N)` disclosure sections, and `DocumentSyncPanel` |
| `src/lib/validation/tasks.ts` | Zod `taskSchema`, `quickProjectTaskSchema`, `quickGoalTaskSchema`, & `taskGoalLinkSchema`, status/priority normalizers, `resolveTaskCompletedAt()`, `buildQuickToggleUpdate()`, and `mapTaskError()` |
| `src/lib/validation/projects.ts` | Zod `projectSchema` & `projectGoalLinkSchema`, `isValidUuid()`, `optionalUuidSchema`, `normalizeProjectStatus()`, and `mapProjectError()` |
| `src/lib/projects/project-helpers.ts` | Pure row normalizers, `isOpenTaskStatus()`, `sortTasks()`, `sortProjects()`, `filterTasks()` (incl. `status: "open"`), `splitTasksByCompletion()`, `groupTasksByProject()`, `computeProjectCompletionStats()`, `buildProjectCompletionMap()`, `groupTasksByMilestone()`, and `extractMilestoneLabels()` |

## Entry Points

- `TasksPage` (`src/app/(app)/tasks/page.tsx`) — Verifies the signed-in user, computes local `today`, fetches tasks and link options, and renders `<TasksWorkspace />`.
- `ProjectsPage` (`src/app/(app)/projects/page.tsx`) — Verifies the signed-in user, computes local `today` and per-project completion stats, and renders `<ProjectsWorkspace />`.
- `ProjectDetailPage` (`src/app/(app)/projects/[id]/page.tsx`) — Awaits `params`, validates `isValidUuid(id)`, loads the project and its tasks under RLS, and renders `<ProjectDetailWorkspace />` or a clean not-found card.
- `taskSchema`, `quickProjectTaskSchema`, `quickGoalTaskSchema`, `taskGoalLinkSchema`, `resolveTaskCompletedAt`, `buildQuickToggleUpdate`, `mapTaskError` (`src/lib/validation/tasks.ts`) — Pure task validation, goal-link/quick-add validation, completion timestamp transitions, and safe error mapping.
- `projectSchema`, `projectGoalLinkSchema`, `isValidUuid`, `mapProjectError` (`src/lib/validation/projects.ts`) — Pure project validation, goal-link validation, route UUID guard, and safe error mapping.
- `computeProjectCompletionStats`, `buildProjectCompletionMap`, `groupTasksByMilestone`, `groupTasksByProject`, `splitTasksByCompletion`, `filterTasks`, `isOpenTaskStatus` (`src/lib/projects/project-helpers.ts`) — Pure wiring between DB rows and `getProjectCompletion`, plus completion partitioning and project/standalone grouping.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Renders inside `AppShellLayout` and uses `cn()` and shared theme tokens.
  - [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — Reuses `ModalDialog`, `formatLocalDateDisplay()`, `normalizeGoalStatus()`, `normalizeHexColor()`, and `isLikelyNetworkFailure()` / `MappedCrudError`.
  - [frontend/document-sync-ui.md](document-sync-ui.md) — `ProjectDetailWorkspace` mounts `DocumentSyncPanel` in the right column of `/projects/[id]` and refreshes project tasks when a sync apply succeeds or partially applies.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — All three Server Component pages import `LOGIN_PATH` from `src/lib/auth/routes.ts`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — Server pages call `createServerSupabaseClient()`; workspaces and dialogs call `createBrowserSupabaseClient()`.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads/writes `tasks` and `projects` and reads `user_settings`, `goals`, and `life_areas` under RLS.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — Calls `getTodayLocal`, `isValidTimeZone`, `isLocalDate`, `compareDates`, and `getProjectCompletion`.
- **Key external packages / services:**
  - `zod` — Client-side validation matching PostgreSQL CHECK constraints prior to mutations.
  - `lucide-react` — UI, status, priority, and milestone icons.

## Dependent Modules (What Uses This Module)

- [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — `/goals/[id]` (`GoalDetailPage`, `GoalDetailWorkspace`, `goal-detail-helpers.ts`) reuses `ProjectModal`, `DeleteProjectDialog`, `TaskModal`, `TaskRow`, `DeleteTaskDialog`, `isValidUuid`, `projectGoalLinkSchema`, `taskGoalLinkSchema`, `quickGoalTaskSchema`, `buildQuickToggleUpdate`, `mapProjectError`, `mapTaskError`, and `src/lib/projects/project-helpers.ts`.
- [frontend/calendar.md](calendar.md) — `/calendar` reuses `TaskModal` (optional `defaultDueDate` prop added in `M5.1`), `taskSchema`, `buildQuickToggleUpdate`, `mapTaskError`, `sortTasks`, and the task/goal/project normalizers.
- [frontend/dashboard.md](dashboard.md) — `/` (`DashboardPage`, `DashboardWorkspace`, `dashboard-helpers.ts`) reuses `computeProjectCompletionStats`, `sortProjects`, `normalizeProjectRecord`, `normalizeTaskRecord`, `buildQuickToggleUpdate`, and `mapTaskError`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/validation/{tasks,projects}.test.ts` and `tests/lib/projects/project-helpers.test.ts` test validation, `completed_at` toggle rules, milestone grouping, and goal roll-up consistency; `tests/architecture/server-only-boundary.test.ts` verifies all 9 `"use client"` components cannot reach server-only modules.

## Important Implementation Details & Invariants

- **Exact DB CHECK alignment:** `tasks.status` is `todo | in_progress | done | archived` (title 1–300 chars), `tasks.priority` is `low | medium | high`, and `projects.status` is `active | completed | archived` (title 1–200 chars). Client mutations omit `user_id` (relying on PostgreSQL `default auth.uid()` and RLS).
- **`completed_at` lifecycle:** Toggling or saving a task as `done` preserves an existing `completed_at` timestamp or writes `new Date().toISOString()`; switching to any non-`done` status clears `completed_at` to `null`. Calendar dates (`due_date`, `target_date`, `today`) never use `toISOString().slice(0, 10)` and strictly use `src/lib/domain/dates.ts`.
- **Route UUID validation & zero existence oracle:** `ProjectDetailPage` validates `isValidUuid(id)` before querying PostgreSQL (avoiding `22P02` errors on malformed slugs) and renders the same generic not-found view for missing or other-user project IDs.
- **Milestone grouping & Goal roll-up consistency:** `groupTasksByMilestone()` trims `milestone_label`, sorts named milestones naturally (`numeric: true`), places blank/`null` tasks in a trailing `Ungrouped` section, and excludes `archived` tasks from progress percentages in alignment with `getProjectCompletion()`. Tasks linked to a project roll up into any linked goal's `auto` progress through the project without double counting.
- **4 UI states & safe error copy:** All three routes provide `loading.tsx` skeletons + mutation spinners, empty and filtered-empty CTAs, SSR/inline error banners with Retry, and `online`/`offline` listeners + network-error detection via `mapTaskError()` / `mapProjectError()` without exposing raw DB errors.
