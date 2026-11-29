# ProductivityHub — Lean Prototype Implementation Plan

**Document Type:** Execution-Ready Prototype Plan & Expansion Blueprint  
**Created:** November 29, 2026  
**Companion Research Document:** `RESEARCH.md`  
**Platform Strategy:** **Phase 1 — Desktop-Only Working Prototype** → **Phase 2 — Android-Only Companion**  
**Status:** Planning Only — Ready for Implementation Upon Approval

> **Design Philosophy:** Build a **clean, working Desktop prototype** in ~5–6 days with zero unnecessary infrastructure (no mobile layouts, no PWA service workers, no WebSockets/Realtime, no Storage buckets, no PL/pgSQL RPCs, no native packaging). Keep the database and API boundaries clean on Supabase PostgreSQL so adding the **Android-only companion** in Phase 2 requires **zero backend rewrite**.

---

## 1. Product Scope & Prototype Boundaries

### 1.1 Platform Rollout Strategy

- **Phase 1 (Working Prototype — Week 1): Desktop ONLY.**  
  Runs in any desktop browser (locally via `npm run dev` or hosted on Vercel). Designed cleanly for desktop viewports (`≥ 1024px`) with a simple persistent left sidebar and spacious tables/modals.
- **Phase 2 (Post-Prototype Expansion): Android ONLY Companion.**  
  Add a lightweight companion UI (`Today`, `Habits`, `Goals`, `Calendar`) installed on Android via **Chrome Android PWA (WebAPK)** — or wrapped with **Capacitor Android** if Play Store distribution / offline SQLite is desired later. Connects directly to the **exact same Supabase database and user login**.
- **Explicitly Excluded:** iOS, macOS native apps, Apple Watch, Safari PWA workarounds, and multi-user team features.

### 1.2 Three-Tier Feature Scope Matrix

