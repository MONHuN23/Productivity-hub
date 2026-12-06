# ProductivityHub — Codebase Documentation Index

- **Last Updated:** 2026-12-06 — Merged `m0/foundation` (`M6.2` multi-document synthesis) with `M6.1`/`M6.3`/`M6.4` (`frontend/{app-shell,calendar,dashboard,goals-and-life-areas,habits,tasks-and-projects,document-sync-ui}`, `backend/document-sync-api`, `integrations/ai-document-analysis`, `database/schema-and-rls`, `testing/vitest-pipeline`); `19` active module docs.
- **Codebase State:** `M6.4` Natural Flow Polish (`frontend/{app-shell,goals-and-life-areas}`), `M6.3` Calendar Redesign & Circular Progress Visuals (`frontend/{app-shell,calendar,dashboard,goals-and-life-areas,habits,tasks-and-projects}`, `testing/vitest-pipeline`), `M6.2` multi-document synthesis (`mode=synthesis` on `/api/documents/{analyze,apply}`, `src/lib/ai/synthesize-documents.ts`, `SynthesisReviewModal`, `projects.description` via migration `20261206104800`), `M6.1` Project Detail & Tasks UX Overhaul (`frontend/{app-shell,tasks-and-projects}`, `testing/vitest-pipeline`), `M5.5` Goal Detail Hub (`/goals/[id]`) & goal-side linking UI (updating `frontend/{goals-and-life-areas,tasks-and-projects,habits,dashboard}`), `M5.3` security verification scripts (`scripts/rls-two-account-check.mjs`, `scripts/audit-client-bundle.mjs`), `M5.2` Dashboard Overview (`/`), `M5.1` desktop `/calendar` (month grid, selected-day panel), and `M4.2` Project Documents Panel & Diff Review Modal UI on `/projects/[id]` (calling the `M4.1` document sync API routes `/api/documents/analyze`, `/apply`, `/[id]/export`) on top of `M3.5` offline document-pipeline unit test suites, `M3.4` server-only AI provider & Stage 0→3 document-analysis orchestrator, `M3.3` 3-way reconciliation engine, `M3.2` document parsers & safe Markdown patcher, `M2.3` Tasks (`/tasks`) & Projects (`/projects`, `/projects/[id]` milestone hub), `M2.2` Habits (`/habits`), `M2.1` Life Areas & Goals (`/goals`), `M1.1`/`M1.2` pure domain logic & unit tests, `M0.5` auth/shell/settings, `M0.4` auth proxy/clients, `M0.3` schema, and `M0.1` scaffold (`19` active module docs). Module docs are created only when real source code for that module is implemented.
- **Template & Rules:** [TEMPLATE.md](TEMPLATE.md) · [MAINTENANCE.md](MAINTENANCE.md)

---

## §1 How AI Agents Use This Index

Start here before searching or reading source files:
1. Find the relevant module(s) in **§3 Active Module Registry**.
2. Check **§4 Dependency Map** to see upstream dependencies and downstream callers that your change may affect.
3. Open only the specific module doc(s) you need to get exact file paths, entry points, and invariants.
4. After any code-changing task, update all affected module docs, bidirectional cross-references, and this index per [MAINTENANCE.md](MAINTENANCE.md) (**mandatory before marking `IMPLEMENTED_UNVERIFIED`**).

---

## §2 Logical Module Categories

Future module docs will be placed under `phub-docs/docs/codebase/<category>/<module>.md` **only once corresponding code exists**:

