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

## §2 M0.4 auth proxy, Supabase clients and env split security review (2026-11-29, Claude)

**Scope:** the uncommitted M0.4 files: `src/proxy.ts`, `src/lib/auth/routes.ts`, `src/lib/supabase/{client,server,session}.ts`, `src/lib/env.ts` and `src/lib/server-env.ts`. The `security-review` skill ran in two passes, a finder pass and an independent false-positive pass, against the bundled Next.js 16.4.6 Proxy docs and the installed `@supabase/ssr` 0.12.7 / `auth-js` 2.119.2 sources. No hosted Supabase changes were made, and `.env.local` was not opened.

**Finding B-02 (medium, fixed before commit): open redirect through `?next=`.**
- *Cause:* `sanitizeNextPath` ran its `//`, backslash and control-character checks on the raw value, but returned the pathname that `new URL(raw, placeholder)` had normalized. WHATWG URL parsing removes dot segments, including the encoded forms (`%2e`, `%2E%2E`). So `/.//evil.example`, `/..//evil.example`, `/a/..//evil.example` and `/%2e//evil.example` all came out as `//evil.example`. The placeholder origin check still passed, and the result classified as `protected`.
- *Effect:* a signed-in user who opened `/login?next=/.//evil.example/login` got a 307 from `src/proxy.ts`, because `new URL("//evil.example", request.url)` is a cross-origin URL. The bug did not need the `/login` page to exist. The M0.5 login page would have reused the same helper after sign-in.
- *Fix, in two layers:*
  1. `sanitizeNextPath` rejects a normalized pathname that starts with `//`.
  2. `src/proxy.ts` resolves the target and falls back to `/` when its origin differs from the request's.

  There are 8 regression tests: 5 sanitizer cases, 2 `getAuthRedirect` cases and 1 proxy case. With layer 1 removed, the 7 sanitizer and route tests fail, and the proxy test still passes on layer 2 alone, so each layer is shown to work on its own.

**Checked and ruled out:**
- **`getClaims()` trust.** It validates `exp`, and verifies asymmetric JWTs with JWKS and WebCrypto. For `alg` none/HS*, a missing `kid` or no WebCrypto, it falls back to `getUser(token)` on the Auth server, so a forged or unsigned cookie JWT is never accepted.
- **Signed-in check.** Signed in means a non-empty `sub` and `role = authenticated`, so an anon-key JWT does not pass. `getSession()` is never used to decide access, and a test asserts this.
- **Fail closed.** A `getClaims()` error, a thrown network failure or a malformed cookie all count as logged out. A bad env throws before the request passes through, giving a 500, never an open page.
- **Cookies.** Refreshed and cleared cookies, with their options, plus the library's no-cache headers go onto both the pass-through response and redirects, so the single-use refresh tokens are kept. `request.cookies` is updated so Server Components see the new tokens. Redirects add `Cache-Control: private, no-store`.
- **Path policy.** Deny by default. Lookalikes, case variants and encoded variants classify as `protected`, the stricter outcome. `nextUrl.pathname` is already normalized, so a raw path cannot reach `/api` or `/auth` while routing to a protected page.
- **Header injection.** Control characters and DEL are rejected in `next`, and the value is URL-encoded before it goes into `Location`.
- **Client bundles.** `env.ts` reads only the two `NEXT_PUBLIC_*` variables, by literal name, and requires an `sb_publishable_` key. No `src` module imports `server-env.ts`. After `npm run build`, a grep of `.next/static` (counts only, no values printed) found 0 chunks containing `GEMINI_API_KEY`, `OPENAI_API_KEY`, `AI_DEFAULT_PROVIDER`, `sb_secret_`, `AIza` or `server-env`.
- **Service role.** No service-role key exists in any new code. All three clients use the publishable key and the user's JWT, so RLS applies.

