# ProductivityHub — Audit & Review History

> **Purpose:** Append-only numbered log (`§1`, `§2`, …) of code reviews, security/RLS checks, design approvals, and bug investigations.
> **Rule:** Never rewrite past entries. Only renumber newly merged-in sections during a git merge conflict (and update matching `History §` references in [../report.md](../report.md)).

## §1 M0.3 schema and RLS security review (2026-11-29, Claude)

**Scope:** the draft `supabase/migrations/0001_initial_schema.sql`, checked against `context.md` §1 and the live hosted project `slqfevwyxipangzvjkdm`, before and after applying it. The draft was fixed in place, not rewritten.

**Hosted state before applying (read-only):** Postgres 17.12 (so `on delete set null (col)` works); no migrations, no public tables, no public functions, no `auth.users` triggers, no Storage buckets. The default privileges for tables created by `postgres` in `public` give `anon` / `authenticated` / `service_role` only `Dxtm` (truncate, references, trigger, maintain), with no `select/insert/update/delete`.

**Findings in the draft and fixes:**
1. **No DML grants (would have broken every app query).** The draft relied on RLS alone. On this project, `authenticated` would have had no `select/insert/update/delete`, so every supabase-js call fails with 42501, while `anon` / `authenticated` kept `truncate` (which ignores RLS). Fix: per table, `revoke all … from anon, authenticated`, then `grant select, insert, update, delete … to authenticated`.
2. **`user_settings.user_id` had no `default auth.uid()`** (all other tables had it). Fixed.
3. **Existence oracle through unique keys.** `habit_goals` PK `(habit_id, goal_id)`, `habit_logs unique (habit_id, completed_date)` and `project_documents unique (project_id, filename)` were checked before the FK. A user who knew another user's UUID could learn from a 23505 error whether that user's row existed. The UUIDs are never exposed, so the risk was theoretical. Fix: `user_id` added to each key (`(user_id, habit_id, goal_id)` and so on); uniqueness is unchanged because the parent ID already implies the user.
4. **FK indexes.** Single-column indexes did not cover the composite `(parent_id, user_id)` FKs. Fix: named composite indexes. Draft indexes that were redundant were folded in: `project_documents (project_id)` is covered by the new unique key, and `tasks (project_id, source_fingerprint)` became `(project_id, user_id, source_fingerprint)`.
5. **Habits without a schedule.** Fix: CHECK that `fixed_days` has a non-empty `days_of_week` and `weekly_target` has `target_per_week`. The weekday convention (0 = Sunday) is now recorded.
6. **`project_documents` limits.** Fix: CHECKs for filename 1–255, `content_hash` as lowercase-hex SHA-256 and `raw_text` ≤ 10 MB (the upload cap). Also added: `user_settings.timezone` length 1–64.

**Confirmed correct as drafted:** the composite `(parent_id, user_id)` FKs on every link (`goals`, `habit_goals`, `habit_logs`, `projects`, `project_documents`, `tasks`), with `user_id NOT NULL`, so MATCH SIMPLE always checks them. The set-null column lists. `goals.life_area_id on delete restrict`. Policies `to authenticated` on `(select auth.uid()) = user_id` with `with check` on insert and update. `set_updated_at()` is the only function (invoker, `search_path = ''`), with no `auth.users` triggers, buckets or RPCs. Account deletion: the `auth.users` cascades all fire before the nested restrict check, so deleting a user is not blocked by `goals → life_areas restrict`.

**Cross-tenant reasoning:** a user can only insert or update rows with `user_id = auth.uid()` (RLS `with check`), and each link must match a parent with the same `(id, user_id)` (FK, enforced without RLS). Linking another user's habit, goal, project, life area or document therefore fails with 23503, whether or not that row exists. With finding 3 fixed, no other error reveals foreign rows either.

**Other finding:** B-01. `.env.local.example`, committed in `34e3558`, held the real project URL and publishable key. Low: publishable keys are public by design. Replaced with placeholders.

**Applied:** with the user's OK, through the claude.ai Supabase connector's `apply_migration`. It was recorded as version `20261129205651` (`initial_schema`), and the local file was renamed to match.

**Verification after applying (read-only SQL and advisors):** all 9 tables have `relrowsecurity = true` and 4 policies each, all for `{authenticated}`. `authenticated` has exactly `select, insert, update, delete`; `anon` has no privilege. 7 `updated_at` triggers. 19 FKs, including 5 set-null with column lists and 1 restrict. No `auth.users` triggers, 0 buckets, and `set_updated_at` is the only public function. Security advisor: 0 lints. Performance advisor: 13 "unused index" lints (empty tables) and 3 `unindexed_foreign_keys` INFO lints, for `habit_goals`, `habit_logs` and `project_documents`. Those 3 FKs are covered by the `user_id`-first unique keys, and EXPLAIN shows an Index Only Scan with both columns in the Index Cond, so they are accepted as false positives caused by column order.

**Not done:** no live two-user test, since it needs real auth users. The behavioural RLS check is the user's `M5.3` two-account test.
