# Vitest, Lint & Verify Pipeline

- **Category:** `testing`
- **Last Updated:** 2026-12-06 — `M6.2`: `tests/unit/synthesis-routes.test.ts` (12), `tests/lib/ai/synthesize-documents.test.ts` (8), +3 synthesis payload tests, `in()` filter in `fake-supabase.ts`, `synthesis-handler.ts` added to the server-only list; `npm run verify`: 42 files / 706 tests.
- **Verified Against:** `Task M5.5`

## Purpose

Owns the automated local and CI verification pipeline (`npm run verify`) that enforces strict TypeScript compilation, Next.js ESLint rules, and Vitest unit tests before any task can be marked `IMPLEMENTED_UNVERIFIED`.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `vitest.config.mts` | ESM Vitest configuration (`node` environment, `tests/**/*.test.ts(x)`, `@` path alias to `src/`) |
| `tests/smoke.test.ts` | Initial bootstrap smoke test verifying Vitest runner wiring and `@/lib/utils` |
| `tests/spikes/remark-crlf.test.ts` | M0.2 spike: remark-gfm checkbox offsets on LF vs CRLF (4 tests) |
| `tests/lib/env.test.ts` | Public env validation, the `getPublicEnv` read of `process.env`, no values in errors |
| `tests/lib/server-env.test.ts` | Server env rules (provider/key pairing, blanks) and the browser `window` guard |
| `tests/lib/auth/routes.test.ts` | Pure route policy: path classes, `?next=` sanitizer (open-redirect cases incl. dot segments), redirect targets |
| `tests/lib/validation/auth.test.ts` | Auth Zod schemas (`loginSchema`, `signupSchema`) and `mapAuthError()` offline/safe-copy mapping |
| `tests/lib/validation/settings.test.ts` | Settings Zod schema, IANA timezone validation/detection, and DB normalizers |
| `tests/lib/validation/life-areas.test.ts` | Life Areas Zod schema, starter life areas validity, preset normalization, and `mapLifeAreaError()` (`23503`, `23505`, offline) |
| `tests/lib/validation/goals.test.ts` | Goals Zod schemas (`goalSchema`, `goalProgressUpdateSchema`), DB status/date/manual boundaries, normalizers, and `mapGoalError()` |
| `tests/lib/goals/progress-summary.test.ts` | `buildGoalProgressSummaries()`, `resolveEffectiveGoalPercent()`, and UTC-safe `formatLocalDateDisplay()` |
| `tests/lib/validation/habits.test.ts` | Habits Zod schemas (`habitSchema`, `habitLogToggleSchema`), DB schedule CHECK boundaries, `isDuplicateKeyError()`, and `mapHabitError()` |
| `tests/lib/habits/sync-helpers.test.ts` | `diffHabitGoalLinks()` and `syncHabitGoalLinks()` insert-first ordering and partial-failure reconciliation |
| `tests/lib/habits/habit-metrics.test.ts` | `computeHabitMetrics()`, `formatHabitSchedule()`, `normalizeHabitRecord()`, and UTC-safe `formatLongLocalDate()` across `week_starts_on` `0` and `1` |
| `tests/lib/validation/tasks.test.ts` | Tasks Zod schemas (`taskSchema`, `quickProjectTaskSchema`), DB CHECK limits, `resolveTaskCompletedAt()`, `buildQuickToggleUpdate()`, and `mapTaskError()` |
| `tests/lib/validation/projects.test.ts` | Projects Zod schema (`projectSchema`), `isValidUuid()`, `normalizeProjectStatus()`, and `mapProjectError()` |
| `tests/lib/projects/project-helpers.test.ts` | `groupTasksByMilestone()`, `extractMilestoneLabels()`, `computeProjectCompletionStats()`, `buildProjectCompletionMap()`, Goal `auto` roll-up consistency, `filterTasks()`, and sorting |
| `tests/proxy.test.ts` | `src/proxy.ts` with a fake `@supabase/ssr` client: redirects, fail-closed cases, refreshed/cleared cookies on redirects, `getClaims`-only, matcher |
| `tests/proxy.real-client.test.ts` | `src/proxy.ts` with the real `@supabase/ssr` client and `fetch` stubbed to fail: logged-out redirects need no network |
| `tests/domain/{dates,habit-streaks,goal-progress}.test.ts` | M1.1 focused checks of the trickiest rules (DST `getTodayLocal`, mid-day grace, Mon/Sun weeks, consistency denominator, goal roll-up dedupe) |
| `tests/domain/{markdown-parser,markdown-patcher,text-pdf-parser}.test.ts` | M3.2 focused checks: normalisation/fingerprints, checkbox offsets (LF/CRLF/BOM, `*`/`1.`/`1)`/nested/blockquote), managed block append/replace/idempotency/malformed/`ph:` hints, `applyEdits` guards, progress summary, `.txt` patterns, PDF limits (in-test minimal PDF builder, no fixtures) |
| `tests/lib/ai/schemas-provider.test.ts` | M3.4: §7.2 schema caps; M5.3 (B-04): limit-free wire schema, `toStrictAnalysis` per-task drops, 100-task cut, invalid `due_date` → `null`, surrogate-safe summary cut; (title/evidence/section/location lengths, confidence range, real dates, 100-task cap), provider allow-list and Gemini/OpenAI switch, missing key / invalid env errors carry no key or env text |
| `tests/lib/ai/analyze-document.test.ts` | M3.4 orchestrator with `MockLanguageModelV4` (`ai/test`, no network, no keys) — M5.3 (B-04): schema sent to the model has no `maxLength`/`maxItems`/`format`/`minimum`… keywords, an over-limit task is dropped alone, a wrong-shape output degrades; tag neutralisation and single wrapper, call shape (one call, no tools, temperature 0, JSON output), timezone injection rejected, low-confidence and unverified-quote drops + stats, merge/dedup, unchanged short-circuit = 0 calls (plus `force` / unsynced re-runs), 429/500 degradation on `.md` with one SDK retry and T7 suppressed, missing key on `.txt`, schema-invalid and non-JSON output, PDF + AI failure → `ai_unavailable`, PDF happy path, truncation at a line boundary + `ai_truncated` |
| `tests/helpers/pdf.ts` | Shared minimal-PDF builder (`buildPdf`) used by the PDF parser and AI tests; not a test file |
| `tests/domain/reconciler.test.ts` | M3.3 checks: §3.3 similarity (0.80 inclusive boundary, just above/below, lossless prefilter sweep, code-point Levenshtein), §3.4 pool/hint/exact/fuzzy/greedy/ambiguity, AI-vs-deterministic and AI-vs-AI dedup (whole-token evidence containment), every §6 row T0–T8 plus the 8 worked checks, `MISSING_FROM_DOC` suppression, safety invariants (no delete, risky kinds unchecked, every linked task accounted for, immutability, zero duplicates on re-sync), import purity |
| `tests/unit/synthesis-routes.test.ts` | M6.2 synthesis branches of `handleAnalyze` / `handleApply` (12 tests) on the RLS fake client with the real synthesis orchestrator (offline model): `401`, disclosure, 0 / > 5 documents, `404` for another user's project or document (no AI call), stored + uploaded sources in one pass with a contract-valid response and no writes, `503`; apply creates unlinked tasks, description guarded by `expected` (`409`, nothing written; `IS NULL` for a first description), invalid payloads, other user's project, insert failure → `ok:false` |
| `tests/lib/ai/synthesize-documents.test.ts` | M6.2 orchestrator (8 tests): one model call, contract-valid proposals + description, drops (done, unverified quote, low confidence, cross-document duplicates, existing tasks incl. archived / doc-linked), `AiUnavailableError` on 429 / missing key, low-text skip, budget split + `ai_truncated`, prompt tag neutralisation + filename escaping, `toProposedDescription` |
| `tests/unit/domain.test.ts` | M1.2 exhaustive domain unit suite (44 tests): IANA/fractional timezones, spring-forward & fall-back DST transitions, Mon vs. Sun week boundaries, `YYYY-MM-DD` arithmetic, `fixed_days` & `weekly_target` streaks, 7-day consistency, and `auto`/`manual` goal & project progress |
| `tests/unit/parsers-patcher.test.ts` | M3.5 document parsers & patcher unit suite (34 tests): `-`/`*`/`+`/`1.`/`1)`/nested/blockquote/BOM checkbox extraction, LF/CRLF/BOM byte preservation outside edited offsets, idempotent managed-block append/replace/malformed errors, `ph:` hint re-match after in-app rename via real `matchItems`, `.txt` patterns & UTF-8 validation, PDF > 10 MB / > 50 pages / low-text (`< 50`/page & `< 20` total) warnings, and Progress Summary export |
| `tests/unit/reconciler.test.ts` | M3.5 reconciler unit suite (23 tests): exact fingerprint & duplicate ordering, fuzzy `0.80` boundary (exact / just above / just below) & lossless prefilters, `0.05` ambiguity margin & 5-candidate cap, every §6 row `T0–T8` + all 8 worked `A/B/D` checks, 3-decimal rounded pre-check thresholds, zero duplicates on re-sync & `CONFLICT` + `keep_app` → `T3` lifecycle, and AI dedup (fingerprint, fuzzy, whole-token evidence containment, AI-vs-AI confidence) |
| `tests/unit/document-routes.test.ts` | M4.1 Route Handler suite (40 tests) on `handleAnalyze` / `handleApply` / `handleExport` with an in-memory RLS fake client and the real orchestrator (offline model seam): `401` (logged out, auth throws), `400` (disclosure, bad project id, non-multipart, `.docx`, > 10 MB file, oversized `Content-Length`, invalid UTF-8, bad JSON / Zod payload with path-only details, control-char title), `404` (other user’s project / document), `409` (hash or base mismatch, damaged block), `503` PDF AI failure, generic `500` without message leak, contract validation of every response, analyze/export write nothing, unchanged = 0 model calls, task paging > 1000, emoji evidence, apply order (unsynced doc insert → tasks → snapshot), every action kind with `project_id` + `status` guards, `task_changed` / `task_not_found` / `db_error` keep the old snapshot, never-finished row reuse, PDF `raw_text` |\n| `tests/lib/documents/schemas-http.test.ts` | M4.1 contract & upload helpers (31 tests): `countCodePoints`, code-point caps (500-emoji evidence accepted, 501 rejected), `ApplyPayloadSchema` kinds / rejections / duplicate & archived guards / 2 500 cap, `readUploadedFile` name/extension/size rules (exact 10 MB accepted), `Content-Disposition` fallback + `filename*` |\n| `tests/helpers/fake-supabase.ts` | Shared in-memory user-JWT Supabase stand-in for the document handlers (RLS by `user_id`, `project_documents` unique key, call log, injected failures); not a test file |\n| `tests/unit/analyze-document.test.ts` | M3.5 mocked AI pipeline unit suite (23 tests): mocked Gemini & OpenAI models (`MockLanguageModelV4` via `resolveModel`), unchanged SHA-256 short-circuit across `.md`/`.txt`/`.pdf` (0 AI calls), short-text `< 20` char skip without warning, mocked 429/500/timeout/invalid-JSON graceful degradation on `.md` & `.txt` (`aiWarning` + `T7` suppressed), `.pdf` + AI failure → `AiUnavailableError` (`ai_unavailable`), unverified quote & low-confidence drops, truncation (`ai_truncated` + `T7` suppressed), and `<untrusted_document>` tag neutralization |
| `tests/lib/documents/build-apply-payload.test.ts` | M4.2 payload mapping & safety defaults (11 tests): `createInitialReviewSelections` (forces `CONFLICT`/`MISSING_FROM_DOC`/`AMBIGUOUS` unchecked), `groupProposalsBySection` (6 §8.1 sections), `buildApplyPayload` validated with `ApplyPayloadSchema` across all 6 proposal kinds, inline edits, code-point caps, archived conflict guard, and `formatApplySummary` |
| `tests/lib/documents/client-helpers.test.ts` | M4.2 client helpers (15 tests): exhaustive `ErrorCode` and `ApplyResultError` copy coverage, file size/type/name validation (≤ 10 MB), `parseDocumentApiError` (incl. `409`, `413` free-host limit, empty `500` export), offline classification, RFC 5987 `Content-Disposition` filename extraction, and timestamp/row formatting |
| `tests/lib/dashboard/dashboard-helpers.test.ts` | M5.2 dashboard helpers (7 tests): overdue vs. due-today task selection, recently completed overdue retention, today's `fixed_days` + `weekly_target` habits, 7-day consistency averaging across measurable habits, Life Area goal grouping, active project progress stats, and empty-workspace detection |
| `tests/lib/goals/goal-detail-helpers.test.ts` | M5.5 goal hub helpers (11 tests): `detectGoalMove` (unlinked / same goal / known and unknown source goal), project and task link partitions with move ordering and the project→task double-count guard (active + archived linked projects), project task roll-up, habit partitions (active before archived, deduped links), live linked-habit metrics, and `buildGoalDetailSnapshot` recomputing `auto` vs `manual` progress, link/unlink and check-in toggles |
| `tests/architecture/domain-purity.test.ts` | Static guard for Core Invariant 3: every import in `src/lib/domain/*` (type-only included) is a domain file, `@/types/sync`, or an allowed package (`date-fns`, `@date-fns/tz`, `zod`, `remark`, `remark-gfm`, `unist-util-visit`, `mdast`, `unpdf`, `node:crypto`); `src/types/sync.ts` may import only `zod` |
| `tests/architecture/server-only-boundary.test.ts` | Static import-graph guard: no `"use client"` file, `env.ts` or `supabase/client.ts` may reach a server-only module (incl. the M4.1 document handlers and `lib/documents/data.ts`) |
| `eslint.config.mjs` | ESLint v9 flat config combining `eslint-config-next/core-web-vitals` and `typescript` |
| `.github/workflows/ci.yml` | Free GitHub Actions CI workflow running `npm ci` and `npm run verify` on push/PR |
| `package.json` | Defines `typecheck`, `lint`, `test`, and composite `verify` npm scripts (the network-using `rls:check` / `audit:bundle` scripts are documented in [security-verification-scripts.md](security-verification-scripts.md) and are not part of `verify`) |

