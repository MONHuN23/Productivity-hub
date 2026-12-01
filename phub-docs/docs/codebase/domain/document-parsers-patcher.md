# Document Parsers & Safe Markdown Patcher

- **Category:** `domain`
- **Last Updated:** 2026-12-01 — Added the `M4.1` apply/export routes as dependents (hash, decode, PDF re-extract, patcher, progress summary).
- **Verified Against:** `Task M3.2`

## Purpose

Stage 1 of the document pipeline and the export side of sync, as defined by the approved contract [document-sync-design.md](../../design/document-sync-design.md) (§2, §3.1–§3.2, §4, §8.3). It turns decoded `.md` / `.txt` text into deterministic `ParsedItem`s, extracts read-only text from `.pdf`, and builds the exported `.md` (checkbox state edits + one managed block) or the `.progress.md` summary. Pure: no DB, React or Next.js imports; `node:crypto` only for SHA-256. Called by the M3.3 reconciler; the M3.4 orchestrator and M4.1 routes will use it too.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/types/sync.ts` | Shared plain types: `SyncStatus`, `TaskStatus`, `ParsedItem`, `SyncWarning`, `ParseResult`, `DocumentParseErrorCode`, `SyncTask`, `ItemMatch` (the M3.3 reconciliation types in the same file are documented in [reconciler.md](reconciler.md)) |
| `src/lib/domain/markdown-parser.ts` | §3.1–§3.2 title/fingerprint helpers, §4.1 remark checkbox extraction, managed-block marker lookup, `DocumentParseError` |
| `src/lib/domain/markdown-patcher.ts` | §4.2 `exportMarkdown` + `applyEdits` integrity guards, managed block renderer, §8.3 `buildProgressSummary` |
| `src/lib/domain/text-pdf-parser.ts` | §2 strict UTF-8 decoding, §4.3 `.txt` scanner and `unpdf` PDF extractor with size/page/low-text limits |

## Entry Points

- `normalizeTitle(s)`, `toDisplayTitle(s, max = 300)`, `fingerprint(displayTitle)`, `deterministicRefId(fp, occurrence)`, `sha256Hex`, `contentHash(bytes)`, `truncateCodePoints` (`markdown-parser.ts`).
- `parseMarkdown(raw)` → `ParseResult` (`origin: 'checkbox'`); throws `DocumentParseError('too_many_items')` above `MAX_ITEMS_PER_DOC` (2000).
- `findSyncMarkers(raw)` → `{ starts, ends }` raw offsets of root-level markers; `wellFormedBlock(markers)` → `[start, end)` or `null` (`markdown-parser.ts`).
- Constants: `SYNC_START`, `SYNC_END`, `MAX_ITEMS_PER_DOC` (`markdown-parser.ts`); `MAX_FILE_BYTES`, `MAX_PDF_PAGES`, `LOW_TEXT_CHARS_PER_PAGE`, `MIN_AI_TEXT_CHARS`, `LOW_TEXT_MESSAGE` (`text-pdf-parser.ts`).
- `exportMarkdown({ raw, documentId, items, tasks, matches })` (`matches` from `matchItems` in [reconciler.md](reconciler.md)) → updated Markdown string; throws `ManagedBlockMalformedError` (route: `409 managed_block_malformed`) or `PatchIntegrityError` (route: `500`, no body) (`markdown-patcher.ts`).
- `applyEdits(raw, edits)`, `renderManagedBlock(tasks, eol)`, `detectEol(raw)`, `escapeMarkdownInline(s)` (`markdown-patcher.ts`).
- `buildProgressSummary({ filename, documentId, tasks, timeZone, generatedAt, lastSyncedAt })` → `.progress.md` text, LF endings (`markdown-patcher.ts`).
- `decodeUtf8(bytes)` (throws `invalid_encoding`), `parseText(raw)` → `ParseResult` (`origin: 'text_marker'`), `extractPdf(bytes)` → `Promise<{ rawText, pageCount, nonWhitespaceChars, warnings, skipAi }>` (`text-pdf-parser.ts`).

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [domain/dates-streaks-progress.md](dates-streaks-progress.md) — `buildProgressSummary` uses `getTodayLocal(timeZone, instant)` for the "Generated on" / "Last synced" dates.
- **Key external packages / services:**
  - `remark`, `remark-gfm`, `unist-util-visit` (+ `mdast` types) — Markdown AST with GFM task-list `checked` flags and offsets.
  - `unpdf` — `getDocumentProxy` / `extractText` (serverless PDF.js build); read-only text extraction.
  - `node:crypto` — `createHash('sha256')` for fingerprints and `content_hash`.

## Dependent Modules (What Uses This Module)

- [backend/document-sync-api.md](../backend/document-sync-api.md) — `/apply` calls `contentHash`, `decodeUtf8`, `extractPdf` (re-derives `raw_text`; PDF bytes never stored) and `toDisplayTitle` (user-edited titles); `/export` calls `parseMarkdown`, `exportMarkdown` and `buildProgressSummary`; both map `DocumentParseError` / `ManagedBlockMalformedError` to HTTP codes.
- [domain/reconciler.md](reconciler.md) — `reconciler.ts` imports `normalizeTitle`, `fingerprint`, `toDisplayTitle`, `truncateCodePoints` and the code-point caps; its `matchItems` accepts `ParsedItem` / `SyncTask` directly.
- [integrations/ai-document-analysis.md](../integrations/ai-document-analysis.md) — `analyze-document.ts` calls `contentHash`, `parseMarkdown`, `decodeUtf8`, `parseText` and `extractPdf`, and rethrows `DocumentParseError`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/domain/{markdown-parser,markdown-patcher,text-pdf-parser}.test.ts`, `tests/unit/parsers-patcher.test.ts` (M3.5), and the domain purity guard (which also scans `src/types/sync.ts`).

