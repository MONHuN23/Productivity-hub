# ProductivityHub — Technical Context & Architecture

- **Last Updated:** 2026-11-29 — Added M2.3 (`/tasks` & `/projects`, `/projects/[id]` milestone hub) to §6 status.

---

## §1 Architecture & Data Model

### System Architecture
- **Phase 1 (Desktop Prototype):** Single Next.js (App Router, React, TypeScript strict, Tailwind CSS, shadcn/ui) web application running on Desktop viewports (`≥ 1024px`), backed by **Supabase Free Tier (PostgreSQL + Auth + RLS)** via `@supabase/ssr` and `@supabase/supabase-js`.
- **AI Document Pipeline (Server-Only):** `/api/documents/analyze` runs a lean 3-stage pipeline:
  1. SHA-256 unchanged short-circuit (0 AI cost) + deterministic parse (`remark` + `remark-gfm` for `.md`, UTF-8 scanner for `.txt`, `unpdf` for `.pdf`).
  2. Single structured LLM call via **Vercel AI SDK v6** (`generateText` + `Output.object({ schema })`) with Gemini default (`AI_DEFAULT_PROVIDER=gemini`) and optional OpenAI toggle.
  3. Deterministic fingerprint + fuzzy (`≥ 0.80`) 3-way reconciliation returning in-memory proposals to the Desktop Review & Approve Modal.
- **Phase 2 Path (Zero Rewrite):** Android-only companion via Chrome Android PWA (WebAPK) connecting to the exact same Next.js app, Supabase Auth, and 9 PostgreSQL tables, plus an optional Supabase Realtime listener.

### Data Model (9 Relational Tables — No Storage Buckets, Auth Triggers, or Custom RPCs)
1. `user_settings` (`user_id` PK, `timezone`, `week_starts_on` `0|1`, `ai_provider` `gemini|openai`) — lazy-upserted from `/settings`.
2. `life_areas` (`id`, `user_id`, `name`, `color`, `sort_order`).
3. `goals` (`id`, `user_id`, `life_area_id` `on delete restrict`, `title`, `status`, `target_date DATE`, `progress_mode` `auto|manual`, `manual_progress`).
4. `habits` (`id`, `user_id`, `title`, `schedule_type` `fixed_days|weekly_target`, `days_of_week smallint[]` (0 = Sunday), `target_per_week smallint`, `archived_at`; each schedule type requires its own field).
5. `habit_goals` (M:N, PK `(user_id, habit_id, goal_id)`; composite FKs `(habit_id, user_id)` and `(goal_id, user_id)` force both parents to belong to the same user).
6. `habit_logs` (`id`, `user_id`, `habit_id`, `completed_date DATE`, `unique(user_id, habit_id, completed_date)`).
7. `projects` (`id`, `user_id`, `goal_id`, `life_area_id`, `title`, `status`, `target_date DATE`, `description` (nullable, ≤ 2000 chars; M6.2, written only via an approved synthesis apply or future manual edit)).
8. `project_documents` (`id`, `user_id`, `project_id`, `filename`, `file_type` `md|txt|pdf`, `content_hash` (lowercase-hex SHA-256), `raw_text` (≤ 10 MB), `last_summary`, `last_synced_at`, `unique(user_id, project_id, filename)`).
9. `tasks` (`id`, `user_id`, `title`, `status`, `priority`, `due_date DATE`, `completed_at`, `goal_id`, `project_id`, `milestone_label`, provenance fields `source_document_id`, `source_fingerprint`, `source_excerpt`, `source_location`, `last_synced_status`).

