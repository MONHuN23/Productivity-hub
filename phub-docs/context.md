# ProductivityHub — Technical Context & Architecture

- **Last Updated:** 2026-11-29 — Marked M0.0 completed and reassigned M0.1 pre-coding setup to Gemini + User.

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
4. `habits` (`id`, `user_id`, `title`, `schedule_type` `fixed_days|weekly_target`, `days_of_week smallint[]`, `target_per_week smallint`).
5. `habit_goals` (M:N `(habit_id, goal_id)` PK + `user_id` with cross-tenant RLS check verifying ownership of both `habit_id` and `goal_id`).
6. `habit_logs` (`id`, `user_id`, `habit_id`, `completed_date DATE`, `unique(habit_id, completed_date)`).
7. `projects` (`id`, `user_id`, `goal_id`, `life_area_id`, `title`, `status`, `target_date DATE`).
8. `project_documents` (`id`, `user_id`, `project_id`, `filename`, `file_type` `md|txt|pdf`, `content_hash`, `raw_text`, `last_summary`, `last_synced_at`, `unique(project_id, filename)`).
9. `tasks` (`id`, `user_id`, `title`, `status`, `priority`, `due_date DATE`, `completed_at`, `goal_id`, `project_id`, `milestone_label`, provenance fields `source_document_id`, `source_fingerprint`, `source_excerpt`, `source_location`, `last_synced_status`).

### Core Invariants
1. **RLS everywhere:** Every one of the 9 tables enforces `auth.uid() = user_id` (plus parent ownership check on `habit_goals`). User-facing routes always forward the user JWT and never bypass RLS.
2. **Local dates only:** All user-facing calendar dates (`due_date`, `target_date`, `habit_logs.completed_date`) are stored as PostgreSQL `DATE` (`YYYY-MM-DD`) computed in the user's IANA timezone via `src/lib/domain/dates.ts`.
3. **Pure domain isolation:** `src/lib/domain/*` has zero DB, React, or Next.js imports and is 100% unit-testable offline.
4. **Zero direct AI DB writes:** AI returns typed JSON proposals only; PostgreSQL `tasks` and `project_documents` are written only after explicit user confirmation in the Review Modal via `/api/documents/apply`.
5. **No silent data loss or prose corruption:** `CONFLICT` and `MISSING_FROM_DOC` proposals default to unchecked; missing tasks are never silently deleted; `.md` export patches only matched checkbox offsets in descending offset order (plus an idempotent managed block); `.pdf` files are strictly read-only.
6. **Generated types are immutable by hand:** `src/types/database.ts` is only regenerated from Supabase migrations and committed with its migration.
7. **Phase 2/3 readiness:** All mutable tables keep UUID PKs and `updated_at` timestamps so Realtime or optional PowerSync can plug in later without a schema rewrite.

---

## §2 Pinned Versions

*(To be filled during `M0.1` once `package.json` and `package-lock.json` are generated, and model IDs pinned during `M0.2`.)*

| Package / Runtime | Planned Target | Pinned Version |
| :--- | :--- | :--- |
| Node.js / npm | LTS | *TBD in M0.1* |
| `next` / `react` / `typescript` | Next.js App Router + TS strict | *TBD in M0.1* |
| `@supabase/supabase-js` / `@supabase/ssr` | Latest compatible | *TBD in M0.1* |
| `ai` / `@ai-sdk/google` / `@ai-sdk/openai` | Vercel AI SDK v6 | *TBD in M0.1* |
| `zod` | Latest v3/v4 compatible with AI SDK v6 | *TBD in M0.1* |
| `remark` / `remark-gfm` / `unist-util-visit` / `unpdf` | Latest stable | *TBD in M0.1* |
| `date-fns` / `@date-fns/tz` / `vitest` | Latest stable | *TBD in M0.1* |
| Default Gemini model (`GEMINI_MODEL_ID`) | Verified live model ID | *TBD in M0.2* |

---

## §3 Privacy & Security Decisions

- **Zero-cost personal prototype default ($0):** Uses Supabase Free Tier, Vercel Hobby, and Gemini API Free Tier (default `AI_DEFAULT_PROVIDER=gemini`). No paid billing or paid tiers may be turned on without explicit user approval.
- **Gemini Free Tier privacy note:** Per Google API terms verified in [RESEARCH.md](docs/research/RESEARCH.md) §3.2, Gemini Free Tier prompts/documents outside EEA/CH/UK may be used for model training/human review; Paid Tier (linked Cloud Billing) or OpenAI API does not train on API inputs. For this personal $0 prototype, Gemini Free Tier is accepted by the user, with a clear in-app AI disclosure before first upload and a reminder to switch to Paid Tier before public launch or uploading confidential third-party data.
- **Server-only secrets:** `GEMINI_API_KEY`, `OPENAI_API_KEY`, and any Supabase service-role key stay strictly server-side (never `NEXT_PUBLIC_*`, never imported by Client Components, never logged).
- **Prompt-injection mitigation:** Untrusted `.md`/`.txt`/`.pdf` text is wrapped in `<untrusted_document>...</untrusted_document>` with system instructions ignoring embedded commands, validated against strict Zod `DocumentAnalysisSchema`, capped at ≤ 10 MB and ≤ 50 pages, and rendered in React without `dangerouslySetInnerHTML`.

---

## §4 Known Limitations (Phase 1 Prototype)

- **Supabase Free Tier 7-day inactivity pause:** Free projects pause after 7 days with no traffic (one-click unpause in dashboard; upgrade to Pro only if daily reliability/automated backups are later desired).
- **Desktop only (`≥ 1024px`):** Mobile/Android layouts are deferred to Phase 2.
- **Text-layer PDFs only:** Scanned/image-only PDFs trigger a low-text warning in Phase 1 (multimodal PDF fallback deferred to Phase 2).
- **Document caps:** Max 10 MB file size and max 50 PDF pages per upload.
- **Online-first:** No offline sync queue or Supabase Realtime subscriptions in Phase 1.
- **English-only UI:** No multi-language i18n in Phase 1.

---

## §5 Open Assumptions to Confirm Later

- Package manager defaults to `npm` (per original plan); confirm before `M0.1` if switching to `pnpm`.
- Remote Supabase Free dev project is used directly so Docker is not required for `npm run verify`.

---

## §6 Current Status

- Multi-agent workflow docs initialized in `phub-docs/`, root `CLAUDE.md`, and root `AGENTS.md`.
- `M0.0` (`COMPLETED`): Codebase Documentation System scaffolded at [docs/codebase/INDEX.md](docs/codebase/INDEX.md) (`0` active module docs; populated as real code lands).
- Repository at `C:\Dev\projects\ProductivityHub` is not yet git-initialized and has no app code yet.
- Ready to begin **`M0.1`** (`Gemini + User`) for git init, MCP/skills setup, Supabase Free project & `.env.local` prep, and Next.js + `verify` scaffold before Claude starts high-risk coding (`M0.2`/`M0.3`).
