# AI Provider & Document Analysis Orchestrator

- **Category:** `integrations`
- **Last Updated:** 2026-12-06 — Added `synthesize-documents.ts` (`M6.2`): one AI call over up to 5 project documents → new open tasks + an optional proposed project description.
- **Verified Against:** `Task M6.2`

## Purpose

Turns one uploaded `.md` / `.txt` / `.pdf` into review proposals, entirely in memory. It runs the unchanged-hash short-circuit, the deterministic parsers, ONE AI call for prose tasks, deterministic post-validation, and the pure reconciler. It owns the AI trust boundary (prompt framing, strict output schema, evidence check) and the §7.4 degradation rules. It never touches the database: the `/analyze` route (M4.1) supplies tasks and the stored document row, and `/apply` is the only writer.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/lib/ai/schemas.ts` | Strict contract `AiTaskSchema` / `DocumentAnalysisSchema` (design doc §7.2), the limit-free `AiTaskWireSchema` / `DocumentAnalysisWireSchema` sent to the model, `toStrictAnalysis()` (per-task strict check), `MAX_AI_TASKS`, `MAX_AI_SUMMARY_CHARS` |
| `src/lib/ai/provider.ts` | Model factory: `createLanguageModel`, pure `createModelFromEnv`, `resolveAiProvider`, `AiProviderUnavailableError`, model IDs, `AI_PROVIDER_OPTIONS` |
| `src/lib/ai/analyze-document.ts` | `analyzeDocument` orchestrator, `SYSTEM_PROMPT`, prompt / truncation / post-validation helpers, `classifyAiError`, `AiUnavailableError`, constants |
| `src/lib/ai/synthesize-documents.ts` | M6.2 `synthesizeDocuments` (multi-document synthesis), `SYNTHESIS_SYSTEM_PROMPT`, limit-free `SynthesisWireSchema`, `buildSynthesisPrompt`, `toProposedDescription`, `MAX_DESCRIPTION_CHARS` |

## Entry Points

- `analyzeDocument(input, deps?)` (`analyze-document.ts`) — `input`: `fileType`, `bytes`, `existing` (`{ id, contentHash, lastSyncedAt }` or `null`), `force?`, `tasks` (all `ReconcileTask`s of one project), `today` (`YYYY-MM-DD`), `timezone` (IANA), `aiProvider?` (`user_settings.ai_provider`). Returns `{ status: 'unchanged', contentHash, stats }` or `{ status: 'ready', contentHash, pageCount, summary, aiWarning, aiFailure, warnings, proposals, baselineUpdates, stats }`. `stats` and `proposals` use the §8 snake_case shape. Throws `DocumentParseError` (→ 400) or `AiUnavailableError` (`code: 'ai_unavailable'`, → 503, PDF only).
- `synthesizeDocuments(input, deps?)` (`synthesize-documents.ts`) — `input`: `sources` (`{ filename, text }[]`), `tasks` (all project tasks), `currentDescription`, `today`, `timezone`, `aiProvider?`. Returns `{ warnings, proposals (CREATE only, open status), proposedDescription, stats }`. Throws `AiUnavailableError` on any AI failure (no deterministic fallback; the route maps it to 503). Same `deps` seams as below.
- `deps` seams: `resolveModel()` (default `createLanguageModel(input.aiProvider).model`) and `generateText` (default the SDK's). Tests pass `MockLanguageModelV4` from `ai/test`.
- `createLanguageModel(userSetting?)` (`provider.ts`) — `{ provider, modelId, model }`; throws `AiProviderUnavailableError` (`missing_key` | `env_invalid`) instead of the env error.
- Helpers (exported for tests and M3.5): `neutralizeDocumentTags`, `buildPrompt`, `truncateAtLineBoundary`, `postValidateAiTasks`, `classifyAiError`.
- Constants: `MAX_AI_INPUT_CHARS` (120 000), `AI_MIN_CONFIDENCE` (0.50), `AI_TIMEOUT_MS` (45 000), `AI_MAX_RETRIES` (1), `AI_WARNING_MESSAGE`, `AI_TRUNCATED_MESSAGE`, `GEMINI_MODEL_ID` (`gemini-3.5-flash-lite`), `OPENAI_MODEL_ID` (`gpt-5.4-mini`, not verified live).

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [backend/env-config.md](../backend/env-config.md) — `getServerEnv()` is the only source of `GEMINI_API_KEY` / `OPENAI_API_KEY` / `AI_DEFAULT_PROVIDER`.
  - [domain/document-parsers-patcher.md](../domain/document-parsers-patcher.md) — `contentHash`, `parseMarkdown`, `decodeUtf8`, `parseText`, `extractPdf`, `DocumentParseError`, `MAX_FILE_BYTES`, `MIN_AI_TEXT_CHARS`; `src/types/sync.ts` types.
  - [domain/reconciler.md](../domain/reconciler.md) — `mergeItems` (§6 dedup) and `reconcile` (Stage 3) with `MissingSuppression`.
- **Key external packages / services:**
  - `ai` — `generateText` + `Output.object({ schema })`, error classes (`APICallError`, `RetryError`, `NoObjectGeneratedError`, …).
  - `@ai-sdk/google` / `@ai-sdk/openai` — `createGoogleGenerativeAI` / `createOpenAI` with an explicit `apiKey`.
  - `zod` — output schema and input-scalar validation.
  - Gemini API (free tier, default) / OpenAI API (opt-in). Never called by `npm run verify`.

## Dependent Modules (What Uses This Module)

- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/ai/synthesize-documents.test.ts` (8 tests, M6.2), `tests/lib/ai/{schemas-provider,analyze-document}.test.ts` and `tests/unit/analyze-document.test.ts` (23 tests, M3.5; offline, mocked Gemini & OpenAI models); the server-only boundary test covers `src/lib/ai/`.

