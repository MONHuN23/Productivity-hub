/**
 * Safe `.md` export (checkbox state edits + idempotent managed block) and the
 * Markdown Progress Summary for `.txt` / `.pdf` documents
 * (design doc `docs/design/document-sync-design.md` §4.2, §8.3).
 *
 * Pure: input strings in, a new string out. Nothing outside an edit region is
 * ever touched; any doubt throws instead of producing a best-effort patch.
 */
import { getTodayLocal } from "@/lib/domain/dates";
import {
  SYNC_END,
  SYNC_START,
  findSyncMarkers,
  fingerprint,
  toDisplayTitle,
  wellFormedBlock,
} from "@/lib/domain/markdown-parser";
import type { ItemMatch, ParsedItem, SyncTask, TaskStatus } from "@/types/sync";

export const MANAGED_BLOCK_HEADING = "## ProductivityHub Synced Tasks";
export const MANAGED_BLOCK_NOTE =
  "<!-- Managed by ProductivityHub. Edits inside this block are overwritten on export. -->";
export const MANAGED_BLOCK_EMPTY = "_No additional tasks._";

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** A patch would corrupt the document (route: HTTP 500, no body). */
export class PatchIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PatchIntegrityError";
  }
}

/** Sync markers are present but not exactly one start before one end (route: `409 managed_block_malformed`). */
export class ManagedBlockMalformedError extends Error {
  readonly code = "managed_block_malformed";

  constructor(message: string) {
    super(message);
    this.name = "ManagedBlockMalformedError";
  }
}

export interface TextEdit {
  /** Inclusive start offset into the original text. */
  start: number;
  /** Exclusive end offset; `end === start` is an insertion. */
  end: number;
  text: string;
}

