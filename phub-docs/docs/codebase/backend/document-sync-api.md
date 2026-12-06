# Document Sync API Routes (`/api/documents/*`)

- **Category:** `backend`
- **Last Updated:** 2026-12-06 — Added the M6.2 `mode=synthesis` branches of `analyze` / `apply` (`synthesis-handler.ts`, synthesis Zod contract, `loadProject` / `fetchDocumentTexts`, `readUploadedFiles`).
- **Verified Against:** `Task M6.2`

## Purpose

The three HTTP endpoints of document sync (design doc §8). `analyze` turns one upload into review proposals and writes nothing. `apply` is the **only** writer: it records the changes the user approved, under the user's JWT (RLS). `export` returns a patched `.md` or a Markdown Progress Summary and writes nothing. The `route.ts` files are thin. The logic lives in `src/lib/documents/*` handlers that take the Supabase client as a parameter, so they are unit-tested offline.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/api/documents/analyze/route.ts` | `POST`; `runtime = 'nodejs'`, `maxDuration = 60`; calls `handleAnalyze` |
| `src/app/api/documents/apply/route.ts` | `POST`; `runtime = 'nodejs'`; calls `handleApply` |
| `src/app/api/documents/[id]/export/route.ts` | `GET`; `runtime = 'nodejs'`; awaits `params`, calls `handleExport` |
| `src/lib/documents/schemas.ts` | §8 Zod contract (`ErrorCodeSchema`, `ProposalSchema`, `AnalyzeFormSchema`, `AnalyzeResponseSchema`, `ApprovedActionSchema`, `ApplyPayloadSchema`, `ApplyResponseSchema`, `ExportParamsSchema`), `countCodePoints`, limits. Pure and browser-safe (for M4.2). |
| `src/lib/documents/http.ts` | Error/JSON responses (`no-store`, `nosniff`), fixed messages, `readMultipart`, `readUploadedFile`, `zodDetails`, `logRouteError`, `attachmentDisposition`, `filenameStem`. No Next imports. |
| `src/lib/documents/data.ts` | RLS reads: `getAuthenticatedUserId`, `projectExists`, paginated `fetchProjectTasks`, `loadUserSettings`, `findDocumentByName`, `effectiveBaseHash`, `toIsoTimestamp`. Server-only. |
| `src/lib/documents/{analyze,apply,export}-handler.ts` | `handleAnalyze`, `handleApply`, `handleExport`. Server-only. |
| `src/lib/documents/synthesis-handler.ts` | M6.2 `handleSynthesisAnalyze` / `handleSynthesisApply`, dispatched from `handleAnalyze` (`mode=synthesis` form field) and `handleApply` (`payload.mode === "synthesis"`). Server-only. |

## Entry Points

- `POST /api/documents/analyze` — multipart `file`, `project_id`, `ai_disclosure_ack='true'`, optional `force`. Returns `AnalyzeResponse` (`ready` | `unchanged`). Errors: 400 (`invalid_request`, `disclosure_required`, `file_too_large`, `unsupported_file_type`, `invalid_encoding`, `too_many_items`, `pdf_*`), 401, 404 `project_not_found`, 503 `ai_unavailable` (PDF only), 500 `internal`.
- `POST /api/documents/apply` — multipart: the same `file` again plus `payload` (JSON string, `ApplyPayloadSchema`). Returns `ApplyResponse` (HTTP 200; `ok:false` + per-action `results` on partial failure). Errors: 400, 401, 404, 409 `stale_proposal`.
- `GET /api/documents/[id]/export` — `text/markdown` attachment (`<stem>.updated.md` with `X-Synced-At`, or `<stem>.progress.md`). Errors: 400 (bad id), 401, 404 `document_not_found`, 409 `managed_block_malformed`, 500 with no body on `PatchIntegrityError`.
- `POST /api/documents/analyze` with `mode=synthesis` — multipart `project_id`, `ai_disclosure_ack='true'`, repeated `document_ids` (stored docs of this project) and/or repeated `file`; 1–5 in total. Returns `SynthesisResponse` (`documents`, `proposals` = open CREATEs, `description: { current, proposed }`, `stats`). Errors: 400, 401, 404 `project_not_found` / `document_not_found` (also for another user's or another project's document), 503 `ai_unavailable`. Writes nothing.
- `POST /api/documents/apply` with `payload.mode = "synthesis"` (no file) — `SynthesisApplyPayloadSchema`: approved CREATEs (status `todo` / `in_progress` only, ≤ 100) + optional `description: { expected, next }`. Returns `SynthesisApplyResponse` (`applied: { created, description_updated }`, per-task `results`). `409 stale_proposal` when the description no longer equals `expected` (nothing written).
- Handler seams for tests: `getSupabase()` (route passes `createServerSupabaseClient`), `analyzeDocument?`, `now?`.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [integrations/ai-document-analysis.md](../integrations/ai-document-analysis.md) — `analyzeDocument`, `AiUnavailableError` (analyze only).
  - [domain/document-parsers-patcher.md](../domain/document-parsers-patcher.md) — `contentHash`, `decodeUtf8`, `extractPdf`, `toDisplayTitle`, `DocumentParseError` (apply); `parseMarkdown`, `exportMarkdown`, `buildProgressSummary`, `ManagedBlockMalformedError` (export).
  - [domain/reconciler.md](../domain/reconciler.md) — `matchItems` pairs stored checkboxes with tasks for export.
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — `getTodayLocal` / `isValidTimeZone` for `today` and the settings fallback.
  - [database/supabase-clients.md](../database/supabase-clients.md) — `createServerSupabaseClient()` per request (user JWT, RLS).
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — `Database` types; reads `projects`, `project_documents`, `tasks`, `user_settings`; writes `project_documents`, `tasks`.
  - [backend/auth-proxy.md](auth-proxy.md) — `/api/*` is classified `api`, so the proxy never redirects and each handler returns `401` itself.
