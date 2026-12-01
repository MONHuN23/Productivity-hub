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

// ---------------------------------------------------------------------------
// M3.3 reconciliation types (§3.3–§3.4, §6, §8)
//
// Inputs are camelCase (callers map DB rows / AI output). Outputs (`Proposal`,
// `BaselineUpdate`) are snake_case so they match the §8 wire contract 1:1 and
// M4.1 can validate and return them without remapping.
// ---------------------------------------------------------------------------

export type TaskPriority = "low" | "medium" | "high";

/** Where a reconcile item came from. `checkbox` / `text_marker` are Stage 1; `ai` is Stage 2. */
export type ReconcileItemOrigin = ParsedItemOrigin | "ai";

/**
 * One post-validated AI task (§7.2–§7.3), mapped to camelCase by the M3.4 orchestrator.
 * Low-confidence and unverified-quote drops happen before this point.
 */
export interface AiItemInput {
  title: string;
  status: SyncStatus;
  priority: TaskPriority | null;
  /** `YYYY-MM-DD` or `null`. */
  dueDate: string | null;
  section: string | null;
  /** Verbatim document quote, ≤ 500 chars. */
  evidenceQuote: string;
  /** `"line 12"` / `"page 3"` / `null`. */
  sourceLocation: string | null;
  /** `0..1`. */
  confidence: number;
}

/** One incoming document item after merging Stage 1 + Stage 2 (`mergeItems`). */
export interface ReconcileItem {
  origin: ReconcileItemOrigin;
  title: string;
  status: SyncStatus;
  section: string | null;
  line: number | null;
  page: number | null;
  evidence: string;
  /** `"line 12"` / `"page 3"` / `null` (→ `tasks.source_location`). */
  sourceLocation: string | null;
  fingerprint: string;
  occurrence: number;
  /** Unique within one merged list; `"ai:"` prefix for AI items (§3.2). */
  refId: string;
  refHint: string | null;
  /** `1` for deterministic items; the AI's own confidence for AI items. */
  confidence: number;
  priority: TaskPriority | null;
  dueDate: string | null;
}

/** The slice of a `tasks` row the reconciler needs (camelCase; callers map DB rows of ONE project). */
export interface ReconcileTask extends SyncTask {
  /**
   * `tasks.last_synced_status`. The column has no CHECK (§12 T2), so any value outside
   * `SyncStatus` is treated as `NULL` (never equal to anything).
   */
  lastSyncedStatus: string | null;
  sourceExcerpt: string | null;
  sourceLocation: string | null;
}

export type MatchType = "exact" | "fuzzy";

/** `ItemMatch` plus how the pair was found. Assignable to `ItemMatch` (the patcher reads only the ids). */
export interface ReconcileMatch extends ItemMatch {
  type: MatchType;
  /** `1` for hint/exact; the §3.3 score (3 decimals) for fuzzy. */
  score: number;
}

export interface AmbiguityCandidate {
  taskId: string;
  /** §3.3 score, 3 decimals. */
  score: number;
}

/** An item with ≥ 2 fuzzy candidates inside `AMBIGUITY_MARGIN` (§3.4 step 4). Never matched. */
export interface AmbiguousItem {
  refId: string;
  /** Best first; 2–5 entries. */
  candidates: AmbiguityCandidate[];
}

/** Result of `matchItems` (§3.4). */
export interface MatchResult {
  matches: ReconcileMatch[];
  ambiguous: AmbiguousItem[];
  /** `refId`s with no match and no ambiguity → `CREATE`. Doc order. */
  newRefIds: string[];
  /** Linked, non-archived, unmatched, non-candidate tasks → `MISSING_FROM_DOC`. `(createdAt, id)` order. */
  missingTaskIds: string[];
}

export type ProposalKind = "CREATE" | "COMPLETE" | "UPDATE" | "CONFLICT" | "MISSING_FROM_DOC" | "AMBIGUOUS";

/** §8 `ProposalBase`. */
interface ProposalBase {
  /** Unique within one response, ≤ 64 chars. */
  proposal_id: string;
  /** `0..1`, 3 decimals. */
  confidence: number;
  /** §6 table; the UI uses it verbatim. */
  default_selected: boolean;
  origin: "deterministic" | "ai";
  evidence_quote: string | null;
  source_location: string | null;
  source_fingerprint: string;
  match: { type: MatchType; score: number } | null;
}

/** §8 `ExistingTaskRef`. */
interface ExistingTaskRef {
  task_id: string;
  task_title: string;
  app_status: TaskStatus;
}

interface NewTaskFields {
  title: string;
  status: SyncStatus;
  priority: TaskPriority;
  due_date: string | null;
  milestone_label: string | null;
}

export interface CreateProposal extends ProposalBase, NewTaskFields {
  kind: "CREATE";
}

export interface CompleteProposal extends ProposalBase, ExistingTaskRef {
  kind: "COMPLETE";
  to_status: "done";
}

export interface UpdateProposal extends ProposalBase, ExistingTaskRef {
  kind: "UPDATE";
  to_status: SyncStatus;
}

export interface ConflictProposal extends ProposalBase, ExistingTaskRef {
  kind: "CONFLICT";
  base_status: SyncStatus | null;
  doc_status: SyncStatus;
}

export interface MissingProposal extends ProposalBase, ExistingTaskRef {
  kind: "MISSING_FROM_DOC";
}

export interface AmbiguousProposal extends ProposalBase, NewTaskFields {
  kind: "AMBIGUOUS";
  candidates: { task_id: string; task_title: string; score: number }[];
}

/** §8 `ProposalSchema` (discriminated on `kind`). There is deliberately no delete kind. */
export type Proposal =
  | CreateProposal
  | CompleteProposal
  | UpdateProposal
  | ConflictProposal
  | MissingProposal
  | AmbiguousProposal;

/** §8 `BaselineUpdateSchema`: metadata-only refresh for an in-sync task (§6 `T2`). */
export interface BaselineUpdate {
  task_id: string;
  last_synced_status: SyncStatus;
  source_fingerprint: string;
  source_excerpt: string | null;
  source_location: string | null;
}

/** Why `MISSING_FROM_DOC` must be suppressed this run (§6, §12 T4). The orchestrator sets these. */
export interface MissingSuppression {
  /** AI call failed and the result is deterministic-only (§7.4). */
  aiDegraded?: boolean;
  /** AI input was truncated (§7.1). */
  aiTruncated?: boolean;
  /** Low-text / scanned PDF (§4.3). */
  lowText?: boolean;
}

export interface ReconcileInput {
  /** Existing document id, or `null` for a first upload. */
  documentId: string | null;
  /** Merged items (`mergeItems`), document order. `refId`s must be unique. */
  items: readonly ReconcileItem[];
  /** All tasks of the target project; the reconciler picks the §3.4 pool itself. */
  tasks: readonly ReconcileTask[];
  suppression?: MissingSuppression;
}

export interface ReconcileCounts {
  noop_in_sync: number;
  noop_app_ahead: number;
  noop_archived: number;
}

export interface ReconcileResult {
  proposals: Proposal[];
  baselineUpdates: BaselineUpdate[];
  warnings: SyncWarning[];
  counts: ReconcileCounts;
  /** Pairings (also what the export patcher needs). */
  matches: ReconcileMatch[];
}
