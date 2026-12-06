# ProductivityHub — Implementation Plan

- **Scope:** Phase 1 Desktop-only working prototype of ProductivityHub (personal Life OS + AI-assisted Project Document Intelligence on Next.js App Router + Supabase Free PostgreSQL + Vercel AI SDK v6 with Gemini default and OpenAI optional), architected for zero-rewrite Phase 2 Android-only WebAPK expansion.
- **Last Updated:** 2026-12-06 — Merged `m0/foundation` (`M6.2` multi-document synthesis & `M5.4` Vercel deploy prep) with Gemini's `M6.1`, `M6.3`, and `M6.4` (`IMPLEMENTED_UNVERIFIED` across all M6 tasks).
- **Milestone branch:** `m0/foundation`
- **Repository root:** `C:\Dev\projects\ProductivityHub`
- **Companion documents:** [CLAUDE.md](CLAUDE.md) · [AGENTS.md](../AGENTS.md) · [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md) · [context.md](context.md) · [report.md](report.md) · [codebase/INDEX.md](docs/codebase/INDEX.md) · [implementation-history.md](docs/implementation-history.md) · [audit-history.md](docs/audit-history.md) · [RESEARCH.md](docs/research/RESEARCH.md)

---

## §1 Classification Rules & Priorities

- **Priority:**
  - **P1:** Required for the working Phase 1 Desktop prototype.
  - **P2:** Important for prototype polish and reliability.
  - **P3:** Post-prototype / Phase 2+ enhancements.
- **Difficulty:** `1 / 5` (trivial) to `5 / 5` (complex algorithm or multi-boundary integration).
- **Risk:** `Low`, `Medium`, or `High` (always state why).
- **Owner Split:**
  - **Claude (or Claude + User):** All **High-risk** tasks, all tasks with **Difficulty ≥ 4/5**, data model/migrations, auth/RLS/security, core domain algorithms, document parsers/patcher/reconciler, AI provider/API routes, design docs, and any mixed high-risk task.
  - **Gemini:** UI screens and components built from approved specs, unit test suites, and small fixes with **Difficulty ≤ 3/5** outside high-risk areas.
  - Only the user moves a task across this split.
- **Status Flow:** See [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md) §2 (`PLANNED`, `IN_PROGRESS — <Agent>, branch <branch>`, `IMPLEMENTED_UNVERIFIED`, `COMPLETED`, `ON_HOLD`, `DEFERRED`, `DROPPED`, `NEEDS_INVESTIGATION`).
- **Codebase Docs Gate (Permanent):** Every code-changing task must create/update affected module docs under `phub-docs/docs/codebase/` (bidirectional cross-references + [docs/codebase/INDEX.md](docs/codebase/INDEX.md) registry & dependency map) reflecting actual code only before moving to `IMPLEMENTED_UNVERIFIED` (see [docs/codebase/MAINTENANCE.md](docs/codebase/MAINTENANCE.md)).

---

## §2 Completed Work

- **`M0.0`** — Codebase Documentation System structure (`INDEX.md`, `TEMPLATE.md`, `MAINTENANCE.md`) & permanent workflow gate (`COMPLETED`, 2026-11-29, User review).
- **`M0.1`** — Repo bootstrap (`m0/foundation`), `.gitignore`, Next.js 16 + Tailwind v4 + shadcn/ui + Vitest + ESLint + CI scaffold, initial codebase docs, and local Supabase Free / `.env.local` / MCP prep (`COMPLETED`, 2026-11-29, Windows PC Desktop browser verified).
- **`M0.4`** — Typed Supabase SSR clients (`client.ts`, `server.ts`, `session.ts`), Next.js 16 auth Proxy (`src/proxy.ts`), route policy, and public/server env split (`COMPLETED`, 2026-11-29, Windows PC Desktop browser verified).
- **`M0.5`** — Auth pages (`/login`, `/signup`, `/auth/callback`), persistent Desktop left sidebar & `(app)` shell, warm neutral light/dark theme, and `/settings` lazy upsert to `user_settings` (`COMPLETED`, 2026-11-29, Windows PC Desktop browser verified).
- **`M3.1`** — Hybrid document-sync design doc `docs/design/document-sync-design.md` (parsing, 3-way reconciliation, AI contract, API Zod schemas, guardrails) (`COMPLETED`, 2026-11-30, user approved all §12 defaults).

---

## §3 Active Roadmap

```mermaid
flowchart TD
    subgraph M0["M0: Setup, DB & Auth Foundation"]
        M0_0["M0.0 Codebase Docs (Done)"]
        M0_1["M0.1 Repo, Skills, DB Prep, Next.js & verify"]
        M0_2["M0.2 Spike: AI SDK v6, unpdf & CRLF"]
        M0_3["M0.3 9-Table Schema, RLS & Types"]
        M0_4["M0.4 Supabase SSR & Auth Proxy"]
        M0_5["M0.5 Auth Pages, Sidebar & Settings UI"]
    end

    subgraph M1["M1: Pure Domain Logic"]
        M1_1["M1.1 Dates, Streaks & Goal Roll-Up"]
        M1_2["M1.2 Domain Unit Tests"]
    end

    subgraph M2["M2: Core Life OS Desktop UI"]
        M2_1["M2.1 Life Areas & Goals UI"]
        M2_2["M2.2 Habits & Multi-Goal Check-In UI"]
        M2_3["M2.3 Tasks & Projects Base UI"]
    end

    subgraph M3["M3: AI Document Engine"]
        M3_1["M3.1 Design Doc: Hybrid Doc Sync"]
        M3_2["M3.2 MD/TXT/PDF Parsers & Safe Patcher"]
        M3_3["M3.3 3-Way Reconciliation Engine"]
        M3_4["M3.4 AI SDK v6 Provider & Orchestrator"]
        M3_5["M3.5 Document Pipeline Unit Tests"]
    end

    subgraph M4["M4: Doc Sync APIs & Review UX"]
        M4_1["M4.1 Analyze, Apply & Export API Routes"]
        M4_2["M4.2 Docs Panel & Diff Review Modal"]
    end

    subgraph M5["M5: Calendar, Dashboard & Release"]
        M5_1["M5.1 Desktop Month Calendar"]
        M5_2["M5.2 Dashboard Overview"]
        M5_3["M5.3 RLS Audit & Live AI Smoke Tests"]
        M5_4["M5.4 Vercel Deploy & Prototype Sign-Off"]
    end

    subgraph M6["M6: Daily-Use Polish & Multi-Doc Intelligence"]
        M6_1["M6.1 Project/Tasks List Clarity (Gemini)"]
        M6_2["M6.2 Multi-Doc Synthesis + Description (Claude)"]
        M6_3["M6.3 Calendar Re-Imagine + ProgressRing (Gemini)"]
        M6_4["M6.4 Natural Flow Polish (Gemini)"]
    end

    M0_0 --> M0_1
    M0_1 --> M0_2
    M0_1 --> M0_3
    M0_3 --> M0_4
    M0_4 --> M0_5

    M0_1 --> M1_1
    M1_1 --> M1_2

    M0_5 --> M2_1
    M1_1 --> M2_1
    M2_1 --> M2_2
    M2_1 --> M2_3

    M0_2 --> M3_1
    M0_3 --> M3_1
    M3_1 --> M3_2
    M3_2 --> M3_3
    M3_3 --> M3_4
    M3_4 --> M3_5

    M0_4 --> M4_1
    M3_4 --> M4_1
    M2_3 --> M4_2
    M4_1 --> M4_2

    M1_1 --> M5_1
    M2_2 --> M5_1
    M2_3 --> M5_1
    M2_1 --> M5_2
    M2_2 --> M5_2
    M2_3 --> M5_2
    M4_2 --> M5_3
    M5_1 --> M5_3
    M5_2 --> M5_3
    M5_3 --> M5_4
    M5_4 --> M6_1
    M4_2 --> M6_2
    M5_3 --> M6_2
    M5_1 --> M6_3
    M6_3 --> M6_4
```

---

### Milestone M0: Setup, Database & Auth Foundation

