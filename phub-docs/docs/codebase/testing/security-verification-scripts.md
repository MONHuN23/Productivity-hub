# Security Verification Scripts (RLS & Client Bundle)

- **Category:** `testing`
- **Last Updated:** 2026-12-01 — Created for `M5.3`: two-account RLS check (`npm run rls:check`) and client-bundle secret audit (`npm run audit:bundle`).
- **Verified Against:** `Task M5.3`

## Purpose

Two repeatable, user-run Node scripts that verify what offline unit tests can't. One checks real multi-tenant isolation on the hosted Supabase project through the public API. The other checks that a production build ships no server-only secrets to the browser. They are deliberately **not** part of `npm run verify` (which must stay offline and key-free). The manual walkthrough that uses them is [`../../verification/m5.3-security-and-live-ai-checklist.md`](../../verification/m5.3-security-and-live-ai-checklist.md).

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `scripts/rls-two-account-check.mjs` | Signs in as two test users with the publishable key, seeds tagged fixtures in all 9 tables, and runs ~230 SELECT/INSERT/UPDATE/DELETE isolation checks in both directions plus anon checks; prints a per-table pass matrix |
| `scripts/audit-client-bundle.mjs` | Scans `.next/static/**` and prerendered `.next/server/app/**/*.{html,rsc,body}` for server-only env values, server-only variable names, secret-shaped tokens and unexpected `NEXT_PUBLIC_*` names |
| `package.json` | `rls:check` (`node --env-file=.env.local --env-file-if-exists=.env.rls.local …`) and `audit:bundle` (`node --env-file=.env.local …`) |
| `phub-docs/docs/verification/fixtures/m5.3/{v1,v2}/` | Non-private `.md` / `.txt` / `.pdf` fixtures for the live AI walkthrough (v2 shares v1's filename so it syncs into the same document) |

## Entry Points

- `npm run rls:check` — needs `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`.env.local`) and `RLS_USER_{A,B}_{EMAIL,PASSWORD}` (git-ignored `.env.rls.local`). Exit `0` all pass, `1` any failure, `2` setup error (missing env, sign-in failure, same account twice).
- `npm run audit:bundle` — run after `npm run build`. Exit `0` clean, `1` findings, `2` no build output or failed positive control.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — the RLS check asserts the migration's contract: owner-only policies (`42501` on forged `user_id`), composite `(parent_id, user_id)` FKs (`23503` on cross-tenant links), no `anon` grants, `goals → life_areas` `ON DELETE RESTRICT` (cleanup order).
  - [backend/env-config.md](../backend/env-config.md) — both scripts follow its public vs server-only split: the RLS check refuses any key that isn't `sb_publishable_…`, and the audit allows only the two public variable names.
- **Key external packages / services:**
  - `@supabase/supabase-js` — direct PostgREST/Auth calls with `persistSession: false` (no new dependency).
  - Node ≥ 22 `--env-file` / `--env-file-if-exists` (project runs Node 26); hosted Supabase Free project for `rls:check`.

## Dependent Modules (What Uses This Module)

- None yet (run by the user and agents during M5.3 / M5.4 and after RLS-touching migrations).

## Important Implementation Details & Invariants

- **Never prints secrets.** Emails, passwords and keys are never logged; the audit reports only rule, file and match length. Only the Supabase host is printed.
- **Strict expected codes.** Rejections must carry the exact Postgres code (`42501` for RLS/grant, `23503` for FK). A network error (no code) counts as **FAIL**, so an outage can't pass as "rejected". RLS `WITH CHECK` runs before FK and unique checks, so a forged-owner insert yields `42501` even on `user_settings` (PK clash).
- **Forged rows point at the victim's own parents**, so FKs would accept them: only RLS can stop them. Cross-tenant link rows use the attacker's own `user_id`, so only the composite FK can stop them.
- **Positive controls first:** each owner must see each own fixture (1 row), so "0 rows" checks can't pass on an empty seed. Hijack attempts are confirmed from the victim's side (field unchanged, row still present).
- **Fixtures** are tagged `[rls-check <runId>]` (titles/names) or `rls-check-…` (filenames), swept before seeding and in `finally`. Deleting the habit cascades `habit_goals` and `habit_logs`. `user_settings` is insert-or-ignore and left in place. Use throwaway test accounts only.
- **Audit controls:** a positive control requires the public Supabase URL to be inlined somewhere (proves the scan reads real build output with the same env). Server-only values to search for come from the variable **names** in `.env.local`, not the whole OS environment. A planted-value negative control was confirmed to FAIL (audit-history §6).
- Keep both scripts out of `tests/` and Vitest: they need network and real credentials.