| Category Folder | Scope | Current Status |
| :--- | :--- | :--- |
| `frontend/` | Desktop UI shell, App Router pages, and feature components (`src/app/(auth)/*`, `src/app/(app)/*`, `src/components/*`, `src/lib/validation/*`, `src/lib/goals/*`, `src/lib/habits/*`, `src/lib/projects/*`, `src/lib/calendar/*`, `src/lib/dashboard/*`, `src/lib/documents/{build-apply-payload,client-helpers}.ts`) | 8 active docs (`app-shell.md`, `auth-and-settings.md`, `calendar.md`, `dashboard.md`, `document-sync-ui.md`, `goals-and-life-areas.md`, `habits.md`, `tasks-and-projects.md`) |
| `backend/` | Next.js API routes, the auth Proxy (formerly Middleware), and server-side request/env guards (`src/proxy.ts`, `src/lib/auth/*`, `src/lib/env.ts`, `src/lib/server-env.ts`, `src/app/api/*`, `src/lib/documents/*`) | 3 active docs (`auth-proxy.md`, `env-config.md`, `document-sync-api.md`) |
| `domain/` | Pure TypeScript domain & document-sync logic with zero DB/UI imports (`src/lib/domain/*`, `src/types/sync.ts`) | 3 active docs (`dates-streaks-progress.md`, `document-parsers-patcher.md`, `reconciler.md`) |
| `database/` | SQL migrations, RLS policies, generated types, and Supabase client wrappers (`supabase/migrations/*`, `src/types/database.ts`, `src/lib/supabase/*`) | 2 active docs (`schema-and-rls.md`, `supabase-clients.md`) |
| `integrations/` | Server-only AI providers (Vercel AI SDK `ai@7` — Gemini/OpenAI) and the document-analysis orchestrator (`src/lib/ai/*`) | 1 active doc (`ai-document-analysis.md`) |
| `testing/` | Vitest unit test suites, mocks, fixtures, and RLS/smoke verification scripts (`tests/*`, `vitest.config.mts`, `scripts/*`) | 2 active docs (`vitest-pipeline.md`, `security-verification-scripts.md`) |

---

## §3 Active Module Registry

> **Truth-only rule:** List only modules backed by real files currently in the repository. Never add planned-but-unimplemented modules here.