- [backend/document-sync-api.md](../backend/document-sync-api.md) — `mode=synthesis` (`synthesis-handler.ts`) calls `synthesizeDocuments` with stored snapshots + transient uploads, all project tasks and `projects.description`. `POST /api/documents/analyze` (`analyze-handler.ts`) calls `analyzeDocument` with the stored row, all project tasks (RLS, paginated), `today`, `timezone` and `user_settings.ai_provider`; it maps `DocumentParseError` → 400 and `AiUnavailableError` → 503 and logs only the reason enum.

## Important Implementation Details & Invariants

- **Server-only, no DB, no tools.** `provider.ts` imports `server-env.ts` (throws in a browser), and the boundary test lists the whole `lib/ai/` folder. No Supabase client, no `tools`, no function calling: the model can only return JSON, and nothing is written.
- **Prompt boundary (§7.1).** Document text goes in `<untrusted_document>` after `neutralizeDocumentTags` (opening and closing tags, any case). The filename is never in the prompt. `SYSTEM_PROMPT` goes through `instructions` (the non-deprecated name for `system` in `ai@7`). `timezone` is Zod-checked to IANA characters and `today` to an ISO date before they enter the prompt. A leading BOM is stripped from the AI copy only.
- **Call shape.** One `generateText` call: `temperature: 0`, `maxRetries: 1`, `AbortSignal.timeout(45 s)`, `Output.object({ schema: DocumentAnalysisWireSchema })`. Then come `DocumentAnalysisWireSchema.parse(result.output)` (wrong shape → `invalid_output`) and `toStrictAnalysis()`.
- **Wire schema vs strict contract (B-04).** Gemini rejects response schemas with length caps, item caps, string formats or number bounds (HTTP 400 *"too many states for serving"*), so the wire schema carries only types, enums and nullability. A regression test asserts that none of these keywords reach the model. `toStrictAnalysis()` enforces the §7.2 limits per task:
  - a task that breaks one is dropped alone (not counted in `stats`; the response contract is unchanged);
  - an invalid `due_date` becomes `null`;
  - tasks beyond 100 are cut;
  - the summary is cut to 500 chars without splitting a surrogate pair.

  OpenAI still gets `strictJsonSchema: false` via `AI_PROVIDER_OPTIONS`.
- **Post-validation (§7.3).** Confidence < 0.50 → dropped (`dropped_low_confidence`). Then the whitespace-normalised, lower-cased `evidence_quote` must be a substring of the text the model received (the truncated, un-neutralised copy), else dropped (`dropped_unverified_quote`). Each dropped task is counted once. Title / section sanitising and §6 dedup are done by `mergeItems`.
- **Degradation (§7.4).** Any AI-stage error (missing key, invalid env, 401/403, 429, 5xx, network, timeout, invalid or non-JSON output, Zod failure, unknown) is caught. `.md` / `.txt` return the deterministic proposals with `aiWarning = AI_WARNING_MESSAGE`, and `MISSING_FROM_DOC` is suppressed (`aiDegraded`). `.pdf` throws `AiUnavailableError`. `aiFailure` is a log-safe reason code: error messages, response bodies and document text are never copied into the result.
- **`ai_calls`.** 1 when a model call was attempted (even if it failed), 0 for unchanged, missing key, or too little text (< `MIN_AI_TEXT_CHARS` non-whitespace characters; then the AI is skipped without a warning, for every file type).
- **Synthesis (M6.2).** One call over all sources; the 120 000-char budget is split evenly and each source is cut at a line boundary (`ai_truncated`). Each document is wrapped in `<untrusted_document name="…">` (file name attribute-escaped); existing open task titles (≤ 200) and the current description go in `<existing_tasks>` / `<current_description>`, all three tags neutralised in every data block. After `toStrictAnalysis` + `postValidateAiTasks` (quote checked against all source texts) + `mergeItems` (cross-document dedup), tasks with status `done` are dropped (`dropped_done`) and tasks matching **any** project task — archived and other-document tasks included — by fingerprint or §3.3 fuzzy title are dropped (`dropped_existing`). `reconcile` is deliberately not used: it only sees unlinked tasks when `documentId` is null. The description is control-char-stripped, capped at 2000 chars and `null` when empty or unchanged. < `MIN_AI_TEXT_CHARS` in total → no call, `low_text` warning.
- **Truncation.** Text longer than 120 000 UTF-16 units is cut at the last line break (never inside a surrogate pair). This adds `ai_truncated` and suppresses `MISSING_FROM_DOC`. A `low_text` PDF also suppresses it.
- **Stage 0.** `unchanged` only when the stored row exists, the hash matches, `lastSyncedAt` is not null and `force` is not true. It returns before parsing and before building a model.
- Warnings are capped at 20 (§8). `summary` is `null` when the model returns an empty one.