#### Task M0.1: Repo Bootstrap, Skills/MCP & Supabase Account Prep, `.gitignore`, Next.js Scaffold & `verify` Pipeline
- **Priority:** P1 · **Difficulty:** 2 / 5 · **Risk:** Low (foundational tooling, env/account prep, and `.gitignore` secret hygiene) · **Owner:** Gemini + User *(moved by user to conserve Claude tokens)* · **Dependencies:** M0.0
- **Status:** `COMPLETED` *(verified 2026-11-29 on Windows PC Desktop browser)*
- **Skills:** `engineering:testing-strategy`
- **Steps:**
  - [x] **User:** Confirm package manager (`npm`), initialize git repo with `master`, make initial commit of workflow docs, create the active milestone branch (plus `ProductivityHub-gemini` worktree when ready).
  - [x] **User + Gemini:** Set up/verify MCP servers & skills (Supabase MCP, GitHub MCP, optional free Context7/Playwright MCPs, Claude skills) and create/select the $0 Supabase Free project + Gemini API key in local `.env.local` (never committed).
  - [x] Create `.gitignore` covering `.env*`, secrets, build outputs (`.next/`, `dist/`, `coverage/`), keystores, and OS/IDE temp files.
  - [x] **User:** Approve dependency list before installation (`next`, `react`, `typescript`, `tailwindcss`, `shadcn/ui`, `lucide-react`, `zod`, `date-fns`, `@date-fns/tz`, `@supabase/supabase-js`, `@supabase/ssr`, `ai`, `@ai-sdk/google`, `@ai-sdk/openai`, `remark`, `remark-gfm`, `unist-util-visit`, `unpdf`, `vitest`).
  - [x] Initialize Next.js (App Router, strict TypeScript, Tailwind CSS), shadcn/ui, `vitest.config.mts`, and `.env.local.example` (defaulting `AI_DEFAULT_PROVIDER=gemini`).
  - [x] Wire `package.json` scripts: `typecheck` (`tsc --noEmit --incremental false`), `lint`, `test` (`vitest run`), and single `verify` (`npm run typecheck && npm run lint && npm run test`).
  - [x] Add a minimal smoke Vitest test and optional free GitHub Actions CI workflow running `npm run verify`.
  - [x] Record exact installed versions in `phub-docs/context.md` §2 and create initial codebase doc entries for scaffolded tooling/tests in `phub-docs/docs/codebase/` + `INDEX.md`.
- **Device check (user):** Run `npm run verify`, `npm run build`, and `npm run dev` on Windows PC; confirm the placeholder page loads in Chrome/Edge with zero console errors and `.env.local` / MCP connections are ready for Claude.
- **Acceptance Criteria:** `npm run verify` and `npm run build` exit 0 cleanly; `.env.local` is ignored by git; Supabase Free project, MCPs/skills, and pinned package versions in `phub-docs/context.md` §2 are ready before Claude starts `M0.2`/`M0.3`.

#### Task M0.2: Spike — Live AI SDK v6 Models, `unpdf` Bundling & Windows CRLF `remark` Offsets
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Medium (unverified vendor model IDs, serverless PDF bundling quirks, Windows CRLF offset drift) · **Owner:** Claude · **Dependencies:** M0.1
- **Status:** `IMPLEMENTED_UNVERIFIED` (verify: 2 files, 6 tests passed, 0 failed; build OK)
- **Skills:** `engineering:system-design`
- **Steps:**
  - [x] **User:** Confirm active Gemini API key in `.env.local` (and whether OpenAI key is also available for testing).
  - [x] Verify exact live Gemini model ID (and optional OpenAI model ID) working with Vercel AI SDK v6 `generateText({ model, output: Output.object({ schema }) })`.
  - [x] Test `unpdf` text extraction inside a Next.js App Router Node runtime route (`npm run build` + local run) to confirm zero worker/ESM bundling errors.
  - [x] Test `remark` + `remark-gfm` checkbox AST character offsets on both LF (`\n`) and Windows CRLF (`\r\n`) Markdown fixtures.
  - [x] Document verified findings, pinned model ID defaults, and any pitfalls in `phub-docs/context.md` and `AGENTS.md` §6 (Known Pitfalls, via milestone branch).
- **Device check (user):** Confirm the chosen free-tier Gemini model responds cleanly with structured JSON on your PC without billing errors.
- **Acceptance Criteria:** Working model ID(s), `unpdf` Next.js compatibility, and CRLF offset handling are verified and recorded before M3 begins.