## Entry Points

- `npm run verify` (`package.json`) — Runs `npm run typecheck && npm run lint && npm run test` sequentially.
- `npm run typecheck` (`package.json`) — Runs `tsc --noEmit --incremental false` across the project.
- `npm run lint` (`package.json`) — Runs `eslint .` using `eslint.config.mjs`.
- `npm run test` (`package.json`) — Runs `vitest run` in non-watch mode.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](../frontend/app-shell.md) — `tests/smoke.test.ts` imports `cn` from `src/lib/utils.ts`; boundary test checks `Sidebar.tsx`.
  - [frontend/auth-and-settings.md](../frontend/auth-and-settings.md) — validation suites import `src/lib/validation/{auth,settings}.ts`; boundary test checks `LoginForm.tsx`, `SignupForm.tsx`, and `SettingsForm.tsx`.
  - [frontend/goals-and-life-areas.md](../frontend/goals-and-life-areas.md) — validation and progress suites import `src/lib/validation/{life-areas,goals}.ts` and `src/lib/goals/progress-summary.ts`; boundary test checks all 7 `"use client"` components (`GoalsWorkspace`, `GoalCard`, `GoalModal`, `DeleteGoalDialog`, `LifeAreaModal`, `DeleteLifeAreaDialog`, `ModalDialog`).
  - [frontend/habits.md](../frontend/habits.md) — validation, sync-helper, and metrics suites import `src/lib/validation/habits.ts` and `src/lib/habits/{sync-helpers,habit-metrics}.ts`; boundary test checks all 4 `"use client"` components (`HabitsWorkspace`, `HabitCard`, `HabitModal`, `DeleteHabitDialog`).
  - [frontend/calendar.md](../frontend/calendar.md) — `tests/lib/calendar/calendar-helpers.test.ts` (18 tests) covers month matrix (Mon/Sun, 4/6-week months, DST months), grouping, habit start date and weekly progress; boundary test covers `CalendarWorkspace`, `MonthGrid`, `SelectedDayPanel`.
  - [frontend/dashboard.md](../frontend/dashboard.md) — `tests/lib/dashboard/dashboard-helpers.test.ts` (7 tests) covers Today task/habit selection, 7-day consistency, Life Area goal roll-up, active projects, and empty-workspace detection; boundary test covers `DashboardWorkspace`, `TodayPanel`, and `ProgressOverview`.
  - [frontend/tasks-and-projects.md](../frontend/tasks-and-projects.md) — validation and project-helper suites import `src/lib/validation/{tasks,projects}.ts` and `src/lib/projects/project-helpers.ts`; boundary test checks all 9 `"use client"` components (`TasksWorkspace`, `TaskRow`, `TaskModal`, `DeleteTaskDialog`, `ProjectsWorkspace`, `ProjectCard`, `ProjectModal`, `DeleteProjectDialog`, `ProjectDetailWorkspace`).
  - [frontend/document-sync-ui.md](../frontend/document-sync-ui.md) — `tests/lib/documents/{build-apply-payload,client-helpers}.test.ts` test payload mapping, safety defaults, error copy, file checks, and download header parsing; boundary test verifies `DocumentSyncPanel.tsx` and `SyncReviewModal.tsx` cannot reach server-only modules.
  - [backend/env-config.md](../backend/env-config.md) — env suites import `env.ts` / `server-env.ts`.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — route-policy and proxy suites import `routes.ts` and `proxy.ts` (including `config.matcher`).
  - [database/supabase-clients.md](../database/supabase-clients.md) — the proxy suites run `session.ts`; the boundary test names `client.ts`, `server.ts` and `session.ts` by path.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — `tests/domain/*` and `tests/unit/domain.test.ts` import the three domain modules; the purity test scans `src/lib/domain/`.
  - [domain/document-parsers-patcher.md](../domain/document-parsers-patcher.md) — `tests/domain/{markdown-parser,markdown-patcher,text-pdf-parser}.test.ts` and `tests/unit/parsers-patcher.test.ts` import the parsers, patcher and `src/types/sync.ts`; the purity test also scans `src/types/sync.ts`.
  - [domain/reconciler.md](../domain/reconciler.md) — `tests/domain/reconciler.test.ts`, `tests/unit/reconciler.test.ts`, and `tests/unit/parsers-patcher.test.ts` (`matchItems`) import `reconciler.ts`, the parser and the sync types; the purity test expects `reconciler.ts`.
  - [integrations/ai-document-analysis.md](../integrations/ai-document-analysis.md) — `tests/lib/ai/*` and `tests/unit/analyze-document.test.ts` import `src/lib/ai/{schemas,provider,analyze-document,synthesize-documents}.ts`; the boundary test covers the `lib/ai/` folder.\n  - [backend/document-sync-api.md](../backend/document-sync-api.md) — `tests/unit/{document-routes,synthesis-routes}.test.ts` and `tests/lib/documents/schemas-http.test.ts` import `src/lib/documents/*`; the boundary test lists the four handlers and `data.ts` as server-only.
