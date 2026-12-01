# Document Sync Panel & Diff Review UI (`/projects/[id]`)

- **Category:** `frontend`
- **Last Updated:** 2026-12-01 — Created `DocumentSyncPanel`, `SyncReviewModal`, pure payload mapper (`build-apply-payload.ts`), and client helpers (`client-helpers.ts`) replacing `ProjectDocumentsPlaceholder` on `/projects/[id]` in `M4.2`.
- **Verified Against:** `Task M4.2`

## Purpose

Owns the Desktop hybrid document-sync experience mounted in the right column of `/projects/[id]`. Lets users upload `.md`, `.txt`, and `.pdf` project files after acknowledging the Gemini Free Tier AI privacy notice, inspect synced documents under RLS, review every 3-way reconciliation proposal with verbatim evidence before applying, resolve conflicts and missing tasks safely, and download patched Markdown or Markdown Progress Summary exports.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/components/projects/DocumentSyncPanel.tsx` | Client panel mounted by `ProjectDetailWorkspace`: AI privacy disclosure banner (`localStorage` + `useSyncExternalStore`), `.md`/`.txt`/`.pdf` dropzone (≤ 10 MB + free-host hint), synced `project_documents` list under RLS, Re-sync trigger, and blob Export download with `X-Synced-At` hint |
| `src/components/projects/SyncReviewModal.tsx` | Client review modal reusing `ModalDialog`: unchanged (`0 AI calls` + *Re-analyze anyway*) and ready modes, 6 §8.1 sections (`New`, `Completed`, `Updated`, `Conflicts`, `Missing from Doc`, `Ambiguities`), verbatim plain-text quotes, inline `CREATE`/`AMBIGUOUS` title/priority edits, *Keep App*/*Use Doc* & *Keep Detached*/*Archive* toggles, `ai_warning` / pipeline warnings, and *Apply Selected* with `409` / `ok:false` re-analyze lockout |
| `src/lib/documents/build-apply-payload.ts` | Pure, browser-safe helpers: `createInitialReviewSelections`, `groupProposalsBySection`, `countSelectedProposals`, `buildApplyPayload` (Zod-validated against `ApplyPayloadSchema`), `formatApplySummary`, `isSafetyUncheckedKind` |
| `src/lib/documents/client-helpers.ts` | Pure, browser-safe helpers: `validateSelectedDocumentFile`, exhaustive `DOCUMENT_ERROR_MESSAGES` / `mapDocumentErrorCode`, `APPLY_RESULT_ERROR_MESSAGES` / `mapApplyResultError`, `parseDocumentApiError`, `mapDocumentNetworkError`, `parseContentDispositionFilename`, `normalizeProjectDocumentRecord`, `formatFileSize`, `formatSyncedAtDisplay`, `formatSyncTaskStatusLabel` |

## Entry Points

- `DocumentSyncPanel` (`src/components/projects/DocumentSyncPanel.tsx`) — Rendered inside `ProjectDetailWorkspace` with `projectId`, `timezone`, `isOffline`, and `onProjectTasksChanged`.
- `SyncReviewModal` (`src/components/projects/SyncReviewModal.tsx`) — Opened by `DocumentSyncPanel` once `/api/documents/analyze` returns a schema-validated `AnalyzeResponse`.
- `buildApplyPayload` / `createInitialReviewSelections` (`src/lib/documents/build-apply-payload.ts`) — Pure mapping from `AnalyzeResponse` + review selections into a validated `ApplyPayload`.
- `validateSelectedDocumentFile` / `parseDocumentApiError` / `parseContentDispositionFilename` (`src/lib/documents/client-helpers.ts`) — Preflight upload checks, safe error copy mapping, and RFC 5987 download filename extraction.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [backend/document-sync-api.md](../backend/document-sync-api.md) — Calls `POST /api/documents/analyze`, `POST /api/documents/apply`, and `GET /api/documents/[id]/export`; imports browser-safe Zod schemas & types strictly from `src/lib/documents/schemas.ts` (never handlers or `data.ts`).
  - [frontend/app-shell.md](app-shell.md) — Uses `cn()` and shared theme tokens.
  - [frontend/goals-and-life-areas.md](goals-and-life-areas.md) — Reuses `ModalDialog` (`src/components/ui/ModalDialog.tsx`) and `formatLocalDateDisplay()` (`src/lib/goals/progress-summary.ts`).
  - [domain/dates-streaks-progress.md](../domain/dates-streaks-progress.md) — Uses `isLocalDate()` before formatting proposal `due_date` badges.
  - [database/supabase-clients.md](../database/supabase-clients.md) — `DocumentSyncPanel` calls `createBrowserSupabaseClient()` to read `project_documents` under RLS.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads `public.project_documents` (`id, project_id, filename, file_type, last_synced_at, last_summary, updated_at`) under RLS; never writes directly (all writes go through `/api/documents/apply`).
- **Key external packages / services:**
  - `lucide-react` — Upload, status, warning, and action icons.
  - `zod` (via `src/lib/documents/schemas.ts`) — Validates request payloads and API responses client-side.

## Dependent Modules (What Uses This Module)

- [frontend/tasks-and-projects.md](tasks-and-projects.md) — `ProjectDetailWorkspace` mounts `DocumentSyncPanel` in the right column of `/projects/[id]` and refreshes project tasks after sync apply.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/documents/build-apply-payload.test.ts` (11 tests) and `tests/lib/documents/client-helpers.test.ts` (15 tests) cover payload mapping, safety defaults, error maps, upload validation, and `Content-Disposition` parsing; `tests/architecture/server-only-boundary.test.ts` verifies both `"use client"` components cannot reach server-only modules.

## Important Implementation Details & Invariants

- **Approval safety defaults (§6, §8.1, §9):** `createInitialReviewSelections()` uses `default_selected` for `CREATE`/`COMPLETE`/`UPDATE` and forces `selected = false` for `CONFLICT`, `MISSING_FROM_DOC`, and `AMBIGUOUS` (with safest initial choices `keep_app` and `keep_detached`, and no bulk "Select all" on safety-critical sections).
- **AI privacy disclosure gate (§9, `context.md §3`):** `DocumentSyncPanel` displays the Gemini Free Tier privacy notice before first upload and sends `ai_disclosure_ack='true'` only after explicit user confirmation.
- **No duplicate apply after partial failure or `409` (§8.2, `audit-history.md §4`):** If `/api/documents/apply` returns `ok: false` or `409 stale_proposal`, `SyncReviewModal` locks out *Apply Selected*, displays per-row results (`task_changed` / `task_not_found` / `db_error`), refreshes project tasks for any succeeded rows, and requires re-running `/api/documents/analyze` before applying again.
- **Verbatim plain text only:** `evidence_quote`, `source_location`, `summary`, `ai_warning`, and filenames render strictly as React text nodes (zero `dangerouslySetInnerHTML`).
- **Host size & snapshot export hints (§12 T1, T7):** Dropzone validates ≤ 10 MB client-side and notes that large files may fail on the free host (~4.5 MB limit on Vercel Hobby); export downloads blobs using RFC 5987 `Content-Disposition` filenames and displays `X-Synced-At` with a *"re-sync first if you edited the file locally"* reminder.
- **4 UI states & keyboard accessibility:** Panel and modal handle loading (buttons disabled while in flight), empty, error (every `ErrorCode` mapped to plain English), and offline states; all inputs and icon-only buttons carry accessible labels and `ModalDialog` handles focus trapping and `Esc`.