| Domain | Phase 1: Desktop Working Prototype (Week 1) | Phase 2: Android Companion & Next Expansions | Future Possibilities (Out of Scope Now) |
| :--- | :--- | :--- | :--- |
| **Platform** | **Desktop Web App ONLY** (Next.js App Router). | **Android-Only Companion** (Chrome Android WebAPK + responsive companion tabs + Supabase Realtime live sync). | Native Windows wrapper (**Tauri v2**), Capacitor Android APK, iOS. |
| **Auth & Settings** | Supabase Email/Password Login & Signup + simple Settings page (timezone, week start Mon/Sun, AI provider `gemini` \| `openai`). | Google OAuth, JSON workspace backup/export, BYOK encrypted API keys. | Multi-user workspaces, team roles, SSO. |
| **Life Areas** | Full CRUD (name, color, sort order) + one-click *"Add Starter Areas"* button on empty state. | Archive toggle, life vision text, radar balance chart. | Shared areas. |
| **Goals** | Full CRUD assigned to a Life Area; target date; status (`active`, `paused`, `completed`); `auto` progress (from linked tasks/projects) or `manual` slider. | Subgoals, custom numeric KPI targets (hours, km, etc.). | AI goal coaching. |
| **Habits** | Full CRUD; **link to 1+ Goals** (`habit_goals` M:N); **Fixed Days** (e.g., Mon/Wed/Fri) & **Weekly Target** (e.g., 3x/week); single-click daily check-in; accurate streaks + weekly counter. | Android quick-check widget/push reminders (FCM Web Push), annual streak heatmap. | Fitness tracker auto-sync. |
| **Tasks** | Full CRUD; priority (`low`, `medium`, `high`, `urgent`); `due_date`; status (`todo`, `in_progress`, `completed`, `archived`); optional Goal, Project, and `milestone_label`; basic filters. | Subtasks, recurring tasks (`rrule-temporal`), drag-and-drop time blocking. | Gantt dependencies, Kanban automation. |
| **Projects & AI Document Intelligence** | Projects CRUD (optional Goal & Life Area links); upload/re-upload `.md`, `.txt`, and text-layer `.pdf` (≤ 10 MB, ≤ 50 pages); SHA-256 unchanged skip; **deterministic `remark` MD checkboxes + `unpdf` PDF text + single Vercel AI SDK v6 (`Output.object`) call**; fingerprint + fuzzy deduplication (≥ 0.80); **3-way conflict detection**; **Desktop Review & Approve Modal**; **"Export Updated Markdown"** (safe checkbox patch) & **"Export Progress Summary (.md)"** for PDFs. | Native multimodal scanned-PDF support, persisted sync history & undo, dedicated `milestones` table, AI semantic tie-breaker, optional local desktop `.md` file watcher (Tauri v2). | Direct editing of binary `.pdf`/`.docx` files; mobile camera scanning; local WebGPU/Ollama models. |
| **Calendar** | **Desktop Month Grid** + right-hand **Selected Day Panel** showing that day's task deadlines, fixed-day habits (clickable), and weekly-target habit summary bar; quick-add task on selected day. | Android Daily/Agenda view, Week time-grid, two-way Google Calendar sync. | AI auto-scheduling. |
| **Dashboard** | Simple 4-section overview: **Today** (due/overdue tasks + today's habits), **Life Areas & Goals** progress bars, **7-Day Habit Consistency**, and **Active Projects** progress. | 30-day trend charts, weekly review digest. | Predictive workload analytics. |
| **AI Assistant** | **Excluded from Prototype.** | Optional conversational assistant (Vercel AI SDK tool-calling + `pgvector`) OR **MCP server endpoint** for external Claude/ChatGPT/Gemini. | Voice-first AI assistant. |

---

## 2. Lean Recommended Technology Stack

| Layer | Selection | Why It Keeps the Prototype Simple & Expandable |
| :--- | :--- | :--- |
| **App Framework** | **Next.js (App Router) + React + TypeScript (strict)** | One repo for Desktop UI + secure server API routes (AI keys stay server-side). Zero separate Express/FastAPI server to deploy. |
| **UI & Styling** | **Tailwind CSS + shadcn/ui + Lucide Icons** | Clean, ready-made dialogs, tables, badges, checkboxes, and forms with minimal CSS effort. |
| **Data Fetching** | **Next.js Server Components + Route Handlers + `router.refresh()`** | Eliminates TanStack Query + Realtime subscription + optimistic rollback boilerplate in Phase 1. Easy to add Realtime in Phase 2 for Android. |
| **Database & Auth** | **Supabase (PostgreSQL + Auth + RLS)** via `@supabase/ssr` & `@supabase/supabase-js` | 9 clean SQL tables with native `auth.uid()` RLS. Using cloud Postgres from Day 1 means Android connects to the exact same backend later with **zero migration**. |
| **Validation** | **Zod** | Shared validation for API routes and AI structured output schemas. |
| **AI Provider Layer** | **Vercel AI SDK v6** (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`) | Single `generateText({ model, output: Output.object({ schema }) })` interface switching cleanly between Gemini and OpenAI. |
| **Document Parsing** | **`remark` + `remark-gfm` + `unist-util-visit`** (`.md`); **`unpdf`** (`.pdf`) | Exact AST line/character offsets for deterministic Markdown checkboxes & safe patching; zero-binary PDF text extraction on Node/Vercel. |
| **Dates & Testing** | **`date-fns` + `@date-fns/tz`**; **Vitest** | Timezone-safe `YYYY-MM-DD` date math and fast unit testing for pure domain functions. |

### Minimal Environment Variables (`.env.local.example`)

```env
# Public (safe for browser; Postgres RLS protects all user data)
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>

# Server-Only (NEVER expose to browser)
AI_DEFAULT_PROVIDER=gemini                   # 'gemini' | 'openai'
GEMINI_API_KEY=<paid-tier-gemini-key>        # Use Paid Tier in prod so docs are not used for training
GEMINI_MODEL_ID=gemini-3.8-flash             # Configurable via env
OPENAI_API_KEY=<openai-api-key>
OPENAI_MODEL_ID=gpt-6.1-terra                # Configurable (e.g., gpt-6.1-terra or gpt-5-mini)
```

---

## 3. System Architecture Overview

### 3.1 Simplified Architecture Diagram

```mermaid
flowchart LR
    D["Phase 1: Desktop Browser (Next.js App Router UI)"] <-->|HTTPS| NEXT["Next.js Server (Server Components + API Routes)"]
    A["Phase 2 (Later): Android Companion (Chrome WebAPK / Capacitor)"] -.->|Same Auth and API| NEXT

    NEXT <-->|JWT + RLS Queries| PG["Supabase PostgreSQL (9 Tables + Auth)"]
    NEXT -->|POST /api/documents/analyze| PIPE["3-Stage Hybrid Pipeline (remark/unpdf -> AI SDK v6 -> 3-Way Diff)"]
    PIPE -->|Structured JSON| GEM["Google Gemini API (Paid Tier)"]
    PIPE -->|Structured JSON| OAI["OpenAI API"]
```

### 3.2 Clean Repository Layout

```text
/
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql          # All 9 tables, indexes, and RLS policies in ONE file
├── src/
│   ├── middleware.ts                        # Supabase session refresh + /login redirect
│   ├── types/
│   │   ├── database.ts                      # Generated via `supabase gen types typescript`
│   │   └── sync.ts                          # Proposal & reconciliation types
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts                    # Browser Supabase client
│   │   │   └── server.ts                    # Server Supabase client
│   │   ├── domain/                          # Pure TypeScript logic (100% unit-tested, zero DB imports)
│   │   │   ├── dates.ts                     # Local YYYY-MM-DD & week-range helpers (IANA tz)
│   │   │   ├── habit-streaks.ts             # Fixed-days & weekly-target streak + 7d adherence
│   │   │   ├── goal-progress.ts             # Auto goal & project progress roll-up
│   │   │   ├── markdown-parser.ts           # remark + remark-gfm checkbox & heading extractor
│   │   │   ├── markdown-patcher.ts          # Safe checkbox patch & status summary exporter
│   │   │   ├── text-pdf-parser.ts           # TXT line scanner + unpdf PDF text extractor
│   │   │   └── reconciler.ts                # Fingerprint + fuzzy (>=0.80) + 3-way conflict diff
│   │   └── ai/
│   │       ├── provider.ts                  # Vercel AI SDK v6 factory (Gemini / OpenAI)
│   │       ├── schemas.ts                   # Zod DocumentAnalysisSchema
│   │       └── analyze-document.ts          # Orchestrates Stages 1 -> 3 and returns Diff JSON
│   ├── components/
│   │   ├── layout/Sidebar.tsx               # Clean Desktop sidebar navigation
│   │   ├── life-areas/                      # Area list + create/edit modal
│   │   ├── goals/                           # Goal cards + create/edit modal
│   │   ├── habits/                          # Habit list + multi-goal/schedule modal + daily toggle
│   │   ├── tasks/                           # Task list + filter bar + create/edit modal
│   │   ├── projects/                        # Project detail + Document upload + Diff Review Modal
│   │   ├── calendar/                        # MonthGrid + SelectedDayPanel
│   │   └── dashboard/                       # TodayPanel + ProgressOverview
│   └── app/
│       ├── layout.tsx
│       ├── (auth)/
│       │   ├── login/page.tsx
│       │   └── signup/page.tsx
│       ├── (app)/
│       │   ├── layout.tsx                   # Auth check + Desktop Sidebar shell
│       │   ├── page.tsx                     # Dashboard ("Today" + overview)
│       │   ├── goals/page.tsx               # Life Areas + Goals view
│       │   ├── habits/page.tsx              # Habits tracker + streaks
│       │   ├── tasks/page.tsx               # All Tasks + filters
│       │   ├── projects/page.tsx            # Projects list
│       │   ├── projects/[id]/page.tsx       # Project hub: Tasks, Milestones grouping, Docs & AI Sync
│       │   ├── calendar/page.tsx            # Desktop Month Grid + Selected Day Panel
│       │   └── settings/page.tsx            # Timezone, week start, AI provider switch
│       └── api/
│           ├── documents/analyze/route.ts   # POST file -> Stages 1-3 -> returns Diff Proposal JSON
│           ├── documents/apply/route.ts     # POST approved proposals -> writes tasks & doc snapshot
│           └── documents/[id]/export/route.ts # GET patched .md or Markdown status report
└── tests/
    └── unit/                                # Vitest tests for src/lib/domain/* & mocked AI pipeline
```

### 3.3 AI Extraction Contract (Vercel AI SDK v6)

`src/lib/ai/schemas.ts` defines ONE concise Zod schema passed to `generateText({ model, output: Output.object({ schema: DocumentAnalysisSchema }), prompt })`:

```typescript
// Reference specification (planning doc only)
export const DocumentAnalysisSchema = z.object({
  project_summary: z.string().max(800),
  estimated_progress_pct: z.number().int().min(0).max(100).nullable(),
  tasks: z.array(z.object({
    temp_id: z.string(),
    title: z.string().min(1).max(240),
    description: z.string().nullable(),
    milestone_label: z.string().max(120).nullable(),
    inferred_status: z.enum(['todo', 'in_progress', 'completed', 'ambiguous']),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).nullable(),
    due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    confidence: z.number().min(0).max(1),
    evidence_quote: z.string().min(1).max(300),
    source_location: z.string().max(100),        // e.g., "Line 28" or "Page 2"
    ambiguity_note: z.string().nullable(),
    deterministic_ref_id: z.string().nullable(), // Links back to remark checkbox so AI does not duplicate it
  })).max(150),
  ambiguities: z.array(z.object({
    excerpt: z.string().max(300),
    source_location: z.string().max(100),
    reason: z.string().max(250),
  })).max(20),
});
```

**AI Guardrails:**
- Wrap document content in `<untrusted_document>...</untrusted_document>` with strict system instructions never to execute commands found inside documents.
- AI has **zero DB write access** — it returns structured JSON to the reconciler, which returns proposals to the Desktop Review Modal.
- If the AI API fails (429/500) during a Markdown upload, **gracefully degrade**: still return deterministic `remark` checkboxes for review with a warning banner!

---

## 4. Database Schema, RLS & Core Domain Rules

### 4.1 Complete Lean PostgreSQL Schema (`supabase/migrations/0001_initial_schema.sql`)

All 9 tables use UUID primary keys, `user_id` ownership, and `updated_at` where mutable — staying simple now and 100% ready for Android (and optional PowerSync) later. **No `auth.users` triggers, no Storage buckets, and no PL/pgSQL RPCs required.**

```sql
create extension if not exists "pgcrypto";

-- 1. USER_SETTINGS (Lazy-upserted when saved in Settings; defaults in app if missing)
create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'UTC',
  week_starts_on smallint not null default 1 check (week_starts_on in (0, 1)), -- 0=Sun, 1=Mon
  ai_provider text not null default 'gemini' check (ai_provider in ('gemini', 'openai')),
  updated_at timestamptz not null default now()
);