| Module | Category | Doc | Actual Source Path(s) | Last Verified |
| :--- | :--- | :--- | :--- | :--- |
| Auth Proxy & Route Policy | `backend` | [backend/auth-proxy.md](backend/auth-proxy.md) | `src/proxy.ts`, `src/lib/auth/routes.ts` | 2026-11-29 (`M2.3`) |
| Document Sync API Routes | `backend` | [backend/document-sync-api.md](backend/document-sync-api.md) | `src/app/api/documents/{analyze,apply}/route.ts`, `src/app/api/documents/[id]/export/route.ts`, `src/lib/documents/{schemas,http,data,analyze-handler,apply-handler,export-handler,synthesis-handler}.ts` | 2026-12-06 (`M6.2`) |
| Environment Config (Public vs Server-Only) | `backend` | [backend/env-config.md](backend/env-config.md) | `src/lib/env.ts`, `src/lib/server-env.ts`, `.env.local.example` | 2026-12-01 (`M3.4`) |
| App Shell, Theme & Desktop Sidebar | `frontend` | [frontend/app-shell.md](frontend/app-shell.md) | `src/app/{layout,globals.css}`, `src/app/(app)/layout.tsx`, `src/components/layout/{Sidebar,SectionPlaceholder}.tsx`, `src/components/ui/ProgressRing.tsx`, `src/lib/utils.ts`, `components.json`, `next.config.ts`, `postcss.config.mjs` | 2026-12-06 (`M6.4`) |
| Dashboard Overview UI (`/`) | `frontend` | [frontend/dashboard.md](frontend/dashboard.md) | `src/app/(app)/{page,loading}.tsx`, `src/components/dashboard/{DashboardWorkspace,TodayPanel,ProgressOverview}.tsx`, `src/lib/dashboard/dashboard-helpers.ts` | 2026-12-06 (`M6.3`) |
| Calendar UI (`/calendar`) | `frontend` | [frontend/calendar.md](frontend/calendar.md) | `src/app/(app)/calendar/{page,loading}.tsx`, `src/components/calendar/{CalendarWorkspace,MonthGrid,SelectedDayPanel}.tsx`, `src/lib/calendar/calendar-helpers.ts` | 2026-12-06 (`M6.3`) |
| Auth Pages, Callback & User Settings UI | `frontend` | [frontend/auth-and-settings.md](frontend/auth-and-settings.md) | `src/app/(auth)/{layout.tsx,login/page.tsx,signup/page.tsx}`, `src/app/auth/callback/route.ts`, `src/app/(app)/settings/{page,loading}.tsx`, `src/components/auth/{LoginForm,SignupForm}.tsx`, `src/components/settings/SettingsForm.tsx`, `src/lib/validation/{auth,settings}.ts` | 2026-11-29 (`M0.5`) |
| Life Areas & Goals UI (`/goals`, `/goals/[id]`) | `frontend` | [frontend/goals-and-life-areas.md](frontend/goals-and-life-areas.md) | `src/app/(app)/goals/{page,loading}.tsx`, `src/app/(app)/goals/[id]/{page,loading}.tsx`, `src/components/goals/{GoalsWorkspace,GoalDetailWorkspace,GoalCard,GoalModal,DeleteGoalDialog}.tsx`, `src/components/life-areas/{LifeAreaModal,DeleteLifeAreaDialog}.tsx`, `src/components/ui/ModalDialog.tsx`, `src/lib/validation/{life-areas,goals}.ts`, `src/lib/goals/{progress-summary,goal-detail-helpers}.ts` | 2026-12-06 (`M6.4`) |
| Habits UI & Daily Check-In (`/habits`) | `frontend` | [frontend/habits.md](frontend/habits.md) | `src/app/(app)/habits/{page,loading}.tsx`, `src/components/habits/{HabitsWorkspace,HabitCard,HabitModal,DeleteHabitDialog}.tsx`, `src/lib/validation/habits.ts`, `src/lib/habits/{sync-helpers,habit-metrics}.ts` | 2026-12-06 (`M6.3`) |
| Tasks & Projects UI (`/tasks`, `/projects`, `/projects/[id]`) | `frontend` | [frontend/tasks-and-projects.md](frontend/tasks-and-projects.md) | `src/app/(app)/tasks/{page,loading}.tsx`, `src/app/(app)/projects/{page,loading}.tsx`, `src/app/(app)/projects/[id]/{page,loading}.tsx`, `src/components/tasks/{TasksWorkspace,TaskRow,TaskModal,DeleteTaskDialog}.tsx`, `src/components/projects/{ProjectsWorkspace,ProjectCard,ProjectModal,DeleteProjectDialog,ProjectDetailWorkspace}.tsx`, `src/lib/validation/{tasks,projects}.ts`, `src/lib/projects/project-helpers.ts` | 2026-12-06 (`M6.3`) |
| Document Sync Panel & Diff Review UI (`/projects/[id]`) | `frontend` | [frontend/document-sync-ui.md](frontend/document-sync-ui.md) | `src/components/projects/{DocumentSyncPanel,SyncReviewModal,SynthesisReviewModal}.tsx`, `src/lib/documents/{build-apply-payload,client-helpers}.ts` | 2026-12-06 (`M6.2`) |
| Dates, Habit Streaks & Goal Progress | `domain` | [domain/dates-streaks-progress.md](domain/dates-streaks-progress.md) | `src/lib/domain/{dates,habit-streaks,goal-progress}.ts` | 2026-11-30 (`M3.2`) |
| Document Parsers & Safe Markdown Patcher | `domain` | [domain/document-parsers-patcher.md](domain/document-parsers-patcher.md) | `src/lib/domain/{markdown-parser,markdown-patcher,text-pdf-parser}.ts`, `src/types/sync.ts` | 2026-12-01 (`M3.4`) |
| 3-Way Reconciliation Engine | `domain` | [domain/reconciler.md](domain/reconciler.md) | `src/lib/domain/reconciler.ts`, `src/types/sync.ts` (reconciliation types) | 2026-12-01 (`M3.4`) |
| AI Provider & Document Analysis Orchestrator | `integrations` | [integrations/ai-document-analysis.md](integrations/ai-document-analysis.md) | `src/lib/ai/{schemas,provider,analyze-document,synthesize-documents}.ts` | 2026-12-06 (`M6.2`) |
| Database Schema, RLS & Generated Types | `database` | [database/schema-and-rls.md](database/schema-and-rls.md) | `supabase/migrations/{20261129205651_initial_schema,20261206104800_project_description}.sql`, `src/types/database.ts` | 2026-12-06 (`M6.2`) |
| Supabase SSR Clients & Session Refresh | `database` | [database/supabase-clients.md](database/supabase-clients.md) | `src/lib/supabase/{client,server,session}.ts` | 2026-11-29 (`M2.3`) |
| Security Verification Scripts (RLS & Client Bundle) | `testing` | [testing/security-verification-scripts.md](testing/security-verification-scripts.md) | `scripts/{rls-two-account-check,audit-client-bundle}.mjs`, `package.json` (`rls:check`, `audit:bundle`), `phub-docs/docs/verification/fixtures/m5.3/` | 2026-12-01 (`M5.3`) |
| Vitest, Lint & Verify Pipeline | `testing` | [testing/vitest-pipeline.md](testing/vitest-pipeline.md) | `vitest.config.mts`, `tests/**` (smoke, spikes, `components/ui/`, `lib/` (incl. `validation/`, `goals/`, `habits/`, `projects/`, `calendar/`, `dashboard/`, `documents/`), `domain/`, `unit/{domain,parsers-patcher,reconciler,analyze-document,document-routes,synthesis-routes}.test.ts`, `proxy*.test.ts`, `architecture/`, `lib/ai/`, `helpers/` (incl. `fake-supabase.ts`)), `eslint.config.mjs`, `.github/workflows/ci.yml`, `package.json` | 2026-12-06 (`M6.2`, `M6.3`) |

