/**
 * Shared document-sync types (design doc `docs/design/document-sync-design.md` §1, §2, §4).
 *
 * Plain TypeScript only (no imports), so pure domain modules may depend on it.
 * M3.2 defines the parser/patcher types; M3.3 adds proposal / reconciliation types.
 */

/** What a document can say about a task (§1). A document never yields `archived`. */
export type SyncStatus = "todo" | "in_progress" | "done";

/** What `tasks.status` can hold (§1). */
export type TaskStatus = SyncStatus | "archived";

export type DocumentFileType = "md" | "txt" | "pdf";

/** Stage 1 origins; AI items become `'ai'` after Stage 2 (M3.4). */
export type ParsedItemOrigin = "checkbox" | "text_marker";

/** One deterministic task candidate found in a document (§2). */
export interface ParsedItem {
  origin: ParsedItemOrigin;
  /** Display title (§3.1): cleaned, whitespace collapsed, ≤ 300 code points. */
  title: string;
  status: SyncStatus;
  /** Nearest preceding heading text, ≤ 80 code points (→ `milestone_label`). */
  section: string | null;
  /** 1-indexed physical line. */
  line: number | null;
  /** pdf / AI only. */
  page: number | null;
  /** The full physical source line, trimmed, ≤ 500 code points. */
  evidence: string;
  /** md only: index (into the stored `raw_text`) of the char inside `[ ]`; `null` = never patched. */
  stateOffset: number | null;
  /** §3.2: lowercase-hex SHA-256 of `normalizeTitle(title)` (64 chars). */
  fingerprint: string;
  /** 0-based index among items in this document with the same fingerprint. */
  occurrence: number;
  /** In-memory `deterministic_ref_id`: `"<fingerprint[0..16]>:<occurrence>"` (not persisted). */
  refId: string;
  /** 16-hex hint from a managed-block line (`<!-- ph:… -->`), else `null`. */
  refHint: string | null;
  inManagedBlock: boolean;
}

/** Matches `WarningSchema.code` in §8. */
export type SyncWarningCode =
  | "ai_truncated"
  | "low_text"
  | "missing_suppressed"
  | "skipped_empty_items"
  | "unpatchable_checkbox";

export interface SyncWarning {
  code: SyncWarningCode;
  /** Plain English, ≤ 300 chars, never echoes document text. */
  message: string;
}

/** Result of a deterministic `.md` / `.txt` parse. */
export interface ParseResult {
  items: ParsedItem[];
  warnings: SyncWarning[];
}

/** Error codes a parser can raise; a subset of `ErrorCodeSchema` in §8 (all map to HTTP 400). */
export type DocumentParseErrorCode =
  | "invalid_encoding"
  | "too_many_items"
  | "file_too_large"
  | "pdf_unreadable"
  | "pdf_too_many_pages";

/** The slice of a `tasks` row the patcher and progress summary need (camelCase; callers map DB rows). */
export interface SyncTask {
  id: string;
  title: string;
  status: TaskStatus;
  sourceDocumentId: string | null;
  sourceFingerprint: string | null;
  milestoneLabel: string | null;
  /** ISO timestamp (`tasks.created_at`). */
  createdAt: string;
}

/** One item ↔ task pairing produced by `matchItems` (§3.4, M3.3). */
export interface ItemMatch {
  /** `ParsedItem.refId` (unique within one parse). */
  refId: string;
  taskId: string;
}