#### Task M0.3: Initial 9-Table Schema, RLS Policies & Generated Types
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** High (data model foundation and multi-tenant RLS isolation across 9 tables) · **Owner:** Claude + User · **Dependencies:** M0.1
- **Status:** `IMPLEMENTED_UNVERIFIED` (verify: 2 files, 6 tests passed, 0 failed; applied to hosted as `20261129205651_initial_schema`; awaiting the user's Dashboard check)
- **Skills:** `security-review`
- **Steps:**
  - [x] Write `supabase/migrations/20261129205651_initial_schema.sql` (drafted as `0001_initial_schema.sql`, renamed to the version the hosted project recorded) with all 9 tables (`user_settings`, `life_areas`, `goals`, `habits`, `habit_goals`, `habit_logs`, `projects`, `project_documents`, `tasks`), UUID PKs, `DATE` columns, constraints, indexes, and RLS policies (cross-tenant guard: composite `(parent_id, user_id)` FKs, plus explicit `authenticated` grants because this project gives new tables no DML by default). Security review: [audit-history §1](docs/audit-history.md).
  - [x] **User:** Create/select the $0 Supabase Free project, copy `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (not `ANON_KEY`) into `.env.local`, and approve applying the migration (approved 2026-11-29, applied through the claude.ai Supabase connector).
  - [x] Apply migration and generate `src/types/database.ts` (the Supabase MCP's `generate_typescript_types`, the same generator as `supabase gen types typescript`; the CLI is not installed).
  - [x] Verify via Supabase MCP / SQL inspection that RLS is enabled on all 9 tables and no `auth.users` triggers, Storage buckets, or custom RPCs were added (security advisor: 0 lints; performance advisor: 3 accepted INFO lints, see the module doc).
  - [x] Create `phub-docs/docs/codebase/database/` module doc for the schema, RLS policies & generated types, and update `INDEX.md`.
  - [x] Commit migration and generated `src/types/database.ts` together (with user OK, 2026-11-29; separate from the M0.2 commit `f7055a4`).
- **Device check (user):** Inspect Supabase Dashboard Table Editor & Authentication → Policies to confirm all 9 tables exist with RLS enabled.
- **Acceptance Criteria:** All 9 tables and RLS policies are active on Supabase Free; `src/types/database.ts` compiles cleanly under `npm run verify`.

#### Task M0.4: Supabase SSR Clients, Auth Proxy & Route Protection
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** High (authentication boundary, session cookies, and JWT forwarding for RLS) · **Owner:** Claude · **Dependencies:** M0.3
- **Status:** `COMPLETED` (verified 2026-11-29 on Windows PC Desktop browser; verify: 8 files, 118 tests passed; security review [audit-history §2](docs/audit-history.md) found and fixed B-02)
- **Skills:** `security-review`
- **Steps:**
  - [x] Implement typed `src/lib/supabase/client.ts` (browser) and `src/lib/supabase/server.ts` (Server Components / Route Handlers) using `@supabase/ssr` and `Database` types.
  - [x] Implement `src/proxy.ts` (Next.js 16 renamed Middleware to Proxy: named `export function proxy(request)` plus a literal `export const config = { matcher }`) with `src/lib/supabase/session.ts` to refresh Supabase sessions and decide access with `getClaims()`, and redirect unauthenticated users from protected pages (deny by default, since route groups like `/(app)` are not in URLs) to `/login` (and authenticated users away from `/login` & `/signup`).
  - [x] Add Zod-validated env helpers separating public Supabase vars (`src/lib/env.ts`) from server-only AI keys (`src/lib/server-env.ts`) so client code can never import secrets. The public key var is `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (an `sb_publishable_…` key), not `NEXT_PUBLIC_SUPABASE_ANON_KEY`. No `server-only` package (not approved); a browser `window` guard plus a static import-graph test stand in.
  - [x] Add unit tests for env validation and proxy route-matching helpers (`src/lib/auth/routes.ts`), plus proxy wiring, matcher and server-only boundary tests.
  - [x] Create/update `phub-docs/docs/codebase/database/` & `backend/` module docs (`database/supabase-clients.md`, `backend/auth-proxy.md`, `backend/env-config.md`), bidirectional cross-references, and `INDEX.md` dependency graph.
  - [x] Run `npm run verify` and `npm run build`.
- **Device check (user):** Visit `http://localhost:3000/` logged out in Desktop browser and verify redirect to `/login` (which shows Next's 404 page until M0.5 builds it).
- **Acceptance Criteria:** Unauthenticated access to protected routes redirects to `/login`; server-only env vars fail fast on server misuse and never appear in client bundles; `npm run verify` passes.

#### Task M0.5: Auth Pages (`/login`, `/signup`), Desktop Sidebar Shell & `/settings` UI
- **Priority:** P1 · **Difficulty:** 2 / 5 · **Risk:** Low (UI built on M0.4 auth & `user_settings` schema) · **Owner:** Gemini · **Dependencies:** M0.4
- **Status:** `COMPLETED` (verified 2026-11-29 on Windows PC Desktop browser; `npm run verify`: 10 files / 136 passed, `npm run build` OK)
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Build `/login` and `/signup` pages with Email/Password forms, Zod validation, and loading/error/offline states.
  - [x] Build Desktop persistent left `Sidebar.tsx` (`Dashboard`, `Goals`, `Habits`, `Tasks`, `Projects`, `Calendar`, `Settings`, plus Sign Out) and `src/app/(app)/layout.tsx` shell (`≥ 1024px`).
  - [x] Build `/settings` page with lazy upsert to `user_settings` (`timezone` IANA dropdown with browser default detection, `week_starts_on` Mon/Sun, `ai_provider` `gemini` | `openai`).
  - [x] Create/update `phub-docs/docs/codebase/frontend/` module doc (and dependent links in `database/` & `backend/`) + `INDEX.md`.
  - [x] Run `npm run verify`, `npm run build`, and `AGENTS.md` §5 accessibility/security/copy checklists.
- **Device check (user):** Sign up, log out, log back in, navigate all sidebar links, and save Settings (reload page to confirm persistence).
- **Acceptance Criteria:** Full email/password auth cycle and Settings save/reload work cleanly in Desktop browser with loading, error, and empty states.

---

### Milestone M1: Pure Domain Logic & Unit Tests

#### Task M1.1: Local Date Helpers, Habit Streak Calculators & Goal/Project Roll-Ups
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** Medium (core date/DST/streak math where off-by-one bugs break user trust) · **Owner:** Claude · **Dependencies:** M0.1
- **Status:** `IMPLEMENTED_UNVERIFIED` — Claude, branch `m0/foundation` (`npm run verify` after merging M0.5: 14 files / 153 passed, 0 failed; 17 new: 13 focused domain tests + 4 domain-purity checks). Edge-case rules confirmed by the user on 2026-11-29 and recorded in [domain/dates-streaks-progress.md](docs/codebase/domain/dates-streaks-progress.md).
- **Skills:** `engineering:system-design`
- **Steps:**
  - [x] Implement `src/lib/domain/dates.ts` using `date-fns` + `@date-fns/tz`: `getTodayLocal(tz)`, `getWeekRange(dateStr, weekStartsOn)`, weekday helpers, and `YYYY-MM-DD` arithmetic with zero DB/React imports.
  - [x] Implement `src/lib/domain/habit-streaks.ts`: `fixed_days` streak (skip unscheduled days, mid-day grace when today isn't logged yet), `weekly_target` streak (current week `x/N` + consecutive completed past weeks respecting `weekStartsOn`), and 7-day consistency percentage.
  - [x] Implement `src/lib/domain/goal-progress.ts`: `auto` goal progress averaging direct non-archived tasks (`100` or `0`) and linked projects' completion percentages (0% fallback when empty), plus `manual` mode passthrough and project completion percentage helper.
  - [x] Create `phub-docs/docs/codebase/domain/` module doc for dates, streaks & goal progress, and update `INDEX.md`.
  - [x] Run `npm run verify`.
- **Device check (user):** Review edge-case behavior rules (mid-day grace, Mon vs. Sun weeks, empty projects) against your expectations.
- **Acceptance Criteria:** Pure TS modules export strictly typed functions with zero external DB/framework imports; `npm run verify` passes.

#### Task M1.2: Domain Unit Tests (Dates, DST, Streaks & Goal Progress)
- **Priority:** P1 · **Difficulty:** 2 / 5 · **Risk:** Low (pure Vitest unit tests) · **Owner:** Gemini · **Dependencies:** M1.1
- **Status:** `IMPLEMENTED_UNVERIFIED` — Gemini, branch `gemini/m1.2-domain-unit-tests` (`npm run verify`: 15 files / 197 passed, 0 failed, 0 skipped; 44 new tests in `tests/unit/domain.test.ts`).
- **Skills:** `engineering:testing-strategy`
- **Steps:**
  - [x] Write `tests/unit/domain.test.ts` covering `dates.ts` across IANA timezones, spring-forward/fall-back DST dates, and Mon/Sun week boundaries.
  - [x] Add tests for `fixed_days` streaks (unscheduled day skipping, mid-day grace before today's check-in, broken streak, single-day streak).
  - [x] Add tests for `weekly_target` streaks (mid-week `2/3`, current week reaching target, consecutive past weeks, missed past week, Mon vs. Sun start).
  - [x] Add tests for `goal-progress.ts` (`auto` with direct tasks only, projects only, mixed tasks + projects, archived tasks excluded, empty 0% fallback, `manual` slider override).
  - [x] Create/update `phub-docs/docs/codebase/testing/` module doc + `INDEX.md`.
  - [x] Run `npm run verify` and report exact test counts.
- **Device check (user):** None required beyond confirming test coverage summary (automated pure-logic task; user confirms `COMPLETED` on review).
- **Acceptance Criteria:** All Vitest domain unit tests pass deterministically offline with zero skipped tests.

---

### Milestone M2: Core Life OS Desktop Screens (CRUD)

#### Task M2.1: Life Areas & Goals (`/goals`) CRUD & Progress Bars
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Low (standard RLS-backed CRUD UI) · **Owner:** Gemini · **Dependencies:** M0.5, M1.1
- **Status:** `IMPLEMENTED_UNVERIFIED` (branch `gemini/m2.1-life-areas-goals`, awaiting user Desktop browser check)
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Build Life Areas CRUD modal/list (`src/components/life-areas/*`) with color picker, sort order, delete guard (handles `on delete restrict` cleanly when goals exist), and one-click *"Add Starter Areas"* button on empty state.
  - [x] Build Goals CRUD modal and grouped cards (`src/components/goals/*`, `src/app/(app)/goals/page.tsx`) with Life Area selector, target date (`DATE`), status (`active`, `completed`, `archived` — aligned with DB CHECK constraint), `auto` vs. `manual` progress slider, and live progress bar using `goal-progress.ts`.
  - [x] Add Zod input validation and loading, empty, error, and offline states.
  - [x] Update affected `phub-docs/docs/codebase/frontend/` module doc, bidirectional links, and `INDEX.md`.
  - [x] Run `npm run verify`, `npm run build`, and `AGENTS.md` §5 checklists.
- **Device check (user):** On `/goals` in Desktop browser, click *"Add Starter Areas"*, create/edit/delete a Life Area and Goals, toggle `auto` vs. `manual` progress, and reload to verify persistence.
- **Acceptance Criteria:** Full Life Areas & Goals CRUD works under RLS; deleting a Life Area that owns Goals shows a clear message; progress bars calculate accurately.

#### Task M2.2: Habits (`/habits`) CRUD, Multi-Goal Linking & Daily Check-In
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Medium (M:N `habit_goals` join writes and daily toggle persistence) · **Owner:** Gemini · **Dependencies:** M2.1
- **Status:** `IMPLEMENTED_UNVERIFIED` (Gemini, branch `gemini/m2.2-habits-checkin`)
- **Skills:** `design:accessibility-review`, `security-review`
- **Steps:**
  - [x] Build Habit create/edit modal (`src/components/habits/*`) supporting multi-select linking to 1+ Goals (`habit_goals`) and schedule toggle between `fixed_days` (checkboxes Sun–Sat) and `weekly_target` (1–7x/week) with Zod validation matching DB check constraints.
  - [x] Build `/habits` page (`src/app/(app)/habits/page.tsx`) showing linked goal badges, single-click today check-in toggle (`habit_logs` using `getTodayLocal(userTimezone)`), live streak badge, and weekly counter (`2/3`).
  - [x] Handle safe M:N `habit_goals` updates on edit (clean error recovery if insert/delete fails) and include loading, empty, error, and offline states.
  - [x] Update affected `phub-docs/docs/codebase/frontend/` module doc, bidirectional links, and `INDEX.md`.
  - [x] Run `npm run verify`, `npm run build`, and `AGENTS.md` §5 checklists (offer optional Claude review if `habit_goals` update logic needs a second check).
- **Device check (user):** Create one `fixed_days` habit linked to 2 Goals and one `weekly_target` habit; toggle today's check-in on/off and confirm streaks and weekly progress update accurately after reload.
- **Acceptance Criteria:** Habits link to multiple Goals; toggling check-ins writes local `DATE` rows to `habit_logs` with no duplicates and updates streaks immediately.

#### Task M2.3: Tasks (`/tasks`) & Projects (`/projects`, `/projects/[id]` Base View)
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Low (standard RLS-backed CRUD UI) · **Owner:** Gemini · **Dependencies:** M2.1
- **Status:** `IMPLEMENTED_UNVERIFIED`
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Build Tasks CRUD modal, filter bar (status, priority, goal, project), quick status toggle (sets/clears `completed_at`), and `/tasks` page (`src/components/tasks/*`, `src/app/(app)/tasks/page.tsx`).
  - [x] Build Projects CRUD modal and `/projects` list page (`src/components/projects/*`, `src/app/(app)/projects/page.tsx`) with optional Goal & Life Area links and completion progress bar.
  - [x] Build `/projects/[id]` base hub grouping project tasks by `milestone_label` (plus ungrouped section), inline quick-add task, completion bar, and placeholder slot for the M4 Document Sync Panel.
  - [x] Update affected `phub-docs/docs/codebase/frontend/` module doc, bidirectional links, and `INDEX.md`.
  - [x] Include Zod validation and loading, empty, error, and offline states; run `npm run verify` and `npm run build`.
- **Device check (user):** Create standalone, goal-linked, and project tasks with `milestone_label`; complete tasks and verify Project and `auto` Goal progress bars update on reload.
- **Acceptance Criteria:** Standalone, goal-linked, and project tasks CRUD cleanly; project tasks group by `milestone_label` and roll up into Goal `auto` progress.

---

### Milestone M3: Document Parsing, AI Extraction & 3-Way Reconciliation Engine

#### Task M3.2: Document Parsers (`remark`, TXT, `unpdf`) & Safe Markdown Patcher/Exporter
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** High (AST offset patching must never corrupt surrounding user prose; PDF safety caps) · **Owner:** Claude · **Dependencies:** M3.1
- **Status:** `IMPLEMENTED_UNVERIFIED` — `npm run verify`: 27 files / 341 passed, 0 failed (49 new tests in `tests/domain/{markdown-parser,markdown-patcher,text-pdf-parser}.test.ts`); `npm run build` OK.
- **Skills:** `security-review`
- **Steps:**
  - [x] Implement `src/lib/domain/markdown-parser.ts` (`remark` + `remark-gfm` + `unist-util-visit`) extracting explicit checkboxes with heading section, 1-indexed line, exact 0-indexed character offsets, and stable `deterministic_ref_id`.
  - [x] Implement `src/lib/domain/markdown-patcher.ts`: patch matched checkboxes in descending character-offset order preserving surrounding prose and CRLF/LF endings byte-for-byte; upsert non-checkbox tasks inside the idempotent `productivityhub:sync-start/end` block; export clean Markdown progress report for `.pdf`/`.txt`.
  - [x] Implement `src/lib/domain/text-pdf-parser.ts`: UTF-8 `.txt` pattern scanner (`[ ]`, `[x]`, `TODO:`, `DONE:`) and `unpdf` `.pdf` extractor enforcing ≤ 10 MB, ≤ 50 pages, and scanned/image-only low-text warning.
  - [x] Create `phub-docs/docs/codebase/domain/` module doc for parsers & patcher, and update `INDEX.md`.
  - [x] Run `npm run verify`.
- **Device check (user):** None standalone (verified via unit tests in M3.5 and live file uploads in M4.2/M5.3).
- **Acceptance Criteria:** All three modules strictly follow the approved M3.1 spec with zero DB imports; PDFs are strictly read-only; `npm run verify` passes.

#### Task M3.3: 3-Way Reconciliation Engine (`reconciler.ts`)
- **Priority:** P1 · **Difficulty:** 5 / 5 · **Risk:** High (deduplication accuracy, preserving user progress, and preventing silent task loss) · **Owner:** Claude · **Dependencies:** M3.2
- **Status:** `IMPLEMENTED_UNVERIFIED` — `npm run verify`: 28 files / 406 passed, 0 failed (65 new: 64 in `tests/domain/reconciler.test.ts`, 1 domain-purity case for `reconciler.ts`).
- **Skills:** `engineering:system-design`
- **Steps:**
  - [x] Define shared proposal/reconciliation types in `src/types/sync.ts`.
  - [x] Implement `src/lib/domain/reconciler.ts`: normalized SHA-256 fingerprint matching + lexical similarity (`0.6 * tokenJaccard + 0.4 * normalizedLevenshtein >= 0.80`) against existing project tasks.
  - [x] Implement exact 3-way status comparison (`last_synced_status` vs. live `tasks.status` vs. incoming status): `CREATE` (pre-checked if `confidence >= 0.75`), `COMPLETE` (pre-checked if `confidence >= 0.85`), app-ahead No-op, `CONFLICT` (unchecked by default), and `MISSING_FROM_DOC` (unchecked by default).
  - [x] Merge deterministic `remark` checkboxes with AI-extracted prose tasks without duplicates via `deterministic_ref_id` + fingerprint dedup.
  - [x] Create `phub-docs/docs/codebase/domain/` module doc for `reconciler.ts` + `src/types/sync.ts`, update bidirectional links, and update `INDEX.md`.
  - [x] Run `npm run verify`.
- **Device check (user):** None standalone (verified via unit tests in M3.5 and live re-uploads in M4.2/M5.3).
- **Acceptance Criteria:** Reconciler is pure TypeScript, never emits a silent delete, leaves conflicts and missing items unchecked by default, and passes `npm run verify`.

#### Task M3.4: Vercel AI SDK v6 Provider Factory & Stage 1→3 Orchestrator
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** High (prompt-injection isolation, server-only secrets, and graceful AI failure handling) · **Owner:** Claude · **Dependencies:** M3.3
- **Status:** `IMPLEMENTED_UNVERIFIED` — `npm run verify`: 30 files / 445 passed, 0 failed (39 new offline tests); security review History §3: no findings; live AI check owned by the user in M4.1/M4.2
- **Skills:** `security-review`
- **Steps:**
  - [x] Implement `src/lib/ai/schemas.ts` (`DocumentAnalysisSchema` with strict field caps and `evidence_quote`).
  - [x] Implement `src/lib/ai/provider.ts` using Vercel AI SDK v6 (`@ai-sdk/google`, `@ai-sdk/openai`), defaulting to `gemini` and switching cleanly via user setting/env config.
  - [x] Implement `src/lib/ai/analyze-document.ts` orchestrating SHA-256 hash check → Stage 1 deterministic parse → Stage 2 `generateText` + `Output.object()` with `<untrusted_document>` framing → Stage 3 `reconciler.ts`.
  - [x] Implement graceful degradation: if the AI call throws (429/500/missing key) on a `.md` upload, still return deterministic `remark` proposals with an `ai_warning` banner.
  - [x] Create `phub-docs/docs/codebase/integrations/` module doc for the AI provider & document orchestrator, update dependent links in `domain/`, and update `INDEX.md`.
  - [x] Run `npm run verify`.
- **Device check (user):** None standalone (verified via mocked tests in M3.5 and live routes in M4.1/M4.2).
- **Acceptance Criteria:** AI has zero DB write access; provider switches via config; `<untrusted_document>` guard and graceful `.md` fallback work; `npm run verify` passes.

#### Task M3.5: Document Pipeline Unit Tests (Parsers, Patcher, Reconciler & Mocked AI)
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Low (offline Vitest suite with mocked AI provider) · **Owner:** Gemini · **Dependencies:** M3.4
- **Status:** `IMPLEMENTED_UNVERIFIED` — 33 files / 525 passed, 0 failed, 0 skipped (80 new tests across `tests/unit/{parsers-patcher,reconciler,analyze-document}.test.ts` on `gemini/m3.5-document-pipeline-tests`); awaiting user coverage summary confirmation.
- **Skills:** `engineering:testing-strategy`
- **Steps:**
  - [x] Add `tests/unit/parsers-patcher.test.ts`: checkbox extraction, LF and CRLF prose byte-preservation during offset patching, idempotent managed sync block re-exports, TXT scanning, and PDF > 10 MB / > 50 pages / scanned-PDF warnings.
  - [x] Add `tests/unit/reconciler.test.ts`: exact fingerprint match, reworded fuzzy match (≥ 0.80 vs. < 0.80), zero duplicates on re-sync, app-ahead preservation, `CONFLICT` & ambiguous flagging (unchecked), and `MISSING_FROM_DOC` safety (unchecked).
  - [x] Add `tests/unit/analyze-document.test.ts`: mocked Gemini & OpenAI providers, unchanged SHA-256 short-circuit (0 AI calls), and graceful `.md` degradation on simulated AI 429/500 error.
  - [x] Update `phub-docs/docs/codebase/testing/` module doc + `INDEX.md`.
  - [x] Run `npm run verify` and report exact test counts.
- **Device check (user):** Confirm test suite coverage summary (pure offline unit tests).
- **Acceptance Criteria:** All parser, patcher, reconciler, and mocked AI pipeline tests pass offline under `npm run verify`.

---

### Milestone M4: Document Sync API Routes & Desktop Review Workflow

#### Task M4.1: Document Sync API Routes (`/api/documents/analyze`, `/apply`, `/[id]/export`)
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** High (auth enforcement, file upload limits, RLS-scoped writes, and export safety) · **Owner:** Claude · **Dependencies:** M0.4, M3.4
- **Status:** `IMPLEMENTED_UNVERIFIED` — `npm run verify`: 35 files / 596 passed, 0 failed (71 new offline tests); `npm run build` OK; security review History §4: no findings; live route / AI check owned by the user (M4.2 walkthrough or a local API call)
- **Skills:** `security-review`
- **Steps:**
  - [x] Build `POST /api/documents/analyze` (`maxDuration` configured): verify auth + project ownership via RLS, validate `.md`/`.txt`/`.pdf` and ≤ 10 MB limit, short-circuit unchanged SHA-256 with 0 AI calls, run `analyze-document.ts`, return Diff Proposal JSON without mutating `tasks`.
  - [x] Build `POST /api/documents/apply`: Zod-validate user-approved proposals (`CREATE`, `UPDATE`, `COMPLETE`, conflict choices `keep_app`/`use_doc`, missing choices `keep_detached`/`archive`), write approved task changes + upsert `project_documents` snapshot under user JWT RLS.
  - [x] Build `GET /api/documents/[id]/export`: verify RLS ownership; return patched `.md` attachment for Markdown docs or Markdown Progress Summary for `.pdf`/`.txt`.
  - [x] Add unit/handler tests for auth rejection (401), oversized/invalid file rejection (400), and Zod payload validation; update `phub-docs/docs/codebase/backend/` (and dependent links in `integrations/` & `database/`) + `INDEX.md`; run `npm run verify` and `npm run build`.
- **Device check (user):** Verify routes via M4.2 UI walkthrough (or quick local API check on Windows PC).
- **Acceptance Criteria:** All three routes enforce auth, RLS, file limits, and strict Zod validation; `/analyze` never writes to `tasks`; `npm run verify` and `npm run build` pass.

#### Task M4.2: Project Documents Panel & Diff Review Modal UI (`/projects/[id]`)
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Medium (approval-safety UX defaults and AI privacy disclosure) · **Owner:** Gemini · **Dependencies:** M2.3, M4.1
- **Status:** `IMPLEMENTED_UNVERIFIED` (`npm run verify` = 37 files / 624 passed, 0 failed; `npm run build` OK; `AGENTS.md` §5 checklists completed; approval-default safety check: Claude review done, no High/Critical findings, 2 Should items fixed, audit-history §5; Desktop browser & live AI walkthrough pending user)
- **Skills:** `design:accessibility-review`, `security-review`
- **Steps:**
  - [x] Build `DocumentSyncPanel.tsx`: `.md`/`.txt`/`.pdf` dropzone (≤ 10 MB client check), clear first-upload AI privacy disclosure banner, synced documents list (last synced time, summary), Re-sync button, and *"Export Updated Markdown"* / *"Export Progress Summary (.md)"* buttons.
  - [x] Build `SyncReviewModal.tsx` strictly per M3.1 contract: grouped sections (`New`, `Completed / Updated`, `Conflicts`, `Missing from Doc`, `Ambiguities`), verbatim `evidence_quote` + `source_location`, **Conflicts & Missing unchecked by default**, explicit *Keep App* / *Use Doc* and *Keep Detached* / *Archive* toggles, inline title/priority edit, AI degradation warning banner, and *Apply Selected*.
  - [x] Wire into `src/app/(app)/projects/[id]/page.tsx` with loading, empty, error, and offline states.
  - [x] Create/update `phub-docs/docs/codebase/frontend/` module doc (and dependent links in `backend/`) + `INDEX.md`.
  - [x] Run `npm run verify`, `npm run build`, and `AGENTS.md` §5 checklists; mark `(Claude review: audit-history §5)` for approval-default safety check.
- **Device check (user):** Upload a sample `.md` file on `/projects/[id]` in Desktop browser → review & apply → re-upload unchanged file (verify 0 AI call message) → complete a task in-app, edit/remove lines in `.md`, re-upload → resolve `CONFLICT` (*Keep App*) and `MISSING_FROM_DOC` (*Keep Detached*) → export patched `.md` and verify user prose is untouched. Repeat read-only export check with a sample `.pdf`.
- **Acceptance Criteria:** Full upload → review → apply → unchanged skip → conflict/missing resolution → safe export cycle works end-to-end on Desktop without corrupting prose or silently deleting tasks.

---

### Milestone M5: Desktop Calendar, Dashboard & Prototype Verification

#### Task M5.1: Desktop Month Calendar & Selected Day Panel (`/calendar`)
- **Priority:** P1 · **Difficulty:** 3 / 5 · **Risk:** Low (UI built on M1.1 local date helpers and M2 CRUD) · **Owner:** Claude (reassigned from Gemini by the user, 2026-12-01) · **Dependencies:** M1.1, M2.2, M2.3
- **Status:** `IMPLEMENTED_UNVERIFIED` (`npm run verify`: 36 files / 617 passed, 0 failed; `npm run build` OK; `design:accessibility-review` applied; browser device check pending)
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Build custom lightweight `MonthGrid.tsx` (`date-fns` + Tailwind CSS, honoring `user_settings.week_starts_on`, prev/next/today controls, badges for due tasks and habit check-ins).
  - [x] Build right-hand `SelectedDayPanel.tsx` showing selected day's due tasks, clickable `fixed_days` habits for that date, `weekly_target` summary bar for that week, and quick-add task form prefilled with `due_date`.
  - [x] Wire `src/app/(app)/calendar/page.tsx` with loading, empty, error, and offline states; update `phub-docs/docs/codebase/frontend/` (and dependent links in `domain/` & `database/`) + `INDEX.md`; run `npm run verify` and `npm run build`.
- **Device check (user):** Open `/calendar` in Desktop browser, switch months and Mon/Sun week start in Settings, check off a habit on today/past day, quick-add a task on a selected date, and verify persistence after reload.
- **Acceptance Criteria:** Tasks and habits render on accurate local `YYYY-MM-DD` dates; check-offs and quick-added tasks persist immediately.

#### Task M5.2: Dashboard Overview (`/`)
- **Priority:** P1 · **Difficulty:** 2 / 5 · **Risk:** Low (read/quick-toggle overview using existing components/domain helpers) · **Owner:** Gemini · **Dependencies:** M2.1, M2.2, M2.3
- **Status:** `IMPLEMENTED_UNVERIFIED` (`npm run verify` — 39 files / 655 tests passed, 0 failed; `npm run build` OK; `AGENTS.md` §5 accessibility, security, and UX copy checklists completed on `gemini/m5.2-dashboard-overview`; awaiting user Desktop browser check)
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Build `TodayPanel.tsx` (overdue + due-today tasks with quick complete + today's habits with quick check-in).
  - [x] Build `ProgressOverview.tsx` (Life Areas & Goals progress bars, 7-day habit consistency metric, and Active Projects progress cards).
  - [x] Wire `src/app/(app)/page.tsx` with helpful empty states (links/CTAs to create first Life Area, Goal, Habit, Project) plus loading, error, and offline states.
  - [x] Update `phub-docs/docs/codebase/frontend/` module doc, bidirectional links, and `INDEX.md`.
  - [x] Run `npm run verify` and `npm run build`.
- **Device check (user):** Open `/` on Desktop both with empty data (new user) and populated data; toggle a habit and task from Today panel and confirm Goal/Project bars update.
- **Acceptance Criteria:** Dashboard renders all 4 overview sections cleanly on Desktop (`≥ 1024px`) with fast refresh and accurate metrics.

#### Task M5.3: Two-Account RLS Security Verification & Live AI Smoke Tests
- **Priority:** P1 · **Difficulty:** 4 / 5 · **Risk:** High (multi-tenant isolation verification across all 9 tables + live AI/export safety) · **Owner:** Claude + User · **Dependencies:** M4.2, M5.1, M5.2
- **Status:** `IMPLEMENTED_UNVERIFIED` (`npm run verify` 39 files / 662 passed, 0 failed; `npm run build` OK; `npm run audit:bundle` PASS; no hosted RLS/grant drift (History §6); RLS matrix on hosted Postgres 252/252 passed (History §7); `B-04` found and fixed, live Gemini pipeline re-run passed on `.md`/`.txt`/`.pdf` (History §8); awaiting the user's in-browser upload check)
- **Skills:** `security-review`, `engineering:testing-strategy`
- **Steps:**
  - [x] Prepare a repeatable two-account RLS verification script/checklist covering SELECT, INSERT, UPDATE, and DELETE isolation between User A and User B across all 9 tables (including cross-tenant `habit_goals` insert rejection). → `npm run rls:check` (`scripts/rls-two-account-check.mjs`, ~230 checks incl. anon) + checklist §2.
  - [x] Run full `npm run verify` and `npm run build` and audit client bundles to confirm zero server-only secrets appear in `.next/static`. → `npm run audit:bundle` (`scripts/audit-client-bundle.mjs`), PASS.
  - [ ] **User:** Run the two-account RLS test against your Supabase Free project and execute live `.md`, `.txt`, and `.pdf` upload → conflict → export walkthrough using Gemini (and OpenAI if configured).
  - [x] Log audit findings and pass/fail results in `phub-docs/docs/audit-history.md` and `phub-docs/report.md`. → History §6–§8; `B-03` (low, open), `B-04` (high, fixed unverified).
- **Device check (user):** Confirm User B cannot read or modify any of User A's rows across all 9 tables, and confirm live `.md`/`.txt`/`.pdf` sync passes all acceptance checks.
- **Acceptance Criteria:** Zero RLS leaks, zero exposed server secrets, zero open High/Critical findings in `report.md`, and all prototype acceptance criteria verified.

#### Task M5.4: Vercel Hobby Deployment & Desktop Prototype Sign-Off
- **Priority:** P1 · **Difficulty:** 2 / 5 · **Risk:** Medium (hosted env configuration and serverless runtime behavior) · **Owner:** Claude + User · **Dependencies:** M5.3
- **Status:** `IN_PROGRESS — Claude + User, branch m0/foundation` (Claude prep re-checked 2026-12-06 after M6.2: `npm run verify` 42 files / 706 passed, `npm run build` OK, `npm run audit:bundle` PASS, checklist updated with an M6.2 smoke step; Claude part first done 2026-12-02: `npm run verify` 40 files / 682 passed, `npm run build` OK, `npm run audit:bundle` PASS; deploy guide + smoke checklist in [m5.4-vercel-deploy-and-smoke-checklist.md](docs/verification/m5.4-vercel-deploy-and-smoke-checklist.md); waiting for your push OK, Vercel/Supabase dashboard steps and live smoke test)
- **Skills:** `security-review`
- **Steps:**
  - [x] Verify Next.js production build settings (`maxDuration` for `/api/documents/analyze`, clean `.env.local.example`, Supabase redirect URLs checklist). `maxDuration = 60` (45 s AI timeout) fits Hobby; no code or config change needed. Function region `fra1` recommended (Supabase is `eu-central-1`).
  - [ ] **User:** Push `m0/foundation`, connect GitHub repo to **Vercel Hobby ($0)**, add env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `AI_DEFAULT_PROVIDER=gemini`, `GEMINI_API_KEY`; OpenAI optional and not configured; no `GEMINI_MODEL_ID` env var — the model id is a constant in `src/lib/ai/provider.ts`), set the Supabase Auth URLs, and trigger deployment.
  - [ ] **User:** Smoke-test the deployed Vercel URL in Desktop Chrome/Edge (login, CRUD, live `.md` & `.pdf` sync, calendar, dashboard, `/goals/[id]`) per the checklist §5.
  - [x] Review all `NEEDS_INVESTIGATION` items (Goal detail hub `/goals/[id]`, Goal-side linking/habit roll-up UX, recurring tasks vs. habits) and decide which become Phase 2 tasks. → User decision 2026-12-06: hub = M5.5; habit roll-up → `DEFERRED` (Phase 2); recurring-vs-habits boundary folded into the `DEFERRED` recurring-tasks item.
  - [ ] Update `phub-docs/context.md` §6 with live prototype status.
- **Device check (user):** Full end-to-end smoke test on the deployed Vercel Hobby URL in Desktop browser.
- **Acceptance Criteria:** Desktop prototype runs live on Vercel Hobby at $0 hosting cost with working Auth, RLS, Life OS CRUD, Calendar, Dashboard, and AI Document Sync.

#### Task M5.5: Goal Detail Hub (`/goals/[id]`) & Goal-Side Linking
- **Priority:** P2 · **Difficulty:** 3 / 5 · **Risk:** Low–Medium (no schema change; UI-only reads/writes under RLS, but touches 8 shared components) · **Owner:** Gemini (implementation, branch `gemini/m5.5-goal-detail-hub`); Claude (integration review + wrap-up after Gemini ran out of tokens) · **Dependencies:** M2.1, M2.2, M2.3, M5.2
- **Origin:** Promoted from the `NEEDS_INVESTIGATION` item "Goal detail hub" (see Deferred & Dropped Items) at the user's request, ahead of the M5.4 review.
- **Status:** `IMPLEMENTED_UNVERIFIED` (`npm run verify`: 40 files / 675 passed, 0 failed; 20 new tests: 11 goal-detail helper + 9 link-schema validation; `npm run build` OK incl. `/goals/[id]`; Claude integration review History §9: no High/Critical, 1 Should fixed; awaiting user Desktop browser check)
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Pure helpers `src/lib/goals/goal-detail-helpers.ts`: link partitions with move detection, project→task double-count guard, project task roll-up, linked-habit metrics, `buildGoalDetailSnapshot` (reusing `buildGoalProgressSummaries`).
  - [x] Zod link schemas: `habitGoalLinkSchema`, `projectGoalLinkSchema`, `taskGoalLinkSchema`, `quickGoalTaskSchema`.
  - [x] `/goals/[id]` page + skeleton + `GoalDetailWorkspace`: progress breakdown, status/progress controls, linked Projects / Tasks / Habits with link, move, unlink (never delete) and quick-add, habit check-ins; loading, empty, error, partial-load and offline states.
  - [x] Cross-app links to `/goals/[id]` from the dashboard, `GoalCard` (*Open hub*), `HabitCard`, `ProjectCard`, `ProjectDetailWorkspace` and `TaskRow`; `ProjectModal` goal/life-area defaults; `TaskRow` optional *Unlink*.
  - [x] Update `phub-docs/docs/codebase/frontend/*`, `testing/vitest-pipeline.md` and `INDEX.md`; run `npm run verify` and `npm run build`.
- **Device check (user):** Open a goal from `/goals` (*Open hub*) and from a dashboard / habit / project / task goal chip. Link, move (from another goal) and unlink a project, a task and a habit; quick-add a task; toggle a habit check-in; confirm progress bars update and unlinked items still exist on `/projects`, `/tasks`, `/habits`. Visit `/goals/<random-uuid>` → *Goal not found*.
- **Acceptance Criteria:** Every goal has a working hub; linking/unlinking never deletes data; progress matches `/goals`; all four view states render cleanly on Desktop.

---

### Milestone M6: Daily-Use Polish & Multi-Document Project Intelligence

> **Origin & merge hygiene:** User Desktop review on 2026-12-06. Gemini built `M6.1`, `M6.3`, and `M6.4` on stacked `gemini/*` branches; Claude built `M6.2` on `m0/foundation` strictly inside `DocumentSyncPanel.tsx` / `SyncReviewModal.tsx` / `SynthesisReviewModal.tsx` + backend routes/schema, resulting in zero code conflicts.

#### Task M6.1: Project Detail & Tasks UX Overhaul (`/projects/[id]` & `/tasks`)
- **Priority:** P2 · **Difficulty:** 2 / 5 · **Risk:** Low (UI-only layout, grouping, and default filter changes; no schema/API changes) · **Owner:** Gemini · **Dependencies:** M2.3, M5.5
- **Status:** `IMPLEMENTED_UNVERIFIED` — Gemini (`gemini/m6.1-projects-tasks-ux`): `npm run verify` 40 files / 690 passed (0 failed, +8 new `project-helpers` tests); `npm run build` OK (Turbopack, 16 routes); `AGENTS.md` §5 checklists completed; awaiting Desktop browser verification.
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Widen `src/app/(app)/layout.tsx` workspace container from `max-w-4xl` to `max-w-6xl`.
  - [x] On `/projects/[id]`, hide completed & archived tasks by default so open tasks appear first; add collapsible *"Completed (N)"* and *"Archived (N)"* sections, and show `Goals › [Goal] › [Project]` breadcrumb when linked. Leave `DocumentSyncPanel` untouched.
  - [x] Redesign the `/projects/[id]` **Quick-add task** bar into a 2-row layout with visible labels (Row 1: full-width title; Row 2: 3-col Milestone / Priority / Due date) to fix cramped inputs and truncated date fields.
  - [x] On `/tasks`, default filter to `Open`, group project tasks by **Project** inside collapsible accordions (chevron + open count + progress + sibling `Open project` link, no nested interactive elements), separate **Standalone Tasks** (`project_id = null`) into their own section, and quiet down `TaskRow` pill clutter into clean inline metadata + 1–2 clickable context chips.
  - [x] Add `status: "open"` filter support, `splitTasksByCompletion`, and `groupTasksByProject` in `src/lib/projects/project-helpers.ts` with unit tests in `tests/lib/projects/project-helpers.test.ts`; update affected `phub-docs/docs/codebase/*` docs, `INDEX.md`, `implementation-plan.md`, and `report.md`; run `npm run verify` + `npm run build`.
- **Device check (user):** Open `/projects/[id]` (with mostly-done tasks) and `/tasks` in Desktop browser; confirm open tasks lead, completed/archived tasks stay collapsed, Quick-add looks clean, and `/tasks` groups projects cleanly behind expandable arrows with standalone tasks separated.
- **Acceptance Criteria:** Zero buried open tasks on populated projects; clean, non-truncated Quick-add form; scannable project accordions + standalone section on `/tasks`.

#### Task M6.2: Multi-Document Project Synthesis (Open Tasks + Proposed Project Description)
- **Priority:** P2 · **Difficulty:** 4 / 5 · **Risk:** High (new AI prompt over several private documents, a new schema column, and a new write path that must keep the approve-first, RLS and stale-guard invariants) · **Owner:** Claude · **Dependencies:** M4.1, M4.2, M5.3
- **Status:** `IMPLEMENTED_UNVERIFIED` (`npm run verify` 42 files / 706 passed, 0 failed; 24 new offline tests; `npm run build` OK; `npm run audit:bundle` PASS; migration `20261206104800_project_description` applied to the hosted dev project, security advisor unchanged (only `B-03`); Claude security self-review History §10: no High/Critical; awaiting your Desktop browser + live AI check)
- **Skills:** `security-review`
- **Steps:**
  - [x] Migration: add nullable `projects.description text` (≤ 2000 chars, CHECK); apply to the hosted dev project (user OK 2026-12-06) and regenerate `src/types/database.ts`.
  - [x] `POST /api/documents/analyze` with `mode=synthesis`: up to 5 inputs (stored `document_ids` of this project read under RLS + transient uploads), ONE AI call over all of them (each in its own `<untrusted_document>`), verbatim-quote check, open tasks only, deduplicated against **all** project tasks (incl. archived), plus an optional proposed description. Writes nothing.
  - [x] `POST /api/documents/apply` with `mode=synthesis`: Zod-validated approved CREATEs (unlinked tasks) + an optional description update guarded by the description the AI saw (`409 stale_proposal` if it changed). The single-document path stays byte-for-byte the same (hash-skip, CRLF-safe export, provenance).
  - [x] UI (only `DocumentSyncPanel.tsx` / `SyncReviewModal.tsx` + new sibling `SynthesisReviewModal.tsx`): tick stored documents and/or *Add files* → *Synthesize Selected*; review open tasks + the description change (**unchecked by default**, explicit approval) → *Apply Selected*. `SyncReviewModal.tsx` only gained `export` on `ProposalCard`.
  - [x] Offline tests (mocked AI) for the synthesis orchestrator, both handler modes and the schemas; update `backend/`, `integrations/`, `frontend/`, `database/` codebase docs + `INDEX.md`; run `npm run verify` and `npm run build`.
- **Device check (user):** On `/projects/[id]` select 2–3 synced documents (plus one new file), run *Synthesize Selected* → review: no duplicates of existing tasks, every task has a quote, description change unchecked → apply some tasks with and without the description → confirm `/projects/[id]` and `/tasks`. Re-sync one document afterwards and confirm the single-document flow (unchanged skip, export) still works.
- **Acceptance Criteria:** One AI call synthesizes open tasks across several documents without duplicating existing tasks; nothing is written without approval; `projects.description` only changes when the user ticks it and it was not edited meanwhile; single-document sync is unchanged.

#### Task M6.3: Calendar Redesign (`/calendar`) & Circular Progress Visuals
- **Priority:** P2 · **Difficulty:** 3 / 5 · **Risk:** Low (UI/CSS redesign + lightweight reusable SVG ring component on existing M1.1/M5.1 data) · **Owner:** Gemini · **Dependencies:** M5.1, M5.2, M6.1
- **Status:** `IMPLEMENTED_UNVERIFIED` — Gemini (`gemini/m6.3-calendar-progress-rings`): `npm run verify` 41 files / 698 passed (0 failed, +8 new `ProgressRing` unit tests in `tests/components/ui/progress-ring.test.tsx`); `npm run build` OK (Turbopack, 16 routes); `AGENTS.md` §5 checklists completed; awaiting Desktop browser verification.
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Add light/dark semantic tokens `--success`, `--warning`, `--ring-track` in `src/app/globals.css`, and build a reusable lightweight SVG **`ProgressRing`** (`xs`/`sm`/`md`/`lg`) component with accessible `role="progressbar"` + visible percentage/fraction text and unit tests.
  - [x] Re-imagine `/calendar` (`CalendarWorkspace`, `MonthGrid`, `SelectedDayPanel`, `calendar/loading.tsx`): calmer hairline grid, `opacity-45` out-of-month cells, unified segmented prev/next stepper, max 2 compact cell cues (`xs` habit ring + task dot/count), day summary header, cleaner toggle rows, clickable Project/Goal micro-chips on due tasks, and live `Open Habits →` link on weekly targets while preserving all keyboard/ARIA grid navigation.
  - [x] Roll out `ProgressRing`, overdue `CalendarClock` icon, and consistent directional arrows (`ArrowRight`/`ChevronRight` micro-interactions) across `ProgressOverview`, `GoalCard`, `GoalDetailWorkspace`, `ProjectCard`, `ProjectDetailWorkspace`, and `HabitCard`.
  - [x] Update `phub-docs/docs/codebase/frontend/*`, `testing/vitest-pipeline.md`, `INDEX.md`, `implementation-plan.md`, and `report.md`; run `npm run verify` + `npm run build`.
- **Device check (user):** Inspect `/calendar`, `/`, `/goals`, `/goals/[id]`, `/projects`, `/projects/[id]`, and `/habits` in Desktop browser (light & dark themes) and confirm the visual refresh feels cleaner, calmer, and easier to scan.
- **Acceptance Criteria:** Calendar and progress visuals look cohesive and scannable in both themes while preserving keyboard navigation and local-date accuracy.

#### Task M6.4: Natural Flow Polish (Sidebar Grouping & Progressive Disclosure on Goals)
- **Priority:** P2 · **Difficulty:** 2 / 5 · **Risk:** Low (UI-only sidebar grouping and progressive disclosure on Goals; no URL, schema, or API changes) · **Owner:** Gemini · **Dependencies:** M6.3
- **Status:** `IMPLEMENTED_UNVERIFIED` — Gemini (`gemini/m6.4-natural-flow-polish`): `npm run verify` 41 files / 698 passed (0 failed, 0 skipped); `npm run build` OK (Turbopack, 16 routes); `AGENTS.md` §5 checklists completed; awaiting Desktop browser verification.
- **Skills:** `design:accessibility-review`
- **Steps:**
  - [x] Group `src/components/layout/Sidebar.tsx` into two subtle labeled sections: **Daily** (`Dashboard`, `Calendar`, `Tasks`, `Habits`) and **Plan** (`Goals`, `Projects`), preserving all existing URLs and keyboard/mobile nav.
  - [x] Apply progressive disclosure on Goals: collapse the 3 permanent "Link existing…" inline forms in `GoalDetailWorkspace.tsx` behind compact `+ Link existing` toggle buttons in each section header, and remove the permanent `Auto | Manual` segmented toggle from `GoalCard.tsx` footer (keeping it on `/goals/[id]` and `GoalModal`).
  - [x] Update affected `phub-docs/docs/codebase/frontend/*`, `INDEX.md`, `implementation-plan.md`, and `report.md`; run `npm run verify` + `npm run build`.
- **Device check (user):** Verify Sidebar Daily/Plan grouping and keyboard nav, `/goals` cards without footer Auto/Manual clutter, and `/goals/[id]` `+ Link existing` toggle buttons.
- **Acceptance Criteria:** Calmer visual hierarchy across navigation and Goals with zero broken links or removed capabilities.

---

### Deferred & Dropped Items (Tracked — Do Not Start in Phase 1)

**`NEEDS_INVESTIGATION` (Future UX / domain polish — investigate after Phase 1 core):**
- **Holistic UX Flow & Mental-Model Simplification ("Natural Flow"):** `NEEDS_INVESTIGATION` (added 2026-12-06; first wave shipped as Task M6.4) — Step back from per-screen polish and walk the whole app as one daily flow (Dashboard → Goals → Projects/Docs → Tasks → Calendar → Habits): which concepts a solo user must hold in their head (Life Area, Goal, Project, Task, Habit, Document, milestone), where the same action lives in two places, and which screens could merge or hand off more naturally. Output is a short proposal (keep / merge / hide), not code; decide after M6 lands and 1–2 weeks of daily use.
- **Closed by the M5.4 review (2026-12-06, user decision):** *Goal detail hub & goal-side linking* → shipped as Task M5.5. *Habit roll-up* → moved to `DEFERRED` (Phase 2) below. *Recurring tasks vs. habits boundary* → folded into the `DEFERRED` recurring-tasks item below; no separate task.

**`DEFERRED` (Phase 2+ — post-prototype backlog):**
- **Habit roll-up into Goal `auto` progress:** `DEFERRED` (Phase 2, M5.4 review 2026-12-06) — decide after 1–2 weeks of daily use: if the separate `7d habits` line on `/goals` and `/goals/[id]` feels enough, drop it; if not, add an opt-in per-goal habit weight (`goals` column → migration + `goal-progress.ts` change; Claude-owned).
- **Recurring tasks (`rrule-temporal`):** `DEFERRED` (Phase 2) — when designed, keep them distinct from Habits: Habits = streaks/consistency with no overdue pile-up; Recurring Tasks = due-date obligations that stay overdue until done and spawn the next occurrence. (Folds in the former "Recurring tasks vs. habits UX boundary" investigation, closed 2026-12-06.)
- **Android-Only Companion PWA (Chrome WebAPK + `< 768px` bottom-tab UI):** `DEFERRED` — waits until Desktop prototype is validated in daily use.
- **Supabase Realtime live sync (Desktop ↔ Android):** `DEFERRED` — unnecessary complexity for Phase 1 single-browser prototype.
- **FCM Web Push reminders, Capacitor Android wrapper & PowerSync offline SQLite:** `DEFERRED` — add only if Play Store presence, widgets, or offline Android logging is needed later.
- **Scanned/image-only PDF multimodal fallback, persisted sync history/undo, AI semantic tie-breaker, dedicated `milestones` table & Tauri v2 local file watcher:** `DEFERRED` — keep Phase 1 sync pipeline lean and stateless.
- **Conversational AI Assistant (`pgvector` / tool-calling) or MCP server endpoint:** `DEFERRED` — post-prototype expansion.
- **Google OAuth, JSON workspace backup/export, BYOK encrypted keys, two-way Google Calendar sync, subgoals/KPI metrics & 30-day charts:** `DEFERRED` — Phase 2 quality-of-life features.

**`DROPPED` (Explicitly out of scope):**
- **iOS, macOS native apps, Apple Watch & Safari PWA workarounds:** `DROPPED` — explicitly excluded by Desktop → Android-only platform strategy.
- **Multi-user team workspaces, roles & SSO:** `DROPPED` — ProductivityHub is a personal solo Life OS.
- **Direct mutation of binary `.pdf`/`.docx` files or silent auto-overwriting of local source files:** `DROPPED` — prohibited by Guardrail 2 for data safety.

---

## §4 Research, Design Proposals & Future Plans Index

- **Codebase Documentation Index & Rules:** [docs/codebase/INDEX.md](docs/codebase/INDEX.md) · [TEMPLATE.md](docs/codebase/TEMPLATE.md) · [MAINTENANCE.md](docs/codebase/MAINTENANCE.md)
- **Market & Technical Research:** [docs/research/RESEARCH.md](docs/research/RESEARCH.md)
- **Original Pre-Workflow Spec (Archived Reference):** [docs/research/initial-implementation-plan.md](docs/research/initial-implementation-plan.md)
- **Core Algorithm Design Doc (M3.1, approved 2026-11-30):** [docs/design/document-sync-design.md](docs/design/document-sync-design.md)
- **Phase 2 Roadmap Summary:** Android-only Chrome WebAPK (`Today`, `Habits`, `Goals`, `Calendar` agenda) + ~40-line Supabase Realtime listener on the exact same 9-table Supabase PostgreSQL backend (see [initial-implementation-plan.md](docs/research/initial-implementation-plan.md) §9).