- **Key external packages / services:**
  - `remark`, `remark-gfm`, `unist-util-visit` — used by the CRLF spike test.
  - `unpdf` — exercised for real (no mock) by `text-pdf-parser.test.ts` and `analyze-document.test.ts` on generated PDFs.
  - `ai/test` — `MockLanguageModelV4` stands in for Gemini/OpenAI; the real `generateText` runs against it offline.
  - `next/experimental/testing/server` — `unstable_doesMiddlewareMatch` for the proxy matcher (experimental API).
  - `vitest` — Unit test runner (`vi.mock`, `vi.stubEnv`, `vi.stubGlobal`).
  - `eslint`, `eslint-config-next` — Static linting for Next.js and TypeScript.
  - `typescript` — Strict typechecker.

## Dependent Modules (What Uses This Module)

- None yet (used directly by developers, agents, and GitHub Actions CI).

## Important Implementation Details & Invariants

- `vitest.config.mts` uses the `.mts` extension so Vite loads ESM syntax natively without CommonJS deprecation warnings.
- `typecheck` passes `--incremental false` so `tsc --noEmit` does not emit `tsconfig.tsbuildinfo` artifacts into the repo root.
- `npm run verify` is offline-capable and requires no Docker or live Supabase/AI credentials. Tests stub env vars with `vi.stubEnv`, and the real-client proxy test stubs `fetch` to fail, so any network call would surface as a failure.
- The boundary test stands in for the `server-only` package (not installed). When adding a server-only module (for example `src/lib/ai/*`, covered by folder, or the `src/lib/documents/*-handler.ts` + `data.ts` files listed one by one), add it to `SERVER_ONLY` in that test. When adding a browser-only module without `"use client"`, add it to `BROWSER_MODULES`.
- When a domain module needs a new package, add it to `ALLOWED_PACKAGES` in `tests/architecture/domain-purity.test.ts` only if it is DB-, UI- and framework-free.
- `vi.mock` is hoisted per file, so the fake-client and real-client proxy tests live in separate files.