---

## §4 Module Dependency Map

> **Truth-only rule:** Maintain a lightweight Mermaid `flowchart LR` showing directional dependencies between **actually implemented** major modules only (`Caller --> Dependency`). Keep it high-level (module-to-module, not file-to-file).

```mermaid
flowchart LR
    frontend_shell["frontend/app-shell"] --> database_clients["database/supabase-clients"]
    frontend_shell --> backend_proxy["backend/auth-proxy"]
    frontend_shell --> frontend_auth["frontend/auth-and-settings"]
    frontend_shell --> frontend_goals
    frontend_auth --> frontend_shell
    frontend_auth --> backend_proxy
    frontend_auth --> database_clients
    frontend_auth --> database_schema["database/schema-and-rls"]
    frontend_goals["frontend/goals-and-life-areas"] --> frontend_shell
    frontend_goals --> frontend_tasks_projects
    frontend_goals --> frontend_habits
    frontend_goals --> backend_proxy
    frontend_goals --> database_clients
    frontend_goals --> database_schema
    frontend_goals --> domain_core["domain/dates-streaks-progress"]
    frontend_habits["frontend/habits"] --> frontend_shell
    frontend_habits --> frontend_goals
    frontend_habits --> backend_proxy
    frontend_habits --> database_clients
    frontend_habits --> database_schema
    frontend_habits --> domain_core
    frontend_tasks_projects["frontend/tasks-and-projects"] --> frontend_shell
    frontend_tasks_projects --> frontend_goals
    frontend_tasks_projects --> backend_proxy
    frontend_tasks_projects --> database_clients
    frontend_tasks_projects --> database_schema
    frontend_tasks_projects --> domain_core
    frontend_calendar["frontend/calendar"] --> frontend_shell
    frontend_calendar --> frontend_habits
    frontend_calendar --> frontend_tasks_projects
    frontend_calendar --> backend_proxy
    frontend_calendar --> database_clients
    frontend_calendar --> database_schema
    frontend_calendar --> domain_core
    frontend_dashboard["frontend/dashboard"] --> frontend_shell
    frontend_dashboard --> frontend_goals
    frontend_dashboard --> frontend_habits
    frontend_dashboard --> frontend_tasks_projects
    frontend_dashboard --> backend_proxy
    frontend_dashboard --> database_clients
    frontend_dashboard --> database_schema
    frontend_dashboard --> domain_core
    backend_proxy --> database_clients
    database_clients --> database_schema
    database_clients --> backend_env["backend/env-config"]
    testing_vitest["testing/vitest-pipeline"] --> frontend_shell
    testing_vitest --> frontend_auth
    testing_vitest --> frontend_goals
    testing_vitest --> frontend_habits
    testing_vitest --> frontend_tasks_projects
    testing_vitest --> frontend_calendar
    testing_vitest --> frontend_dashboard
    testing_vitest --> backend_proxy
    testing_vitest --> backend_env
    testing_vitest --> database_clients
    testing_vitest --> domain_core
    domain_parsers["domain/document-parsers-patcher"] --> domain_core
    testing_vitest --> domain_parsers
    domain_reconciler["domain/reconciler"] --> domain_parsers
    testing_vitest --> domain_reconciler
    integrations_ai["integrations/ai-document-analysis"] --> domain_reconciler
    integrations_ai --> domain_parsers
    integrations_ai --> backend_env
    testing_vitest --> integrations_ai
    backend_docs["backend/document-sync-api"] --> integrations_ai
    backend_docs --> domain_parsers
    backend_docs --> domain_reconciler
    backend_docs --> domain_core
    backend_docs --> database_clients
    backend_docs --> database_schema
    backend_docs --> backend_proxy
    frontend_tasks_projects --> frontend_doc_sync["frontend/document-sync-ui"]
    frontend_doc_sync --> backend_docs
    frontend_doc_sync --> frontend_shell
    frontend_doc_sync --> frontend_goals
    frontend_doc_sync --> domain_core
    frontend_doc_sync --> database_clients
    frontend_doc_sync --> database_schema
    testing_vitest --> backend_docs
    testing_vitest --> frontend_doc_sync
    testing_security["testing/security-verification-scripts"] --> database_schema
    testing_security --> backend_env
```