## Important Implementation Details & Invariants

- **Offsets index the stored `raw_text`.** A leading BOM is stripped before `remark.parse` and its length added back; lines are unaffected. `stateOffset` comes from the §4.1 regex on `raw.slice(start, start + 64)` (handles `*`, `+`, `1.`, `1)`, wide gaps, nesting, blockquotes); no match → `stateOffset: null` + one aggregated `unpatchable_checkbox` warning.
- **Titles:** `textOf` uses the first paragraph only, keeps text/inline code/emphasis/link text, skips html/images/code/lists (so `<!-- ph:… -->` never leaks). Items whose normalised title is empty are skipped with one `skipped_empty_items` warning. Sections and evidence are cut by code points (no split surrogate pairs).
- **Managed block** is recognised only when exactly one root-level start marker precedes exactly one end marker; only then are items flagged `inManagedBlock` and `refHint` read. Markers in code fences or lists are ignored.
- **Patcher edits** are single state chars (length-preserving) outside the block plus one block replace or EOF append, applied in descending `start` order. `applyEdits` throws on overlaps, out-of-range edits, any change to text outside the edits, or a changed `\r\n` / lone `\n` count. After writing, the block must parse back as one well-formed block (e.g. an unclosed code fence at EOF throws instead of breaking idempotency).
- **Block content:** tasks of `documentId`, not archived, not matched to an outside checkbox, ordered `(milestone_label NULLS LAST, created_at, id)`, written with the doc's EOL. Titles are cleaned and Markdown-escaped so they re-parse to the same title; the `ph:` hint uses the stored fingerprint only if it is 64-hex (else recomputed from the title), so tampered values cannot inject `-->`.
- Archived tasks never change a checkbox and never appear in the block. `X` and `x` both count as done (no edit).
- **PDF is strictly read-only:** bytes are copied before PDF.js sees them; > 10 MB → `file_too_large`; unreadable/encrypted → `pdf_unreadable`; > 50 pages → `pdf_too_many_pages` before any text extraction; extracted text > 10 MB → `file_too_large`; < 50 non-whitespace chars/page → `low_text`; < 20 in total → `skipAi`. PDFs produce no deterministic items.
- `.txt` checkbox lines are `origin: 'text_marker'` and never patched; headings `#…` set the section.
- Parser errors carry the §8 error code (`DocumentParseError.code`, all HTTP 400); messages never echo document text.
- **Open for M3.5:** remark behaviour with a leading BOM is handled by stripping (covered by one test here); the full §11 matrix is M3.5's job.
