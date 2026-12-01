# 3-Way Reconciliation Engine

- **Category:** `domain`
- **Last Updated:** 2026-12-01 — Added the `M4.1` export route (`matchItems`) as a dependent.
- **Verified Against:** `Task M3.3`

## Purpose

Stage 3 of the document pipeline, as defined by the approved contract [document-sync-design.md](../../design/document-sync-design.md) (§3.3–§3.4, §6, §8 proposal shapes). It merges deterministic checkbox/marker items with AI prose tasks, pairs them with the project's existing tasks, and turns each pairing into a review proposal by comparing three statuses (live app status, `last_synced_status`, document status). It only proposes changes: nothing is written until the user approves rows and `/apply` (M4.1) runs. Pure: no DB, React or Next.js imports. No caller in `src/` yet (M3.4 orchestrator and the M4.1 export route will use it).

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/lib/domain/reconciler.ts` | §3.3 similarity, §6 AI/deterministic merge, §3.4 `matchItems`, §6 `reconcile` |
| `src/types/sync.ts` | M3.3 section: `AiItemInput`, `ReconcileItem`, `ReconcileTask`, `ReconcileMatch`, `MatchResult`, `AmbiguousItem`, `Proposal` union (6 kinds), `BaselineUpdate`, `MissingSuppression`, `ReconcileInput` / `ReconcileResult` (parser types are in [document-parsers-patcher.md](document-parsers-patcher.md)) |

## Entry Points

- `reconcile({ documentId, items, tasks, suppression? })` → `{ proposals, baselineUpdates, warnings, counts, matches }`. `documentId: null` means a first upload. `tasks` = all tasks of ONE project (caller filters by project; the reconciler picks the pool).
- `mergeItems(parsedItems, aiItems = [])` → `{ items, droppedAiDuplicates, droppedAiEmpty }` — Stage 1 + Stage 2 list for `reconcile`.
- `matchItems(items, tasks, documentId)` → `{ matches, ambiguous, newRefIds, missingTaskIds }`. Accepts parser `ParsedItem`s and patcher `SyncTask`s directly, so the export route can build the `matches` that `exportMarkdown` needs.
- `selectPool(tasks, documentId)` — the §3.4 pool, sorted `(createdAt, id)`.
- `similarity(a, b)`, `isFuzzyMatch(a, b)`, `tokenJaccard`, `normalizedLevenshtein`, `levenshtein(codePointsA, codePointsB)`, `toSyncStatus`, `round3`, `clampConfidence`.
- Constants: `FUZZY_THRESHOLD` (0.80), `AMBIGUITY_MARGIN` (0.05), `CREATE_PRECHECK` (0.75), `COMPLETE_PRECHECK` (0.85, also `UPDATE`), `MAX_AMBIGUITY_CANDIDATES` (5), `MAX_LOCATION_CODE_POINTS` (120), `DEFAULT_PRIORITY` (`medium`).

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [domain/document-parsers-patcher.md](document-parsers-patcher.md) — `normalizeTitle`, `fingerprint`, `toDisplayTitle`, `truncateCodePoints` and the code-point caps from `markdown-parser.ts`; `ParsedItem` / `SyncTask` / `ItemMatch` types from `src/types/sync.ts`.
- **Key external packages / services:** None (SHA-256 comes through `fingerprint`).

## Dependent Modules (What Uses This Module)

- [backend/document-sync-api.md](../backend/document-sync-api.md) — the export handler calls `matchItems` to pair the stored snapshot's checkboxes with project tasks before `exportMarkdown`.
- [integrations/ai-document-analysis.md](../integrations/ai-document-analysis.md) — `analyze-document.ts` maps post-validated AI tasks to `AiItemInput`, then calls `mergeItems` and `reconcile` with `MissingSuppression` (`aiDegraded`, `aiTruncated`, `lowText`).
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/domain/reconciler.test.ts` (64 tests), `tests/unit/reconciler.test.ts` (23 tests, M3.5), `tests/unit/parsers-patcher.test.ts` (`matchItems` integration), and the domain purity guard (`tests/architecture/domain-purity.test.ts` expects `reconciler.ts`).

## Important Implementation Details & Invariants

- **No delete outcome exists.** The `Proposal` union has six kinds (`CREATE`, `COMPLETE`, `UPDATE`, `CONFLICT`, `MISSING_FROM_DOC`, `AMBIGUOUS`). `CONFLICT`, `MISSING_FROM_DOC` and `AMBIGUOUS` are always `default_selected: false`.
- **Pool:** tasks with `sourceDocumentId` = this document or `null`, archived included (a matched archived task is a no-op, never re-created). Other documents' tasks are never matched. With `documentId: null` only unlinked tasks are pooled and nothing can be missing.
- **Matching order:** hint pass (`ph:` hint must identify exactly one pool task) → exact fingerprint pass (k-th item ↔ k-th task by `(createdAt, id)`) → ambiguity check → greedy fuzzy pass (score desc, then lower line, then doc order, then older task). Ambiguous items sit out of the greedy pass; their 2–5 candidate tasks are never reported missing.
- **Fuzzy prefilter** uses one upper bound, `0.6·J + 0.4·(1 − |la − lb| / max)`, which is lossless and covers both §3.3 prefilters. Threshold and margin comparisons use `1e-9` slack.
- **3-way table:** first hit wins — archived → no-op; `D = A` → in-sync no-op (+ `BaselineUpdate` if `last_synced_status`, link, fingerprint, excerpt or location would change); `D = B` → app-ahead no-op; `A = B` → `COMPLETE` (D = done) / `UPDATE`; else `CONFLICT`. `last_synced_status` values outside `todo|in_progress|done` count as `NULL`, and `NULL` equals nothing.
- **Confidence** = `min(item confidence, match score)`, rounded to 3 decimals. `default_selected` is decided on the rounded value, so the UI never shows `0.750` unchecked for a `CREATE`.
- **`MISSING_FROM_DOC` suppression:** when `aiDegraded`, `aiTruncated` or `lowText` is set, or the merged list is empty, missing tasks are not proposed. One `missing_suppressed` warning (count only, no document text) is emitted instead, and only if at least one task would have been missing.
- **Merge rules:** AI items keep the parser `refId`s of deterministic items untouched (export stays consistent). An AI item is dropped if it shares a fingerprint with, fuzzy-matches, or has evidence containing / contained in a deterministic item. Containment is **whole-token** on normalised text (so a checkbox titled `A` does not swallow prose that merely contains the letter `a`). AI-vs-AI duplicates keep the higher confidence, then AI output order. AI refIds are `ai:<fp16>:<occurrence>`.
- **Output casing:** inputs are camelCase; `Proposal` and `BaselineUpdate` are snake_case to match the §8 wire contract, so M4.1 can validate and return them as is. `proposal_id` is `<kind>:<refId>` or `missing:<taskId>` (unique, ≤ 64 chars).
- `MISSING_FROM_DOC` re-derives `source_fingerprint` from the title when the stored value is not 64-hex.
- `matchItems` throws a plain `Error` on duplicate `refId`s (caller bug). The message carries no document text.
- **Open for M4.1:** the parsers cap `evidence` at 500 **code points**, but a Zod `.max(500)` counts UTF-16 units. Emoji-heavy lines could fail §8 response validation. Decide on the response schema then.