Request path: `src/proxy.ts` → `updateSession()` → `getPublicEnv()` + `Database`, then into `(auth)` / `(app)` routes using `createServerSupabaseClient()` and browser forms/workspaces using `createBrowserSupabaseClient()`. `getServerEnv()` (`backend/env-config`) is called only by `integrations/ai-document-analysis` (`src/lib/ai/provider.ts`). `domain/dates-streaks-progress` is called by `frontend/goals-and-life-areas` (`/goals`, `/goals/[id]`, where `/goals/[id]` also reuses `frontend/tasks-and-projects` and `frontend/habits` components, validation schemas, and helpers), `frontend/habits` (`/habits`), `frontend/tasks-and-projects` (`/tasks`, `/projects`, `/projects/[id]`), `frontend/calendar` (`/calendar`, which also reuses `frontend/habits` and `frontend/tasks-and-projects` helpers and `TaskModal`), `frontend/dashboard` (`/`, reusing `frontend/goals-and-life-areas`, `frontend/habits`, and `frontend/tasks-and-projects` helpers), and `frontend/document-sync-ui`. `domain/document-parsers-patcher` is used by `domain/reconciler`, and both are used by `integrations/ai-document-analysis`; their app caller is `backend/document-sync-api` (`src/app/api/documents/*` → `src/lib/documents/*-handler.ts` with `createServerSupabaseClient()`; `/analyze` → `analyzeDocument`, `/export` → `matchItems` + `exportMarkdown` / `buildProgressSummary`, `/apply` is the only writer), called by `frontend/document-sync-ui` (`DocumentSyncPanel` and `SyncReviewModal` on `/projects/[id]`, importing only browser-safe schemas from `src/lib/documents/schemas.ts`).