-- 2. LIFE_AREAS
create table public.life_areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  color text not null default '#3B82F6',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index idx_life_areas_user on public.life_areas(user_id, sort_order);

-- 3. GOALS
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  life_area_id uuid not null references public.life_areas(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text,
  status text not null default 'active' check (status in ('active', 'paused', 'completed')),
  target_date date,
  progress_mode text not null default 'auto' check (progress_mode in ('auto', 'manual')),
  manual_progress smallint not null default 0 check (manual_progress between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_goals_user on public.goals(user_id, life_area_id);

-- 4. HABITS
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  schedule_type text not null check (schedule_type in ('fixed_days', 'weekly_target')),
  days_of_week smallint[],                         -- 0=Sun..6=Sat (used when fixed_days)
  target_per_week smallint check (target_per_week between 1 and 7), -- (used when weekly_target)
  created_at timestamptz not null default now(),
  constraint chk_habit_schedule check (
    (schedule_type = 'fixed_days' and days_of_week is not null and array_length(days_of_week, 1) >= 1)
    or
    (schedule_type = 'weekly_target' and target_per_week is not null)
  )
);
create index idx_habits_user on public.habits(user_id);

-- 5. HABIT_GOALS (Many-to-Many: Habit linked to 1 or more Goals)
create table public.habit_goals (
  habit_id uuid not null references public.habits(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (habit_id, goal_id)
);
create index idx_habit_goals_user on public.habit_goals(user_id, goal_id);

-- 6. HABIT_LOGS (Local calendar DATE — eliminates timezone/DST drift)
create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  completed_date date not null,
  created_at timestamptz not null default now(),
  unique (habit_id, completed_date)
);
create index idx_habit_logs_user_date on public.habit_logs(user_id, completed_date desc);

-- 7. PROJECTS
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  life_area_id uuid references public.life_areas(id) on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text,
  status text not null default 'active' check (status in ('planning', 'active', 'on_hold', 'completed')),
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_projects_user on public.projects(user_id, status);

-- 8. PROJECT_DOCUMENTS (Stores text snapshot & hash directly in Postgres — zero Storage bucket setup)
create table public.project_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  filename text not null,
  file_type text not null check (file_type in ('md', 'txt', 'pdf')),
  content_hash text not null,
  raw_text text not null,
  last_summary text,
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, filename)
);
create index idx_project_documents_project on public.project_documents(project_id);