### Core Invariants
1. **RLS everywhere:** Every one of the 9 tables enforces `auth.uid() = user_id` for `authenticated` (no access for `anon`). Cross-tenant links are blocked by composite `(parent_id, user_id)` FKs against `unique (id, user_id)` parents. Grants are explicit: this Supabase project gives new tables no DML for `anon` / `authenticated`, so every table-creating migration revokes all and grants `authenticated` `select, insert, update, delete`. User-facing routes always forward the user JWT and never bypass RLS. Details: [codebase/database/schema-and-rls.md](docs/codebase/database/schema-and-rls.md).
2. **Local dates only:** All user-facing calendar dates (`due_date`, `target_date`, `habit_logs.completed_date`) are stored as PostgreSQL `DATE` (`YYYY-MM-DD`) computed in the user's IANA timezone via `src/lib/domain/dates.ts`.
3. **Pure domain isolation:** `src/lib/domain/*` has zero DB, React, or Next.js imports and is 100% unit-testable offline.
4. **Zero direct AI DB writes:** AI returns typed JSON proposals only; PostgreSQL `tasks`, `project_documents` and `projects.description` are written only after explicit user confirmation in a review modal via `/api/documents/apply` (the M6.2 description change is never pre-checked and is guarded by its previous value).
5. **No silent data loss or prose corruption:** `CONFLICT` and `MISSING_FROM_DOC` proposals default to unchecked; missing tasks are never silently deleted; `.md` export patches only matched checkbox offsets in descending offset order (plus an idempotent managed block); `.pdf` files are strictly read-only.
6. **Generated types are immutable by hand:** `src/types/database.ts` is only regenerated from Supabase migrations and committed with its migration.
7. **Phase 2/3 readiness:** All mutable tables keep UUID PKs and `updated_at` timestamps so Realtime or optional PowerSync can plug in later without a schema rewrite.

---

## §2 Pinned Versions

*(Installed during `M0.1` via `npm` and locked in `package-lock.json`; model IDs pinned in `M0.2`. M0.2 findings: `ai@7` uses `generateText({ model, output: Output.object({ schema }) })` and returns `result.output`; `gemini-2.5-*` is unavailable to new keys; `gemini-3.5-flash` showed transient "high demand" errors; `unpdf` `getDocumentProxy` + `extractText` works in a Node-runtime route after `next build`; remark offsets index the raw string on LF and CRLF.)*

| Package / Runtime | Planned Target | Pinned Version |
| :--- | :--- | :--- |
| Node.js / npm | LTS / Current | Node `v26.13.1` / npm `11.20.0` |
| `next` / `react` / `typescript` | Next.js App Router + TS strict | `next 16.4.6` / `react 19.3.1` / `typescript 6.0.3` |
| `tailwindcss` / `lucide-react` | Tailwind CSS v4 + shadcn/ui foundation | `tailwindcss 4.3.5` / `lucide-react 1.84.0` |
| `@supabase/supabase-js` / `@supabase/ssr` | Latest compatible | `@supabase/supabase-js 2.119.2` / `@supabase/ssr 0.12.7` |
| `ai` / `@ai-sdk/google` / `@ai-sdk/openai` | Vercel AI SDK (verify v7 API in M0.2) | `ai 7.0.184` / `@ai-sdk/google 4.0.128` / `@ai-sdk/openai 4.0.125` |
| `zod` | Latest compatible with AI SDK | `zod 4.6.7` |
| `remark` / `remark-gfm` / `unist-util-visit` / `unpdf` | Latest stable | `remark 15.0.1` / `remark-gfm 4.0.1` / `unist-util-visit 5.2.0` / `unpdf 2.2.3` |
| `date-fns` / `@date-fns/tz` / `vitest` | Latest stable | `date-fns 4.4.0` / `@date-fns/tz 1.5.0` / `vitest 5.1.2` |
| Default Gemini model (`GEMINI_MODEL_ID`) | Verified live model ID | `gemini-3.5-flash-lite` (verified 2026-11-29, free tier, structured output OK; alternates that also passed: `gemini-3.1-flash-lite`, `gemini-3.7-flash`, `gemini-3.8-flash`, `gemini-flash-latest`) |
| Optional OpenAI model (`OPENAI_MODEL_ID` constant in `src/lib/ai/provider.ts`) | Opt-in paid toggle | `gpt-5.4-mini` (chosen in M3.4, **not verified live**; sent with `strictJsonSchema: false` because OpenAI strict mode rejects `maxLength` / `format`, and Zod re-validates the output) |