- **Key external packages / services:** `zod` (contract), Next.js Route Handlers (Web `Request` / `Response`), Supabase PostgREST via `@supabase/supabase-js`.

## Dependent Modules (What Uses This Module)

- [frontend/document-sync-ui.md](../frontend/document-sync-ui.md) — `DocumentSyncPanel` and `SyncReviewModal` call `POST /api/documents/analyze`, `POST /api/documents/apply`, and `GET /api/documents/[id]/export`, and import browser-safe Zod schemas/types strictly from `src/lib/documents/schemas.ts`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/unit/document-routes.test.ts` (40 handler tests with `tests/helpers/fake-supabase.ts`), `tests/lib/documents/schemas-http.test.ts` (31 tests), `tests/lib/documents/{build-apply-payload,client-helpers}.test.ts` (26 tests), and the server-only boundary test (handlers + `data.ts`).

## Important Implementation Details & Invariants

- **Auth first, fail closed.** Each handler calls `auth.getUser()` before reading the body. An error or a throw means `401`. Only the user-JWT client is used (no `service_role`). The route also checks that the project is visible (`404` otherwise).
- **Upload rules.** `Content-Length` > `MAX_REQUEST_BYTES` (24 MiB) is rejected before buffering. The body must be `multipart/form-data`. The file name must be 1–255 code points, with no control characters, `/` or `\`, and no surrounding spaces. Allowed extensions are `.md` / `.txt` / `.pdf` (case-insensitive). Size is 1 byte to 10 MB, checked on `File.size` and again on the bytes.
- **Proxy body limit.** `src/proxy.ts` runs on `/api/*`, and Next buffers proxied bodies only up to `experimental.proxyClientMaxBodySize`. Past that limit it silently truncates them. `next.config.ts` sets this to 24 MiB, which must equal `MAX_REQUEST_BYTES`.
- **Code-point caps.** All §8 text caps (titles 300, evidence / excerpt 500, location 120, label 80, summary 500, filename 255) count Unicode code points, like the parsers and Postgres `char_length`. A `2×` UTF-16 `.max()` bounds the work. This resolves the M3.3 / M3.5 open note: emoji-heavy evidence passes.
- **Analyze never writes.** It passes the stored row and **all** project tasks to `analyzeDocument`. `fetchProjectTasks` pages in 1000-row steps, because a truncated pool would produce duplicate CREATEs. Only `aiFailure` / `AiUnavailableError.reason` enums are logged.
- **`effectiveBaseHash`.** A `project_documents` row with `last_synced_at IS NULL` is a first apply that never finished, so it counts as "no baseline" (`base_content_hash: null`). Apply reuses that row instead of inserting a duplicate.
- **Apply order (§8.2, §12 T8):**
  1. Validate the payload (Zod and `superRefine`: unique `proposal_id`s, each task at most once across `approved` + `baseline_updates`, no status change when `expected_status = 'archived'`). Titles that are empty after `toDisplayTitle` give `400`.
  2. Hash the file. A mismatch with the payload, or a different stored base / `file_type`, gives `409 stale_proposal`.
  3. Insert the new document row unsynced.
  4. Insert CREATEs in batches of 500 (one statement each).
  5. Run guarded updates (8 in parallel). Each one is pre-checked against the loaded task list and filtered by `id` + `project_id` + `status = expected_status` + `source_document_id` (`= D`, or `IS NULL` while unlinked; MISSING requires `= D`). 0 rows gives `task_changed`.
  6. Run baseline updates (metadata only).
  7. Write the snapshot only if every action succeeded, guarded by the old `content_hash`.
- **After `ok:false` the UI must re-run `/analyze`.** Resending the same payload can duplicate CREATEs that already succeeded, and finished actions now fail their status guard.
- **No delete path.** MISSING `archive` sets `status = 'archived'`. `keep_detached` nulls the five provenance columns. `keep_app` sets only `last_synced_status` + provenance.
- **Export** patches the stored snapshot (`raw_text`), not the user's newest file. `X-Synced-At` is omitted while the document was never synced. `Content-Disposition` has an ASCII-whitelisted `filename` plus RFC 5987 `filename*`.
- **Synthesis (M6.2) is separate from per-document sync.** It reads stored `raw_text` snapshots (`.in("id", ids)` + `project_id` filter under RLS) and transient uploads (never stored), and writes no `project_documents` row, so the single-document hash-skip, baselines and CRLF-safe export are untouched. Apply order: (1) description update guarded by `.eq("description", expected)` / `.is("description", null)` — 0 rows → `409`, nothing written; (2) one insert of the approved tasks with `source_document_id = null`, `last_synced_status = null` but `source_fingerprint` / `source_excerpt` / `source_location` kept, so a later single-document sync adopts the task (exact-fingerprint pass on unlinked tasks) instead of re-creating it. Titles go through `toDisplayTitle`; the description is CRLF-normalised and stripped of control characters. `projects.description` is never written by AI without this approved apply.
- **Error bodies** use fixed messages from `DEFAULT_MESSAGES` or hard-coded parser/AI messages. Zod `details` carry only paths and messages, never input values. Logs carry the error class name only.