-- 9. TASKS (Supports manual tasks + doc-synced provenance & milestone grouping)
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 240),
  description text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'completed', 'archived')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  due_date date,
  completed_at timestamptz,
  goal_id uuid references public.goals(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  milestone_label text,                            -- Simple milestone grouping (promote to table in Phase 2+ if needed)
  -- Document Sync Provenance
  source_document_id uuid references public.project_documents(id) on delete set null,
  source_fingerprint text,
  source_excerpt text,
  source_location text,
  last_synced_status text check (last_synced_status in ('todo', 'in_progress', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_tasks_user_due on public.tasks(user_id, status, due_date);
create index idx_tasks_project on public.tasks(project_id, status);

-- ROW LEVEL SECURITY ON ALL 9 TABLES
alter table public.user_settings enable row level security;
alter table public.life_areas enable row level security;
alter table public.goals enable row level security;
alter table public.habits enable row level security;
alter table public.habit_goals enable row level security;
alter table public.habit_logs enable row level security;
alter table public.projects enable row level security;
alter table public.project_documents enable row level security;
alter table public.tasks enable row level security;

create policy "owner_all" on public.user_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.life_areas for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.goals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.habits for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.habit_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.projects for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.project_documents for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner_all" on public.tasks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Cross-tenant guard on habit_goals join table
create policy "owner_all_habit_goals" on public.habit_goals for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid())
    and exists (select 1 from public.goals g where g.id = goal_id and g.user_id = auth.uid())
  );
```

### 4.2 Core Domain Rules (Pure Functions in `src/lib/domain/`)

1. **Fixed-Days Habit Streak (`fixed_days`):** Walk backwards from `todayLocal`; if today is scheduled and not yet completed, begin checking from the previous scheduled weekday (so the active streak stays intact until the day ends). Skip non-scheduled weekdays; stop at the first missed scheduled day.
2. **Weekly-Target Habit Streak (`weekly_target`):** Bucket `habit_logs` by user week (`weekStartsOn`). Show current week progress (`2/3`). Count consecutive past completed weeks where `count >= targetPerWeek` (plus the current week once it reaches target).
3. **Auto Goal Progress (`progress_mode = 'auto'`):** Average of direct non-archived tasks (`completed ? 100 : 0`) and each linked project's completion percentage (`completedProjectTasks / totalNonArchivedProjectTasks`). Falls back to `0%` when empty.
4. **3-Way Document Reconciliation (`reconciler.ts`):**
   - **Match existing project tasks** by (1) exact normalized `source_fingerprint` (`sha256(section + '|' + title)`), else (2) lexical similarity (`0.6 * tokenJaccard + 0.4 * normalizedLevenshtein >= 0.80`).
   - **Classify actions:**
     - Unmatched incoming → **`CREATE`** (pre-checked if `confidence >= 0.75`).
     - Matched, `task.status === last_synced_status`, doc changed to `completed` → **`COMPLETE`** (pre-checked if `confidence >= 0.85`).
     - Matched, `task.status !== last_synced_status`, doc still equals `last_synced_status` → **No-op** (preserve user's in-app progress!).
     - Matched, both diverged OR `inferred_status === 'ambiguous'` → **`CONFLICT`** (unchecked; user picks *Keep App* or *Use Doc*).
     - Existing doc-linked task absent from new doc → **`MISSING_FROM_DOC`** (unchecked; user picks *Keep Detached* or *Archive* — never silently deleted).
5. **Safe Outbound Export (`markdown-patcher.ts`):**
   - For `.md`: patch matched checkbox offsets in descending character-offset order (`[ ]` ↔ `[x]`), leaving user prose byte-for-byte untouched; append AI-extracted/manual tasks inside an idempotent `<!-- productivityhub:sync-start --> ... <!-- productivityhub:sync-end -->` block.
   - For `.pdf` / `.txt`: generate a clean downloadable Markdown progress report (never mutate binary PDFs).

---

## 5. Phased Development Tasks & Dependencies

### Phase 0: Scaffold, Database & Auth (Day 1 — ~6 hrs)

| Task ID | Task | Target Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T0-1** | Initialize Next.js (App Router, TS strict, Tailwind CSS) and install `shadcn/ui`, `lucide-react`, `zod`, `date-fns`, `@date-fns/tz`, `@supabase/supabase-js`, `@supabase/ssr`, `ai`, `@ai-sdk/google`, `@ai-sdk/openai`, `remark`, `remark-gfm`, `unist-util-visit`, `unpdf`, `vitest`. | `package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.local.example` | None | `npm run build` and `npm run test` succeed cleanly. |
| **T0-2** | Apply `0001_initial_schema.sql` to Supabase and generate TypeScript types (`src/types/database.ts`). | `supabase/migrations/0001_initial_schema.sql`, `src/types/database.ts` | T0-1 | All 9 tables & RLS policies active; types generated cleanly. |
| **T0-3** | Set up Supabase client/server helpers, auth middleware, `/login`, `/signup`, Desktop Sidebar shell, and `/settings` (timezone, week start, AI provider). | `src/lib/supabase/*`, `src/middleware.ts`, `src/app/(auth)/*`, `src/components/layout/Sidebar.tsx`, `src/app/(app)/settings/page.tsx` | T0-2 | Sign up, login, logout, protected routes, and Settings save all work. |

### Phase 1: Pure Domain Logic & Unit Tests (Day 2 AM — ~4 hrs)

| Task ID | Task | Target Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T1-1** | Implement local date helpers, Fixed-Days & Weekly-Target habit streak calculators, and Goal/Project progress roll-up functions. | `src/lib/domain/dates.ts`, `habit-streaks.ts`, `goal-progress.ts` | T0-1 | Clean pure TS modules exported. |
| **T1-2** | Write Vitest tests covering fixed-day streaks, weekly-target streaks, Mon/Sun week starts, mid-day grace, DST dates, and goal auto-progress. | `tests/unit/domain.test.ts` | T1-1 | All unit tests pass. |

### Phase 2: Core Life OS Pages — Desktop CRUD (Days 2 PM – 3 — ~10 hrs)

| Task ID | Task | Target Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T2-1** | **Life Areas & Goals (`/goals`):** CRUD modals, starter Life Areas seed button, Goals grouped by Life Area with auto/manual progress bars. | `src/components/life-areas/*`, `src/components/goals/*`, `src/app/(app)/goals/page.tsx` | T0-3, T1-1 | Full CRUD works; progress updates immediately on save/refresh. |
| **T2-2** | **Habits (`/habits`):** CRUD modal supporting **multi-goal linking (`habit_goals`)** and **Fixed Days vs. Weekly Target**; daily check-in toggle (`habit_logs`) displaying live streak & weekly progress (`2/3`). | `src/components/habits/*`, `src/app/(app)/habits/page.tsx` | T2-1 | Habit links to multiple Goals; toggling today persists and recalculates streaks accurately. |
| **T2-3** | **Tasks (`/tasks`) & Projects (`/projects`, `/projects/[id]`):** Task CRUD with priority, due date, status, optional Goal/Project/milestone_label, and filters; Project detail view grouping tasks by milestone_label with completion bar. | `src/components/tasks/*`, `src/components/projects/*`, `src/app/(app)/tasks/page.tsx`, `src/app/(app)/projects/*` | T2-1 | Standalone, goal-linked, and project tasks work cleanly and roll up to Goal progress. |

### Phase 3: Document Parsing, AI Extraction & 3-Way Reconciliation (Day 4 — ~8 hrs)

| Task ID | Task | Target Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T3-1** | Implement `remark` Markdown AST parser + safe checkbox patcher/exporter (`markdown-parser.ts`, `markdown-patcher.ts`), TXT scanner, and `unpdf` PDF extractor (`text-pdf-parser.ts`). | `src/lib/domain/markdown-parser.ts`, `markdown-patcher.ts`, `text-pdf-parser.ts` | T0-1 | Unit tests pass for checkbox extraction, zero-prose-corruption patching, and PDF size/page caps (≤ 10 MB, ≤ 50 pages). |
| **T3-2** | Implement `reconciler.ts` (fingerprint + fuzzy ≥ 0.80 matching + 3-way conflict rules) with comprehensive unit tests. | `src/lib/domain/reconciler.ts`, `tests/unit/reconciler.test.ts` | T3-1 | Tests verify zero duplicates on reworded items, conflict flagging, missing-task safety, and ambiguity handling. |
| **T3-3** | Implement Vercel AI SDK v6 provider factory (`provider.ts` supporting Gemini & OpenAI), Zod schema (`schemas.ts`), and Stage 1→3 orchestrator (`analyze-document.ts`). | `src/lib/ai/provider.ts`, `schemas.ts`, `analyze-document.ts` | T3-2 | Mocked-provider test passes end-to-end; provider switches via config; MD degrades gracefully if AI errors. |

### Phase 4: Document Sync API Routes & Desktop Review Modal (Day 5 — ~6 hrs)

| Task ID | Task | Target Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T4-1** | Build `POST /api/documents/analyze` (returns Diff JSON; short-circuits unchanged SHA-256), `POST /api/documents/apply` (saves approved changes + doc snapshot), and `GET /api/documents/[id]/export` (downloads patched `.md` or Markdown summary). | `src/app/api/documents/*` | T0-3, T3-3 | All three endpoints validate auth + Zod inputs and handle errors cleanly. |
| **T4-2** | Build Project Documents panel & **Diff Review Modal** inside `/projects/[id]`: file dropzone (with AI privacy disclosure), grouped proposals (`New`, `Completed/Updated`, `Conflicts`, `Missing from Doc`, `Ambiguities`), Keep App / Use Doc buttons, inline edit, Apply Selected, and Export button. | `src/components/projects/DocumentSyncPanel.tsx`, `SyncReviewModal.tsx`, `src/app/(app)/projects/[id]/page.tsx` | T2-3, T4-1 | Full upload → review → apply → re-upload conflict resolution → export works cleanly on Desktop. |

### Phase 5: Desktop Calendar, Dashboard & Verification (Day 6 — ~6 hrs)

| Task ID | Task | Target Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T5-1** | Build **Desktop Calendar (`/calendar`)**: clean Month Grid + right-hand **Selected Day Panel** showing due tasks, fixed-day habits (clickable), weekly-target habit summary strip, and quick-add task form. | `src/components/calendar/*`, `src/app/(app)/calendar/page.tsx` | T1-1, T2-2, T2-3 | All tasks and habits appear on accurate local dates; check-offs persist immediately. |
| **T5-2** | Build **Dashboard (`/`)**: Today panel (overdue + due today tasks + today's habits), Life Areas & Goals progress cards, 7-day habit consistency, and active Projects summary. | `src/components/dashboard/*`, `src/app/(app)/page.tsx` | T2-1, T2-2, T2-3 | Fast, scannable overview with helpful empty states. |
| **T5-3** | Run full Vitest suite, verify RLS isolation with two test users, test both Gemini and OpenAI live on sample `.md`/`.txt`/`.pdf` files, and deploy Desktop prototype to Vercel. | Verification checklist | T4-2, T5-1, T5-2 | All Acceptance Criteria in Section 6 pass end-to-end. |

---

## 6. Acceptance Criteria (Prototype Done Definition)

1. **Auth & Isolation:** Unauthenticated users redirect to `/login`; User B cannot read or mutate any of User A's rows across all 9 tables via Supabase RLS.
2. **Life Areas & Goals:** Creating a Goal under a Life Area with `progress_mode = 'auto'` reflects completed linked tasks/projects automatically; switching to `manual` respects the slider value.
3. **Habits:** A single habit can link to **2+ Goals**; `fixed_days` streaks ignore non-scheduled days and don't break mid-day; `weekly_target` habits display accurate weekly progress (`2/3`) and consecutive completed-week streaks.
4. **AI Document Sync & Safety:**
   - Uploading `ROADMAP.md` extracts checkboxes deterministically + prose tasks via AI without duplicating checkboxes, and **never mutates `tasks` until approved** in the Review Modal.
   - Re-uploading the exact unchanged file short-circuits via SHA-256 with **0 AI calls**.
   - Completing a task in-app and re-uploading a conflicting doc flags **`CONFLICT`** (unchecked by default) and preserves user progress when *Keep App* is selected.
   - Deleting a line from the doc flags **`MISSING_FROM_DOC`** (never silently deleted).
   - Exporting updated Markdown flips only matched checkboxes / managed block without altering user prose; PDFs export a Markdown progress summary (read-only).
   - Switching `ai_provider` between `gemini` and `openai` in Settings works cleanly on the same pipeline.
5. **Calendar & Dashboard:** Desktop Month Grid + Selected Day Panel unifies tasks and habits accurately; Dashboard surfaces Today's items, Goal/Project progress, and 7-day habit consistency.

---

## 7. Testing Strategy (Right-Sized for Prototype)

- **Vitest Unit Tests (Required):** Cover `habit-streaks.ts`, `goal-progress.ts`, `markdown-parser.ts`, `markdown-patcher.ts`, `reconciler.ts`, and `analyze-document.ts` (mocked AI provider).
- **Manual + Scripted Security & Smoke Check (Day 6):**
  1. Two-account RLS isolation check across all 9 tables.
  2. Live upload → review → apply → conflict re-upload → export walkthrough using real `.md`, `.txt`, and `.pdf` sample files on both Gemini and OpenAI.

---

## 8. Estimated Timeline (5–6 Working Days / ~36–40 Hours)

| Day | Scope | Est. Hours | End-of-Day Checkpoint |
| :--- | :--- | :---: | :--- |
| **Day 1** | **Phase 0:** Next.js scaffold, 9-table Supabase migration + RLS, Login/Signup, Desktop Sidebar, Settings | 6 hrs | Authenticated Desktop shell running locally against Supabase. |
| **Day 2** | **Phase 1 + T2-1:** Pure domain logic + Vitest tests; Life Areas & Goals CRUD | 7 hrs | Passing streak/progress tests + working Life Areas & Goals pages. |
| **Day 3** | **T2-2 + T2-3:** Habits (multi-goal, fixed & weekly schedules), Tasks, Projects | 7 hrs | Complete manual Desktop Life OS working end-to-end. |
| **Day 4** | **Phase 3:** `remark`/`unpdf` parsers, safe `.md` patcher, Reconciler + unit tests, Vercel AI SDK v6 Gemini/OpenAI layer | 8 hrs | Tested hybrid document extraction & 3-way reconciliation engine. |
| **Day 5** | **Phase 4:** Analyze/Apply/Export API routes + Project Document Upload & Diff Review Modal | 6 hrs | End-to-end `.md`/`.txt`/`.pdf` AI sync + conflict approval + safe export working in browser. |
| **Day 6** | **Phase 5:** Desktop Month Calendar + Selected Day Panel, Dashboard, RLS check, Vercel deploy | 6 hrs | Working, deployed Desktop prototype ready for daily use. |
| **Day 7** | **Buffer Day** | — | Polish rough UX edges, test edge-case documents, prepare for Phase 2 Android companion. |

---

## 9. Phase 2 Expansion Roadmap: Adding Android Only (Zero Rewrite)

Once the Desktop prototype is working and validated, expanding to **Android ONLY** follows a clean, low-friction sequence:

1. **Step 1 — Android Companion Layout + Chrome WebAPK PWA (~1–2 days):**
   - Add a `manifest.webmanifest` + app icons + responsive mobile shell (`< 768px`) with 4 thumb-friendly bottom tabs: **`Today`**, **`Habits`**, **`Goals`**, and **`Calendar` (Daily Agenda)**.
   - Show read-only project progress on Android; keep heavy document upload/diff review on Desktop.
   - Open the Vercel URL in Chrome on Android and tap **"Install App"** (Chrome builds a native-feeling WebAPK automatically — no Play Store account needed!).
2. **Step 2 — Live Desktop ↔ Android Sync (~2 hours):**
   - Add a single ~40-line Supabase Realtime listener in `(app)/layout.tsx` triggering `router.refresh()` when rows change for `auth.uid()` — checking off a habit on Android updates Desktop automatically.
3. **Step 3 — Optional Native Android & Power Features (Only When Needed):**
   - **FCM Web Push Reminders** on Android for daily habits and deadlines (supported natively by Chrome Android PWA).
   - **Capacitor Android** wrapper + **PowerSync** SQLite sync *only if* you later want Google Play Store distribution, Android home-screen widgets, or full offline check-ins without internet signal.
   - **AI Enhancements:** Scanned-PDF multimodal fallback, persisted sync history/undo, **MCP server endpoint** (query your data from ChatGPT/Claude/Gemini), or **Tauri v2** desktop wrapper for direct local Markdown folder watching.