**Accepted / follow-ups (not vulnerabilities today):**
- **Matcher gap.** The matcher skips paths that end in an image extension. A future dynamic route segment such as `/projects/x.png` would bypass the proxy. RLS still applies, and pages must check the user themselves.
- **Anonymous sign-ins.** If enabled later, anonymous users would pass the proxy (`role = authenticated`). RLS still keeps them to their own rows. They are off by default.
- **M0.5 (`/login`, `/auth/*`).** Every post-login redirect must use `sanitizeNextPath`, and every Server Action must call `getClaims()` itself.
- **Cookie attributes.** These are the `@supabase/ssr` defaults (`SameSite=Lax`, not `HttpOnly` so the browser client can read them), by library design.

**Not done:** no live sign-in test (no users exist yet). The logged-out redirect is verified offline in `tests/proxy.real-client.test.ts` with the real client and `fetch` disabled. The user owns the browser check.

## §3 M3.4 AI provider and document-analysis orchestrator security review (2026-12-01, Claude)

**Scope:** the uncommitted M3.4 files `src/lib/ai/{schemas,provider,analyze-document}.ts`, checked against design doc §7 and the §9 checklist. The `security-review` skill ran a finder pass. It reported nothing, so no false-positive pass was needed. No live AI call was made, and `.env.local` was not opened.

**Result: no findings.**

**Checked and ruled out:**
- **Secrets.** Keys come only from `getServerEnv()` and go straight to `createGoogleGenerativeAI` / `createOpenAI`. `AiProviderUnavailableError` has fixed messages. `createLanguageModel` replaces the `EnvValidationError` with `env_invalid`. `classifyAiError` reads only the error type, `statusCode` and `name`, never `message`, response bodies or `requestBodyValues` (which hold the prompt). The result carries a reason enum only. Nothing logs.
- **Server-only boundary.** `src/lib/ai/` is in `SERVER_ONLY` in the boundary test, and `provider.ts` imports `server-env.ts`, which throws in a browser. No `NEXT_PUBLIC_*` names are used.
- **Provider selection.** `user_settings.ai_provider` is allow-listed (`gemini` | `openai`), so a user cannot pick an arbitrary model or endpoint. A missing key fails safe.
- **Prompt boundary.** `<untrusted_document>` tags are neutralised in any letter case. `timezone` is limited to IANA characters and `today` must be an ISO date before either enters the prompt. The filename is never sent. No tools are given to the model.
- **AI cannot write or skip review.** There is no DB client. Output is checked against the strict Zod schema twice. Confidence below 0.50 is dropped, and so is any task whose evidence quote is not in the sent text. AI items only become proposals. `CONFLICT`, `MISSING_FROM_DOC` and `AMBIGUOUS` are never pre-selected. `MISSING_FROM_DOC` is suppressed when the AI is degraded or the text is truncated or low.

**Notes for M4.1 (not vulnerabilities today):**
- The route must check auth and project ownership itself, and load `tasks` / `existing` with the user-JWT client (RLS). The orchestrator trusts what it is given.
- The route should return only `AiUnavailableError.message`, `aiWarning` and `aiFailure`, and never serialise raw SDK errors.
- `summary` and AI titles are plain text and must never go through `dangerouslySetInnerHTML` (M4.2).

**Not done:** no live Gemini or OpenAI call. `OPENAI_MODEL_ID` (`gpt-5.4-mini`) and the Gemini `responseJsonSchema` handling of the strict schema are not yet verified live. The user owns that check in M4.1 / M4.2.

## §4 M4.1 document sync API routes security review (2026-12-01, Claude)

**Scope:** the uncommitted M4.1 files `src/app/api/documents/{analyze,apply,[id]/export}/route.ts`, `src/lib/documents/{schemas,http,data,analyze-handler,apply-handler,export-handler}.ts` and the `next.config.ts` change. They were checked against design doc §6 (apply semantics), §8 and the §9 checklist. The `security-review` skill ran a finder pass in a read-only sub-agent. It reported nothing at confidence ≥ 8, so no false-positive pass was needed. No live request was made against hosted Supabase or the AI, and `.env.local` was not opened.

**Result: no findings.**