---

## §3 Privacy & Security Decisions

- **Zero-cost personal prototype default ($0):** Uses Supabase Free Tier, Vercel Hobby, and Gemini API Free Tier (default `AI_DEFAULT_PROVIDER=gemini`). No paid billing or paid tiers may be turned on without explicit user approval.
- **Gemini Free Tier privacy note:** Per Google API terms verified in [RESEARCH.md](docs/research/RESEARCH.md) §3.2, Gemini Free Tier prompts/documents outside EEA/CH/UK may be used for model training/human review; Paid Tier (linked Cloud Billing) or OpenAI API does not train on API inputs. For this personal $0 prototype, Gemini Free Tier is accepted by the user, with a clear in-app AI disclosure before first upload and a reminder to switch to Paid Tier before public launch or uploading confidential third-party data.
- **Server-only secrets:** `GEMINI_API_KEY`, `OPENAI_API_KEY`, and any Supabase service-role key stay strictly server-side (never `NEXT_PUBLIC_*`, never imported by Client Components, never logged). They are read only through `src/lib/server-env.ts`. That module throws in a browser, and a static import-graph test (`tests/architecture/server-only-boundary.test.ts`) fails `npm run verify` if browser code can reach it. The `server-only` package is not installed. The public env (`src/lib/env.ts`) accepts only an `sb_publishable_…` key.
- **Auth boundary (M0.4):** `src/proxy.ts` (the Next.js 16 Proxy, formerly Middleware) refreshes the Supabase session and redirects with a deny-by-default policy (`src/lib/auth/routes.ts`). Access is decided with `getClaims()` (a verified JWT with `role = authenticated`), never `getSession()` alone, and every error counts as logged out. The proxy is an optimistic check: RLS is the real boundary, and Route Handlers / Server Actions must verify the user themselves (API routes are never redirected; they return 401). Every `?next=` redirect must pass `sanitizeNextPath` (same origin, protected page only; B-02).
- **Prompt-injection mitigation:** Untrusted `.md`/`.txt`/`.pdf` text is wrapped in `<untrusted_document>...</untrusted_document>` with system instructions ignoring embedded commands, validated against strict Zod `DocumentAnalysisSchema`, capped at ≤ 10 MB and ≤ 50 pages, and rendered in React without `dangerouslySetInnerHTML`.
- **Document sync API boundary (M4.1):** `/api/documents/*` check `getUser()` first (401, fail closed) and use only the per-request user-JWT client (RLS); `/analyze` and `/export` never write; `/apply` is the only writer and constrains every task write by `project_id`, `status = expected_status` and the source-document link, never deletes, and stores the document snapshot only after every write succeeded. Error bodies use fixed messages; logs carry only error class names / AI reason enums. Text caps in the §8 contract count Unicode code points (same as the parsers and Postgres `char_length`).

---

## §4 Known Limitations (Phase 1 Prototype)

- **Supabase Free Tier 7-day inactivity pause:** Free projects pause after 7 days with no traffic (one-click unpause in dashboard; upgrade to Pro only if daily reliability/automated backups are later desired).
- **Desktop only (`≥ 1024px`):** Mobile/Android layouts are deferred to Phase 2.
- **Text-layer PDFs only:** Scanned/image-only PDFs trigger a low-text warning in Phase 1 (multimodal PDF fallback deferred to Phase 2).
- **Document caps:** Max 10 MB file size and max 50 PDF pages per upload. Whole multipart requests are capped at 24 MiB (`MAX_REQUEST_BYTES` = `experimental.proxyClientMaxBodySize`, because the proxy silently truncates larger bodies). Vercel Hobby still rejects request bodies above ~4.5 MB (design doc §12 T1).
- **Online-first:** No offline sync queue or Supabase Realtime subscriptions in Phase 1.
- **English-only UI:** No multi-language i18n in Phase 1.