export interface ExportMarkdownInput {
  /** The stored `project_documents.raw_text` (last synced snapshot). */
  raw: string;
  /** The document id `D`; the managed block lists tasks with `sourceDocumentId === documentId`. */
  documentId: string;
  /** `parseMarkdown(raw).items`. */
  items: readonly ParsedItem[];
  /** The project's tasks (any document; unrelated tasks are ignored). */
  tasks: readonly SyncTask[];
  /** `matchItems` pairings of `items` to `tasks` (§3.4). */
  matches: readonly ItemMatch[];
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** `\r\n` if the first line break in `raw` is CRLF, else `\n` (§4.2 B). */
export function detectEol(raw: string): "\r\n" | "\n" {
  const newline = raw.indexOf("\n");
  return newline > 0 && raw[newline - 1] === "\r" ? "\r\n" : "\n";
}

/** Backslash-escapes Markdown-significant ASCII punctuation so a title re-parses to the same text. */
export function escapeMarkdownInline(value: string): string {
  return value.replace(/[\\`*_[\]<>~&]/g, "\\$&");
}

function safeTitle(title: string): string {
  return escapeMarkdownInline(toDisplayTitle(title) || "Untitled task");
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** `(milestone_label NULLS LAST, created_at, id)`. */
function compareTasks(a: SyncTask, b: SyncTask): number {
  if (a.milestoneLabel !== b.milestoneLabel) {
    if (a.milestoneLabel === null) return 1;
    if (b.milestoneLabel === null) return -1;
    return compareText(a.milestoneLabel, b.milestoneLabel);
  }
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) return timeA - timeB;
  return compareText(a.createdAt, b.createdAt) || compareText(a.id, b.id);
}

function countEols(text: string): { crlf: number; lf: number } {
  return { crlf: text.match(/\r\n/g)?.length ?? 0, lf: text.match(/(?<!\r)\n/g)?.length ?? 0 };
}

/**
 * Applies non-overlapping edits in descending `start` order against the original
 * text, then verifies every byte outside the edits is unchanged (§4.2 C).
 */
export function applyEdits(raw: string, edits: readonly TextEdit[]): string {
  const ascending = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  for (const [index, edit] of ascending.entries()) {
    if (!Number.isInteger(edit.start) || !Number.isInteger(edit.end) || edit.start < 0 || edit.end < edit.start || edit.end > raw.length) {
      throw new PatchIntegrityError("Edit range is outside the document.");
    }
    const previous = ascending[index - 1];
    if (previous && (previous.end > edit.start || (previous.start === edit.start && previous.end === previous.start))) {
      throw new PatchIntegrityError("Overlapping edits.");
    }
  }

  const pieces: string[] = [];
  let cursor = raw.length;
  for (const edit of [...ascending].reverse()) {
    pieces.push(raw.slice(edit.end, cursor), edit.text);
    cursor = edit.start;
  }
  pieces.push(raw.slice(0, cursor));
  const result = pieces.reverse().join("");

  let originalOutside = "";
  let resultOutside = "";
  let from = 0;
  let delta = 0;
  for (const edit of [...ascending, { start: raw.length, end: raw.length, text: "" }]) {
    const segment = raw.slice(from, edit.start);
    const mapped = result.slice(from + delta, edit.start + delta);
    if (segment !== mapped) throw new PatchIntegrityError("Text outside an edit changed.");
    originalOutside += segment;
    resultOutside += mapped;
    delta += edit.text.length - (edit.end - edit.start);
    from = edit.end;
  }
  const before = countEols(originalOutside);
  const after = countEols(resultOutside);
  if (before.crlf !== after.crlf || before.lf !== after.lf || result.length !== raw.length + delta) {
    throw new PatchIntegrityError("Line endings outside the edits changed.");
  }
  return result;
}

// ---------------------------------------------------------------------------
// §4.2 exportMarkdown
// ---------------------------------------------------------------------------

function isDone(status: TaskStatus): boolean {
  return status === "done";
}

/** Renders the managed block (without a trailing EOL) for the given tasks. */
export function renderManagedBlock(tasks: readonly SyncTask[], eol: "\r\n" | "\n"): string {
  const lines = [SYNC_START, MANAGED_BLOCK_HEADING, MANAGED_BLOCK_NOTE, ""];
  if (tasks.length === 0) lines.push(MANAGED_BLOCK_EMPTY);
  for (const task of tasks) {
    // Only a well-formed fingerprint may enter the comment (a stray "-->" would break the block).
    const stored = task.sourceFingerprint;
    const hint = (stored && SHA256_HEX.test(stored) ? stored : fingerprint(task.title)).slice(0, 16);
    lines.push(`- [${isDone(task.status) ? "x" : " "}] ${safeTitle(task.title)} <!-- ph:${hint} -->`);
  }
  lines.push(SYNC_END);
  return lines.join(eol);
}

/**
 * Returns the updated Markdown for a synced `.md` document (§4.2). Pure; throws
 * `ManagedBlockMalformedError` for bad markers and `PatchIntegrityError` for any
 * edit that could corrupt the document.
 */
export function exportMarkdown({ raw, documentId, items, tasks, matches }: ExportMarkdownInput): string {
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const itemsByRef = new Map(items.map((item) => [item.refId, item]));
  if (itemsByRef.size !== items.length) throw new PatchIntegrityError("Duplicate item refId.");

  const edits: TextEdit[] = [];
  const matchedOutside = new Set<string>();
  const matchedRefs = new Set<string>();

  // A. Checkbox state edits (outside the managed block only).
  for (const match of matches) {
    const item = itemsByRef.get(match.refId);
    const task = tasksById.get(match.taskId);
    if (!item || !task) throw new PatchIntegrityError("Match refers to an unknown item or task.");
    if (matchedRefs.has(match.refId)) throw new PatchIntegrityError("Item matched twice.");
    matchedRefs.add(match.refId);
    if (item.inManagedBlock) continue;
    matchedOutside.add(task.id);
    if (item.stateOffset === null || task.status === "archived") continue;

    const current = raw[item.stateOffset];
    if (current !== " " && current !== "x" && current !== "X") {
      throw new PatchIntegrityError("Checkbox state character not found at its offset.");
    }
    const wantDone = isDone(task.status);
    if ((current !== " ") === wantDone) continue;
    edits.push({ start: item.stateOffset, end: item.stateOffset + 1, text: wantDone ? "x" : " " });
  }

  // B. Managed block for the document's other tasks.
  const blockTasks = tasks
    .filter((task) => task.sourceDocumentId === documentId && task.status !== "archived" && !matchedOutside.has(task.id))
    .sort(compareTasks);
  const markers = findSyncMarkers(raw);
  const eol = detectEol(raw);

  if (markers.starts.length === 0 && markers.ends.length === 0) {
    if (blockTasks.length > 0) {
      const block = renderManagedBlock(blockTasks, eol);
      const lead = raw.length === 0 ? "" : (raw.endsWith("\n") ? "" : eol) + eol;
      edits.push({ start: raw.length, end: raw.length, text: lead + block + eol });
    }
  } else {
    const range = wellFormedBlock(markers);
    if (!range) {
      throw new ManagedBlockMalformedError(
        "The ProductivityHub sync block in this document is damaged (missing, duplicated, or out-of-order markers).",
      );
    }
    edits.push({ start: range.start, end: range.end, text: renderManagedBlock(blockTasks, eol) });
  }

  // C. Integrity guards run inside applyEdits; then the written block must parse back as
  // exactly one block (e.g. an unclosed code fence at EOF would swallow it and break idempotency).
  const result = applyEdits(raw, edits);
  if (blockTasks.length > 0 || markers.starts.length > 0) {
    if (!wellFormedBlock(findSyncMarkers(result))) {
      throw new PatchIntegrityError("The managed block would not be recognised after export.");
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// §8.3 Markdown Progress Summary (.txt / .pdf export)
// ---------------------------------------------------------------------------

export interface ProgressSummaryInput {
  filename: string;
  /** Only tasks with `sourceDocumentId === documentId` are listed. */
  documentId: string;
  tasks: readonly SyncTask[];
  /** `user_settings.timezone` (IANA). */
  timeZone: string;
  generatedAt: Date;
  lastSyncedAt: Date | null;
}

/** Builds the `<stem>.progress.md` content (LF endings). Copies no document prose. */
export function buildProgressSummary({
  filename,
  documentId,
  tasks,
  timeZone,
  generatedAt,
  lastSyncedAt,
}: ProgressSummaryInput): string {
  const own = tasks.filter((task) => task.sourceDocumentId === documentId).sort(compareTasks);
  const active = own.filter((task) => task.status !== "archived");
  const archived = own.filter((task) => task.status === "archived");
  const count = (status: TaskStatus) => own.filter((task) => task.status === status).length;
  const synced = lastSyncedAt ? getTodayLocal(timeZone, lastSyncedAt) : "never";

  const lines = [
    `# Progress Summary — ${escapeMarkdownInline(toDisplayTitle(filename, 255) || "Untitled document")}`,
    `Generated on ${getTodayLocal(timeZone, generatedAt)} (${timeZone}) · Last synced ${synced}`,
    "",
    `**Done ${count("done")} / ${active.length}** · In progress ${count("in_progress")} · To do ${count("todo")} · Archived ${archived.length}`,
  ];

  if (own.length === 0) lines.push("", "_No tasks are synced from this document yet._");

  let currentGroup: string | undefined;
  for (const task of active) {
    const group = task.milestoneLabel === null ? "Ungrouped" : toDisplayTitle(task.milestoneLabel, 80) || "Ungrouped";
    if (group !== currentGroup) {
      lines.push("", `## ${escapeMarkdownInline(group)}`);
      currentGroup = group;
    }
    lines.push(`- [${isDone(task.status) ? "x" : " "}] ${safeTitle(task.title)}`);
  }

  if (archived.length > 0) {
    lines.push("", "## Archived");
    for (const task of archived) lines.push(`- ~~${safeTitle(task.title)}~~`);
  }

  return `${lines.join("\n")}\n`;
}