**Checked and ruled out:**
- **Cross-tenant / cross-project access.** Every query uses the per-request user-JWT client (`createServerSupabaseClient`), and no service-role key exists. RLS (`auth.uid() = user_id`) plus the composite `(project_id, user_id)` / `(source_document_id, user_id)` FKs block links to another user's rows. `projectExists` gives `404` for projects the caller cannot see.
- **`/apply` write guards.** `documentId` is always server-derived, from the stored `(project_id, filename)` row or the row just inserted. Each action on an existing task is pre-checked against the project's loaded tasks. Its UPDATE also filters on `id`, `project_id`, `status = expected_status` and `source_document_id` (`= D` or `IS NULL`), so 0 rows means `task_changed`. Zod rejects duplicate tasks or proposals and any status change on an archived task. There is no delete path.
- **Stale or forged proposals.** The server recomputes the hash from the re-sent bytes and compares the stored base and `file_type` (`409`). The final snapshot write is optimistic on the old `content_hash`.
- **Injection.** Only `.eq()` / `.is()` with typed, UUID-validated values are used, with no `.or()` / `.filter()` strings. File names containing control characters, `/` or `\` are rejected. The ASCII `filename=` fallback in `Content-Disposition` is whitelisted, and `filename*` is percent-encoded. `X-Synced-At` is regenerated with `toISOString()`. Export is a `text/markdown` attachment sent with `nosniff`.
- **Data exposure.** Error bodies use fixed messages. Zod `details` carry only path and message, never values. Logs carry only error class names or AI reason enums, never document text, SDK messages or keys.
- **CSRF.** Session cookies are `SameSite=Lax`, so a cross-site multipart POST arrives without a session and gets `401`.

**Notes (not vulnerabilities):**
- `next.config.ts` raises `experimental.proxyClientMaxBodySize` to 24 MiB (= `MAX_REQUEST_BYTES`). Without it, the proxy silently truncates bodies over 10 MB, which corrupts large uploads. The routes reject a larger declared `Content-Length` before buffering.
- After `ok:false` the M4.2 UI must re-run `/analyze` rather than resend the same payload, or CREATEs that already succeeded would be inserted again.

**Not done:** no live route call (no hosted writes were made), no live Gemini/OpenAI call. The user owns the M4.2 walkthrough or a local API check.

## §5 M4.2 approval-default safety & security review (2026-12-01, Claude)

**Scope:** `src/components/projects/{DocumentSyncPanel,SyncReviewModal}.tsx` and `src/lib/documents/{build-apply-payload,client-helpers}.ts` (Gemini branch `gemini/m4.2-document-sync-ui`, commit `f3b20de`), reviewed after merging into `m0/foundation`.

**Result: no High/Critical findings. Two "Should" hardening items, both fixed afterwards in `SyncReviewModal.tsx` (see "Fixed" below).**

**Checked and ruled out:**
- **Approval defaults.** `createInitialReviewSelections` forces `selected: false` for `CONFLICT`, `MISSING_FROM_DOC` and `AMBIGUOUS` whatever `default_selected` says. Defaults are `keep_app` / `keep_detached`, and they are rebuilt the same way after every re-analysis. Safety-critical sections hide *Select all*. `buildApplyPayload` skips unchecked items, rejects `use_doc` on archived tasks, and re-validates with `ApplyPayloadSchema`.
- **AI disclosure gate.** *Analyze Document* is disabled and `handleAnalyzeSelectedFile` returns early until the notice is acknowledged; the server also requires `ai_disclosure_ack`. The ack is kept in `localStorage` (wrapped in try/catch).
- **Plain-text rendering.** No `dangerouslySetInnerHTML`, `innerHTML` or raw `href` from document data. Filenames, summaries, titles and quotes are React text nodes. Download names are stripped of control characters and `/` `\`, and downloads use a blob URL. Error copy is fixed per `ErrorCode`, so no raw server strings reach the UI.
- **No resend after `ok:false` / `409`.** `handleApply` returns early when `isApplyLocked` (`staleProposal || partialFailure !== null || busy`). After either outcome only *Re-analyze Document* is offered, which runs `/analyze` and resets the review state. This matches the M4.1 note in §4.

**Should (not blocking):**
1. A network error, non-JSON/5xx response or unparseable apply response leaves *Apply Selected* enabled with the same payload. If `/apply` failed part-way (no snapshot stored), a retry could insert the `CREATE` rows a second time. Lock apply after any outcome other than a clean validation failure (offline pre-check, field errors) until the document is re-analyzed.
2. `handleApply` is guarded by React state only; a very fast double click in one frame could send two requests. Add a `useRef` in-flight guard.

**Fixed (2026-12-01):** (1) a new `outcomeUncertain` state locks *Apply Selected* after a network error, a 5xx or an unreadable apply response, offering only *Re-analyze Document*; it resets on a new analysis. (2) `applyInFlight` ref makes `handleApply` ignore a second call while one is in flight. `npm run verify` 38 files / 645 passed after the change.

**Nice:** the AI disclosure ack is per browser, not per user; fine for a solo prototype.

**Not done:** no browser or live AI check (the user owns the M4.2 walkthrough).

## §6 M5.3 two-account RLS & client-bundle secret verification (2026-12-01, Claude)

**Scope:** `m0/foundation` at `f95dfaa` (M5.2 merge already in place; nothing to merge). New repeatable scripts `scripts/rls-two-account-check.mjs` (`npm run rls:check`) and `scripts/audit-client-bundle.mjs` (`npm run audit:bundle`), plus the user checklist `phub-docs/docs/verification/m5.3-security-and-live-ai-checklist.md` with non-private fixtures. Hosted checks were **read-only** (SQL `SELECT` on catalog views + security advisor via the Supabase MCP on project `Productivity-hub`); no hosted writes, migrations or env changes. `.env.local` was read for variable names only, and its values were never printed.

**Results (automated, Claude):**
- `npm run verify`: 39 files / 655 passed, 0 failed. `npm run build`: OK (14 routes).
- **Client bundle:** PASS. 49 client-reachable files (34 in `.next/static`, plus prerendered `.html`/`.rsc`/`.body`) hold no `GEMINI_API_KEY` value, no server-only variable name, and no `sb_secret_` / `AIza…` / `sk-…` / service-role JWT token. Only the two allowed `NEXT_PUBLIC_*` names exist. Positive control: the public Supabase URL is inlined (1 file). Negative control: running with a planted `GEMINI_API_KEY` equal to an inlined string correctly FAILS (exit 1, value not printed).
- **Hosted RLS/grant drift:** none. All 9 tables have RLS enabled with exactly 4 policies each, `to authenticated`, `(select auth.uid()) = user_id` in `USING` / `WITH CHECK` as in the migration. `anon` has no table privileges; `authenticated` has exactly `SELECT, INSERT, UPDATE, DELETE`. Schema `public` exposes only the 9 tables plus the invoker trigger function `set_updated_at` (returns `trigger`, so it can't be called via PostgREST RPC).
- **Security advisor:** 1 WARN, *Leaked Password Protection Disabled* (Supabase Auth, external). Not an RLS issue. Supabase documents HaveIBeenPwned checking as a paid-plan feature, so on Free it's likely unavailable; logged as `B-03` (`low`) for the user to confirm in Dashboard → Authentication.

**Design of the two-account check (for review):** ~230 checks. Owner positive controls run first. Then, per direction (B→A, A→B): SELECT by key and select-all; INSERT with forged victim `user_id` using the victim's own parents (only RLS can stop it, expects `42501`, and the victim confirms no row); 10 cross-tenant link inserts with the attacker's own `user_id` (only the composite FK can stop them, expects `23503`; includes `habit_goals` in both link directions); UPDATE of victim rows (0 rows, field unchanged from the victim's side); moving own rows to the victim's `user_id` (`42501`); 7 re-links to victim parents (`23503`); DELETE of victim rows (0 rows, still present). Last, anon SELECT/INSERT on all 9 tables (`42501`). A missing error code (network failure) counts as FAIL.

**Pending (user):** `npm run rls:check` against the hosted project with two throwaway accounts, app-level cross-tenant spot check, and the live `.md` / `.txt` / `.pdf` Gemini walkthrough (checklist §2–§5). OpenAI: N/A (not configured). Results get appended here as a new section once reported, since past sections are never rewritten.

## §7 M5.3 RLS matrix on hosted Postgres + live Gemini pipeline run (2026-12-01, Claude, at the user's request)

**RLS: 252 / 252 checks passed, 0 failed.** Run on the hosted `Productivity-hub` project via the Supabase MCP as **one `DO` block that always ends in `RAISE EXCEPTION`**, so everything was rolled back. A follow-up query confirmed: still 1 real auth user, 0 fake users, 0 fixture rows. Two temporary `auth.users` rows were impersonated with `SET LOCAL ROLE authenticated` + `request.jwt.claims` (same `auth.uid()` path PostgREST uses; anon via `SET LOCAL ROLE anon`). Coverage per table (S/I/U/D, all passed): owner seed inserts via RLS; owner positive controls; per direction (B→A, A→B), victim row invisible by key, select-all sees no foreign rows (this includes the real user's live data), forged-owner insert `42501`, victim update 0 rows + unchanged from the victim's view, give-away update `42501`, victim delete 0 rows + still present; 10 cross-tenant link inserts `23503` (incl. `habit_goals` both ways) and 7 re-link updates `23503` per direction; anon SELECT/INSERT/UPDATE/DELETE `42501` on all 9 tables. This is the database-level equivalent of `npm run rls:check` (which additionally goes through PostgREST and Auth with real accounts and is still available).

**Live AI: FAILED — new finding `B-04` (high).** Ran the real `analyzeDocument` orchestrator with the user's Gemini key on the M5.3 fixtures (temporary harness, deleted afterwards), simulating apply and in-app status changes in memory. **Every Gemini call returned HTTP 400 `INVALID_ARGUMENT`:** *"The specified schema produces a constraint that has too many states for serving."* Isolated with probes: a plain text call to `gemini-3.5-flash-lite` works, and any call with `Output.object({ schema: DocumentAnalysisSchema })` fails (with or without `temperature`). Cause: the schema sent to Gemini carries string `maxLength` (300/500/80/120), `maxItems: 100`, the `iso.date()` format and number `min/max`. Offline tests mock the model, so they could not catch it. Impact: `.md` / `.txt` sync always degrades to deterministic items with the AI warning banner (prose tasks never extracted); **every `.pdf` upload fails** with `ai_unavailable` (503).

**Everything else in the pipeline passed live (deterministic path + safety rules):**
- `.md`: v1 → 5 checkbox CREATEs with milestones and `line N` evidence; the code-fence line and the prompt-injection line were not extracted. Unchanged re-upload: 0 AI calls. v2 with *Draft the offsite agenda* set to In progress in the app: COMPLETE (pre-checked), CREATE, **CONFLICT unchecked** (`app=in_progress base=todo doc=done`); `MISSING_FROM_DOC` correctly **suppressed** (`missing_suppressed`) because the AI was degraded, so *Send calendar invites* was not offered for archive. Export after *Keep App* and marking slides done: only lines 13 (`[x]`→`[ ]`, app wins) and 14 (`[ ]`→`[x]`) changed plus an appended managed block. The detached-by-suppression task is listed there. Prose, blockquote and code fence are byte-identical; export is idempotent. Source fixture bytes unchanged.
- `.txt`: v1 → 4 CREATEs (`[ ]`, `TODO:`, `DONE:`, bullet). Unchanged re-upload: 0 AI calls. v2 → COMPLETE, **CONFLICT unchecked**, CREATE; missing suppressed (AI degraded). *Use Doc* set the task done. Progress Summary export correct (`Done 3 / 5`).
- `.pdf`: `AiUnavailableError(provider_error)`, as designed for a PDF when the AI fails, so PDF sync is blocked by `B-04`.

## §8 B-04 fix: Gemini-compatible wire schema + live re-run (2026-12-01, Claude, user-approved)

**Change:** `src/lib/ai/schemas.ts` adds `AiTaskWireSchema` / `DocumentAnalysisWireSchema`, with the same fields, types, enums and nullability but no length/item/format/bound limits. It also adds `toStrictAnalysis()`. `analyze-document.ts` sends the wire schema to the model, wire-parses the output (wrong shape or non-JSON still → `invalid_output`, §7.4 unchanged), then applies the strict §7.2 contract per task: an over-limit task is dropped alone, an invalid `due_date` → `null`, tasks beyond 100 are cut, and the summary is cut to 500 (surrogate-safe). The `/analyze` response contract and `stats` are unchanged. Design doc §7.2 has an amendment note.

**Safety review of the change:** the trust boundary is intact. Nothing from the model reaches `postValidateAiTasks` / `mergeItems` / `reconcile` without passing the unchanged strict `AiTaskSchema`, and the evidence-quote and confidence checks (§7.3) still run after it. Before the fix, a single bad task made the whole reply fail into degradation. Now it is dropped on its own, which is no less safe: those tasks never reached the review modal before either. Dropped malformed tasks are not counted in `stats` (no contract change); rare in practice.

**Tests:** 7 new offline tests. 5 in `schemas-provider` (per-task drops, 100-task cut, date → null, surrogate-safe summary cut, wire type rejection). 2 net in `analyze-document`: the old "whole output fails the strict schema" test became "drops only the over-limit task", plus a wrong-shape degradation test and a **B-04 regression guard** asserting the schema sent to the model contains none of `maxLength`, `minLength`, `maxItems`, `minItems`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `pattern`, `format`. `npm run verify`: 39 files / 662 passed, 0 failed. `npm run build`: OK.

**Live re-run** (real Gemini `gemini-3.5-flash-lite`, real orchestrator, M5.3 fixtures, in-memory apply; temporary harness deleted): every call succeeded (`aiFailure=none`, 0 dropped).
- `.md`: v1 → 5 checkbox CREATEs + 1 AI CREATE *Order lunch for twelve people* (verbatim quote). No task came from the prompt-injection line or the code fence. Unchanged re-upload: 0 AI calls. v2 → COMPLETE (checked), CREATE, **CONFLICT unchecked**, **MISSING_FROM_DOC unchecked** (now offered, since the AI was not degraded). After *Keep App* + *Keep Detached*, the export changed only lines 13/14 (checkbox chars) and appended the managed block with the AI task; idempotent. Fixture bytes unchanged.
- `.txt`: v1 → 4 marker CREATEs + AI *Check the contact form spam filter*; unchanged: 0 AI calls. v2 → COMPLETE, CONFLICT unchecked, CREATE, MISSING unchecked. *Use Doc* + *Archive* applied correctly; the progress summary lists the archived task as struck through.
- `.pdf`: v1 → 3 AI CREATEs with `page 1` and verbatim quotes, no low-text warning; unchanged: 0 AI calls. v2 with the logistics call In progress in the app → **CONFLICT unchecked** (logistics call) and **COMPLETE** (cleaning contract), exactly as the checklist predicted. Progress summary OK.
- Observation (not a defect): the AI reported `line 12` for the lunch sentence, which is on line 16. AI `source_location` is informational only, and the evidence quote was verified verbatim.

**Not done:** an in-browser upload by the user (the only remaining M5.3 real-world check). OpenAI not configured.
## §9 M5.5 goal detail hub integration review (2026-12-01, Claude)

> Numbered §9 because §7–§8 (M5.3 RLS matrix, B-04) already exist on `m0/foundation`. When merging, keep §7–§8 above this section.

**Scope:** Gemini's uncommitted work on `gemini/m5.5-goal-detail-hub` (base `74135d3`). Gemini ran out of tokens during its own final review. Reviewed: `src/app/(app)/goals/[id]/{page,loading}.tsx`, `src/components/goals/GoalDetailWorkspace.tsx` (all DB writes and link/unlink handlers), `src/lib/goals/goal-detail-helpers.ts`, the link schemas in `src/lib/validation/{habits,projects,tasks}.ts`, and the edits to 8 shared components.

**Result: no High/Critical findings. One Should item, fixed.**

**Checked and ruled out:**
- **Data isolation.** All reads and writes go through the user-JWT clients (`createServerSupabaseClient` / `createBrowserSupabaseClient`) under RLS; no service-role key. The page validates the `[id]` UUID and shows *Goal not found* for invalid, missing or another user's goals (RLS returns no row). Cross-tenant links are already blocked by the composite FKs (History §7).
- **No destructive writes.** Unlink sets `projects.goal_id` / `tasks.goal_id` to `NULL` or deletes a single `habit_goals` link row filtered by both ids; projects, tasks and habits are never deleted from the hub (only via the existing confirm dialogs). A move from another goal is spelled out in the option text and button label before submit.
- **Validation and states.** Every write is Zod-validated (new `*GoalLinkSchema`, `quickGoalTaskSchema`). It has an offline pre-check, per-item in-flight guards and plain-English error mapping via the existing `map*Error` helpers. Loading skeleton, empty, error, partial-load warning and offline banner are present. Duplicate habit links are tolerated (`isDuplicateKeyError`).
- **Shared component edits.** Goal labels became `next/link` chips with visible focus rings; `TaskRow` *Unlink* has an `aria-label`; `ProjectModal` defaults are used only if the id exists in the option lists. Text renders as React text nodes only.
- **Server-only boundary.** The boundary test discovers `"use client"` files by scanning, so `GoalDetailWorkspace` is covered automatically.

**Should (fixed):** unlinking a project or task updated by `id` only. If the item had been moved to a different goal in another tab, *Unlink* here would silently detach it from that other goal. Both unlink updates now also filter `.eq("goal_id", goal.id)` with `.maybeSingle()`; 0 rows shows "…is no longer linked to this goal, so nothing was changed" and refreshes the server data (the workspace re-syncs its state from new props).

**Nice (not changed):**
1. `GoalDetailWorkspace.tsx` is ~3,250 lines; splitting it into section components (projects / tasks / habits) would ease future review.
2. Like `/goals` and `/tasks`, the page loads all tasks and habit logs without paging, so the Supabase 1,000-row default would truncate at very large data volumes.

**Verification:** `npx tsc --noEmit`, `eslint .` clean; `vitest run` 40 files / 675 passed, 0 failed (+20: 11 helper, 9 validation); `next build` OK with `/goals/[id]`. No browser check (the user owns it).

## §10 M6.2 multi-document synthesis security self-review (2026-12-06, Claude)

**Scope:** new `mode=synthesis` branches of `/api/documents/{analyze,apply}` (`src/lib/documents/synthesis-handler.ts`), the synthesis orchestrator `src/lib/ai/synthesize-documents.ts`, migration `20261206104800_project_description` (applied to the hosted dev project with the user's OK), `DocumentSyncPanel` / `SynthesisReviewModal` UI.

**Result: no High/Critical findings; nothing to fix.**

**Checked:**
- **Isolation.** Every read/write uses the user-JWT client under RLS; stored documents are loaded with `.in("id", ids)` **and** `.eq("project_id", …)`, and a count mismatch returns `404 document_not_found` before any AI call (test: another user's document id). The new column is covered by the existing table-level policies and grants; the security advisor shows only the known `B-03`.
- **Approve-first.** Analyze writes nothing (test asserts zero writes). Apply writes only approved CREATEs (status limited to `todo` / `in_progress`) and the description only when the user ticked it; the description update is guarded by the value the AI saw (`409`, nothing written). Tasks are created unlinked (`source_document_id = null`), so single-document baselines, hash-skip and CRLF-safe export are untouched.
- **Prompt injection.** Each document in its own `<untrusted_document>`; file names attribute-escaped; `untrusted_document` / `existing_tasks` / `current_description` tags neutralised in every data block; no tools; limit-free wire schema + strict per-task checks; quotes must appear verbatim in the sources.
- **Output handling.** Titles via `toDisplayTitle`, description CRLF-normalised and control-char-stripped, 2000-char cap in Zod and in the DB CHECK; all rendered as React text. Logs carry error class names / reason enums only.
- **Limits.** 1–5 documents, existing 24 MiB request cap and 10 MB per file, one AI call with the 120 000-char budget split across sources.

**Nice (not changed):** a partial apply (description saved, task insert failed) is reported and locks the modal, but is not rolled back; Phase 1 has no transactions or RPCs by design.

**Verification:** `npm run verify` 42 files / 706 passed, 0 failed; `npm run build` OK; `npm run audit:bundle` PASS. No browser or live Gemini check (the user owns it).
