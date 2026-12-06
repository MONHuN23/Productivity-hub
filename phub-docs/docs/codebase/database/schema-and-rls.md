# Database Schema, RLS & Generated Types

- **Category:** `database`
- **Last Updated:** 2026-12-06 — Migration `20261206104800_project_description` (`M6.2`): nullable `projects.description text` (≤ 2000 chars, CHECK), applied to the hosted project; types regenerated (generator now also emits `ComputedFields: never`).
- **Verified Against:** `Task M0.4`

## Purpose

Owns the PostgreSQL schema of Phase 1: the 9 tables, their constraints and indexes, the row-level security that isolates each user's rows, the table grants the Data API needs, and the TypeScript types generated from the live schema. It holds no application code; the typed Supabase clients in [supabase-clients.md](supabase-clients.md) use it.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `supabase/migrations/20261129205651_initial_schema.sql` | The first migration: `set_updated_at()` trigger function, 9 tables, indexes, `updated_at` triggers, grants and RLS policies. Applied to the hosted project as version `20261129205651` (`initial_schema`). |
| `supabase/migrations/20261206104800_project_description.sql` | `M6.2`: `alter table public.projects add column description text check (char_length(description) <= 2000)`. Additive, nullable; the existing table-level policies and grants cover it. Applied as version `20261206104800` (`project_description`). |
| `src/types/database.ts` | Generated `Database` type plus `Tables` / `TablesInsert` / `TablesUpdate` helpers. Never edited by hand. |

## Entry Points

- `Database` (`src/types/database.ts`) — the type parameter for `createClient<Database>()` / `createServerClient<Database>()`; `Tables<'goals'>` gives a row type.
- `public.set_updated_at()` — `BEFORE UPDATE` trigger on the 7 mutable tables (all except `habit_goals` and `habit_logs`); `SECURITY INVOKER`, `search_path = ''`. It is the only function in `public`.

## Dependencies (What This Module Uses)

- **Internal modules:** None.
- **Key external packages / services:**
  - Supabase Free project `slqfevwyxipangzvjkdm` (Postgres 17.12, `eu-central-1`) — hosts the schema; `auth.users` is the parent of every `user_id`.
  - Supabase type generator (pg-meta) — produced `src/types/database.ts`, through the Supabase MCP's `generate_typescript_types`, which runs the same generator as `supabase gen types typescript`.

## Dependent Modules (What Uses This Module)

- [backend/document-sync-api.md](../backend/document-sync-api.md) — `/analyze` and `/export` read `projects`, `project_documents`, `tasks` (paginated) and `user_settings`; `/apply` inserts/updates `project_documents` and `tasks` (never deletes) under RLS, typed with `Database["public"]["Tables"]["tasks"]`; the M6.2 synthesis branch reads `project_documents.raw_text` and reads/updates `projects.description` (guarded by its previous value).
- [database/supabase-clients.md](supabase-clients.md) — `client.ts`, `server.ts` and `session.ts` pass `Database` to `createBrowserClient` / `createServerClient`.
- [frontend/auth-and-settings.md](../frontend/auth-and-settings.md) — `/settings` reads and lazily upserts `public.user_settings` via the typed Supabase clients under RLS.
- [frontend/goals-and-life-areas.md](../frontend/goals-and-life-areas.md) — `/goals` reads/writes `life_areas` and `goals` and reads `user_settings`, `projects`, `tasks`, `habits`, `habit_goals`, and `habit_logs` under RLS.
- [frontend/habits.md](../frontend/habits.md) — `/habits` reads/writes `habits`, `habit_goals`, and `habit_logs` and reads `user_settings`, `goals`, and `life_areas` under RLS.
- [frontend/calendar.md](../frontend/calendar.md) — `/calendar` reads `tasks`, `habits`, `habit_logs`, `goals`, `projects`, and `user_settings`, and writes `tasks` and `habit_logs`, under RLS.
- [frontend/dashboard.md](../frontend/dashboard.md) — `/` reads `user_settings`, `life_areas`, `goals`, `projects`, `tasks`, `habits`, `habit_goals`, and `habit_logs`, and writes `tasks` and `habit_logs`, under RLS.
- [frontend/tasks-and-projects.md](../frontend/tasks-and-projects.md) — `/tasks`, `/projects`, and `/projects/[id]` read/write `tasks` and `projects` and read `user_settings`, `goals`, and `life_areas` under RLS.
- [frontend/document-sync-ui.md](../frontend/document-sync-ui.md) — `DocumentSyncPanel` reads `project_documents` and `projects.description` under RLS (all writes go through `/api/documents/apply`).
- [testing/security-verification-scripts.md](../testing/security-verification-scripts.md) — `npm run rls:check` asserts the RLS, grant and composite-FK contract on the hosted project with two test accounts (`42501` / `23503` expected codes).