---

## §5 Open Assumptions to Confirm Later

- Package manager confirmed as `npm` in `M0.1`.
- Remote Supabase Free dev project is used directly so Docker is not required for `npm run verify`.
- Note for `M0.2`: `npm install ai` installed `ai@7.0.184` (and `zod@4.6.7`); Claude should verify `generateText` + `Output.object({ schema })` compatibility with `ai@7` in the `M0.2` spike.

---

## §6 Current Status

- Multi-agent workflow docs initialized in `phub-docs/`, root `CLAUDE.md`, and root `AGENTS.md`.
- `M0.0` (`COMPLETED`): Codebase Documentation System scaffolded at [docs/codebase/INDEX.md](docs/codebase/INDEX.md).
- `M0.1` (`COMPLETED` on branch `m0/foundation`, verified 2026-11-29 on Windows PC): Git repo initialized and pushed to GitHub; `.gitignore`, `.env.local.example`, Next.js 16 + Tailwind v4 + shadcn/ui config + Vitest + ESLint + GitHub Actions CI scaffolded; `npm run verify` (`2` smoke tests) and `npm run build` pass cleanly; `2` initial codebase docs created (`frontend/app-shell.md`, `testing/vitest-pipeline.md`); `.env.local` (Supabase Free + Gemini key), MCPs, and Desktop `npm run dev` verified. Ready for Claude to start **`M0.2`** and **`M0.3`**.
- `M0.3` (`IMPLEMENTED_UNVERIFIED`): 9-table schema with RLS and explicit grants applied to the hosted Supabase Free project (Postgres 17.12) as migration `20261129205651_initial_schema`; `src/types/database.ts` generated; security advisor clean. Awaiting the user's Dashboard check.
- `M0.4` (`COMPLETED`, verified 2026-11-29 on Windows PC Desktop browser): typed Supabase clients (`src/lib/supabase/{client,server,session}.ts`), the auth Proxy (`src/proxy.ts`), the route policy and the env split. `npm run verify` 118 passed, and `npm run build` OK. Security review History §2 found and fixed B-02.
- `M0.5` (`COMPLETED` on branch `gemini/m0.5-auth-shell-settings`, verified 2026-11-29 on Windows PC Desktop browser): `/login`, `/signup`, `/auth/callback`, persistent Desktop left `Sidebar.tsx` + `(app)` shell with placeholder routes, warm neutral light/dark theme tokens, and `/settings` with lazy upsert to `user_settings`. `npm run verify` 10 files / 136 passed, `npm run build` OK. Ready for Claude to merge into `m0/foundation`.
- `M1.1` (`IMPLEMENTED_UNVERIFIED` on `m0/foundation`, not committed): pure `src/lib/domain/{dates,habit-streaks,goal-progress}.ts` with the user-confirmed edge-case rules in [codebase/domain/dates-streaks-progress.md](docs/codebase/domain/dates-streaks-progress.md); domain-purity import guard added. `npm run verify` 135 passed. No hosted changes. `M1.2` (Gemini) can now write the exhaustive suite against this API.
- `M1.2` (`IMPLEMENTED_UNVERIFIED` on branch `gemini/m1.2-domain-unit-tests`): exhaustive offline unit test suite in `tests/unit/domain.test.ts` (44 tests covering `dates.ts` IANA/DST/week boundaries/arithmetic, `habit-streaks.ts` `fixed_days`/`weekly_target`/7-day consistency, and `goal-progress.ts` `auto`/`manual`/project roll-ups); `npm run verify` 15 files / 197 passed, 0 failed, 0 skipped. Codebase docs (`testing/vitest-pipeline.md`, `domain/dates-streaks-progress.md`, `INDEX.md`) updated.
- `M2.1` (`IMPLEMENTED_UNVERIFIED` on branch `gemini/m2.1-life-areas-goals`): `/goals` Life Areas & Goals CRUD, one-click *"Add Starter Areas"*, Life Area reorder & `on delete restrict` guard, Goal status filtering (`active`, `completed`, `archived`), live `auto`/`manual` progress bars wired to `getGoalProgress()` & `getSevenDayConsistency()`, accessible modals (`ModalDialog.tsx`), Zod validation, and all 4 UI states; `npm run verify` 18 files / 227 passed, 0 failed, 0 skipped; `npm run build` OK. Codebase docs (`frontend/goals-and-life-areas.md`, bidirectional links, `INDEX.md`) updated.
- `M2.2` (`IMPLEMENTED_UNVERIFIED` on branch `gemini/m2.2-habits-checkin`): `/habits` Habits CRUD, multi-goal linking (`habit_goals` with safe insert-first diffing & partial-failure reconciliation), `fixed_days` / `weekly_target` schedule controls, single-click local-date check-in toggle (`habit_logs` with `getTodayLocal(timezone)` and idempotent `23505` handling), live streak & weekly progress recalculation via `getHabitStreak()` & `getSevenDayConsistency()`, archive/restore/delete flows, Zod validation, and all 4 UI states; `npm run verify` 21 files / 258 passed, 0 failed, 0 skipped; `npm run build` OK. Codebase docs (`frontend/habits.md`, bidirectional links, `INDEX.md`) updated.
- `M2.3` (`IMPLEMENTED_UNVERIFIED` on branch `gemini/m2.3-tasks-projects`): `/tasks` CRUD & multi-filter workspace with quick status toggle (`completed_at` set/cleared), `/projects` list with live `getProjectCompletion()` progress bars and Goal/Life Area links, and `/projects/[id]` milestone-grouped project hub with inline quick-add task, live progress recalculation, safe UUID validation, and reserved M4 Document Sync placeholder slot, plus Zod validation and all 4 UI states; `npm run verify` 24 files / 287 passed, 0 failed, 0 skipped; `npm run build` OK. Codebase docs (`frontend/tasks-and-projects.md`, bidirectional links, `INDEX.md`) updated.
- `M4.1` (`IMPLEMENTED_UNVERIFIED` on `m0/foundation`, not committed): `/api/documents/{analyze,apply,[id]/export}` Route Handlers with logic in `src/lib/documents/*` (§8 Zod contract with code-point caps, paginated RLS reads, guarded writes); `npm run verify` 35 files / 596 passed, 0 failed; `npm run build` OK; security review History §4: no findings. No live route or AI check yet (user, via M4.2 or a local API call).
- `M5.1` (`IMPLEMENTED_UNVERIFIED` on `m0/foundation`, not committed): `/calendar` month grid (Mon/Sun week start, due-task and `fixed_days` habit badges), selected-day panel (task toggle/edit via `TaskModal`, habit check-ins with idempotent `23505`, weekly-target bars, quick-add task) and tested pure helpers in `src/lib/calendar/calendar-helpers.ts`; `npm run verify` 36 files / 617 passed, 0 failed; `npm run build` OK. No schema or hosted changes; browser device check is the user's.
- `M4.2` (`IMPLEMENTED_UNVERIFIED`, Gemini branch `gemini/m4.2-document-sync-ui` merged into `m0/foundation`): Project Documents Panel and Diff Review Modal on `/projects/[id]`; approval-default safety review in `docs/audit-history.md` §5 (no High/Critical; 2 Should hardening items, fixed). Merged `npm run verify` 38 files / 645 passed, 0 failed; `npm run build` OK. No browser or live AI check yet (user).
- `M6.2` (`IMPLEMENTED_UNVERIFIED` on `m0/foundation`, not committed): multi-document synthesis (`mode=synthesis` on `/api/documents/{analyze,apply}`, `SynthesisReviewModal`) and nullable `projects.description` (migration `20261206104800`, applied to the hosted dev project 2026-12-06, types regenerated). `npm run verify` 42 files / 706 passed; `npm run build` OK. M6.1 / M6.3 are Gemini's (planned).