## Important Implementation Details & Invariants

- **RLS on all 9 tables.** Each table has four policies (`<table>_{select,insert,update,delete}_own`), all `to authenticated`, all on `(select auth.uid()) = user_id` (the `select` wrapper evaluates the user ID once per query). `anon` has no policy and no privilege.
- **Grants are explicit.** On this project, tables created by `postgres` get no `select/insert/update/delete` for `anon` or `authenticated` by default (only `truncate, references, trigger, maintain`). The migration revokes all from both roles and grants `authenticated` exactly the four DML privileges. **Any later migration that adds a table must repeat the revoke, the grant and the four policies**, or the app gets "permission denied" (42501). `service_role` keeps the project default (no DML); Phase 1 never uses it.
- **Cross-tenant guard = composite FKs.** Parents (`life_areas`, `goals`, `habits`, `projects`, `project_documents`) carry `unique (id, user_id)`. Every link is a `(parent_id, user_id)` FK, and `user_id` is `NOT NULL` with `default auth.uid()` everywhere, so a row can only point at rows of the same user. FK checks ignore RLS, so this holds without the policies reading the parent.
- **No existence oracle.** Child unique keys include `user_id` (`habit_goals` PK `(user_id, habit_id, goal_id)`, `habit_logs (user_id, habit_id, completed_date)`, `project_documents (user_id, project_id, filename)`), so a unique violation can never reveal another user's row.
- **Delete behaviour:**
  - `auth.users` delete cascades to all 9 tables.
  - `goals.life_area_id` is `on delete restrict`: a life area with goals cannot be deleted.
  - Deleting a goal cascades to `habit_goals` and sets `projects.goal_id` / `tasks.goal_id` to null.
  - Deleting a project cascades to `project_documents` and sets `tasks.project_id` to null; deleting a document sets `tasks.source_document_id` to null.
  - The set-null FKs use the Postgres 15+ column list (`on delete set null (goal_id)`), so `user_id` is never nulled.
- **CHECK constraints the app must satisfy:**
  - Lengths: title 1–200 (tasks 1–300), life area name 1–80, filename 1–255, timezone 1–64.
  - Enums as text: `status`, `priority`, `progress_mode`, `schedule_type`, `file_type`, `ai_provider`, `week_starts_on 0|1`.
  - `manual_progress` 0–100; `target_per_week` 1–7.
  - `days_of_week` ⊆ {0…6}, where 0 = Sunday (JavaScript / date-fns `getDay`).
  - A `fixed_days` habit needs a non-empty `days_of_week`; a `weekly_target` habit needs `target_per_week`.
  - `content_hash` is a lowercase-hex SHA-256 (64 characters), and `raw_text` is at most 10 MB.
- **Left open on purpose:** `tasks.last_synced_status`, `source_*` and `milestone_label` are unconstrained text until the `M3.1` sync design fixes their values; `life_areas.color` has no format check. The timezone is validated in the app (Zod / `Intl`), not in SQL.
- **Indexes:** every FK has a covering index. The performance advisor still lists 3 `unindexed_foreign_keys` INFO lints (`habit_goals_habit_id_user_id_fkey`, `habit_logs_habit_id_user_id_fkey`, `project_documents_project_id_user_id_fkey`), because their covering unique keys put `user_id` first. EXPLAIN shows an Index Only Scan on both columns for each, so they are accepted. "Unused index" lints are expected while the tables are empty.
- **Migration naming:** the MCP's `apply_migration` records the apply time as the version, so the local file is renamed to `<version>_<name>.sql` to keep `supabase db push` / `migration list` in sync. Never edit an applied migration; add a new one.
- **Regenerating types:** after each migration, run the MCP's `generate_typescript_types` (or `npx supabase gen types typescript --project-id <ref>`) and overwrite `src/types/database.ts` with its exact output. Commit it in the same commit as the migration.
