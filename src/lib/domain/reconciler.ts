/**
 * 3-way reconciliation engine (design doc `docs/design/document-sync-design.md` §3.3–§3.4, §6).
 *
 * Pure TypeScript: no DB, React or Next.js imports. It only *proposes* changes; nothing is
 * written until the user approves rows in the Review Modal and `/apply` runs (M4.1).
 * There is deliberately no delete outcome: a task missing from the document becomes an
 * unchecked `MISSING_FROM_DOC` proposal, or is suppressed with a visible warning.
 */

import {
  MAX_EVIDENCE_CODE_POINTS,
  MAX_SECTION_CODE_POINTS,
  fingerprint,
  normalizeTitle,
  toDisplayTitle,
  truncateCodePoints,
} from "@/lib/domain/markdown-parser";
import type {
  AiItemInput,
  AmbiguityCandidate,
  AmbiguousItem,
  AmbiguousProposal,
  BaselineUpdate,
  MatchResult,
  ParsedItem,
  Proposal,
  ReconcileCounts,
  ReconcileInput,
  ReconcileItem,
  ReconcileMatch,
  ReconcileResult,
  ReconcileTask,
  SyncStatus,
  SyncTask,
  SyncWarning,
} from "@/types/sync";

export const FUZZY_THRESHOLD = 0.8;
export const AMBIGUITY_MARGIN = 0.05;
export const CREATE_PRECHECK = 0.75;
/** Also used for `UPDATE` (§1). */
export const COMPLETE_PRECHECK = 0.85;
export const MAX_AMBIGUITY_CANDIDATES = 5;
export const MAX_LOCATION_CODE_POINTS = 120;
export const DEFAULT_PRIORITY = "medium" as const;

/** Float slack for threshold comparisons (§3.3 `score + 1e-9 >= 0.80`). */
const EPSILON = 1e-9;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const HINT_HEX = /^[0-9a-f]{16}$/;
const LOCATION_PATTERN = /^(line|page)\s+(\d{1,9})$/i;
const SYNC_STATUSES: readonly string[] = ["todo", "in_progress", "done"];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Rounds a reported score / confidence to 3 decimals (§3.3). */
export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** `0..1`; non-finite input becomes `0` so a broken value is never pre-checked. */
export function clampConfidence(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** Narrows `tasks.last_synced_status` (no CHECK, §12 T2): anything unknown counts as `NULL`. */
export function toSyncStatus(value: string | null): SyncStatus | null {
  return value !== null && SYNC_STATUSES.includes(value) ? (value as SyncStatus) : null;
}

function compareTasks(a: Pick<SyncTask, "createdAt" | "id">, b: Pick<SyncTask, "createdAt" | "id">): number {
  const ta = Date.parse(a.createdAt);
  const tb = Date.parse(b.createdAt);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  if (!(Number.isFinite(ta) && Number.isFinite(tb)) && a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** `true` when every token of `needle` appears as a whole-token run inside `haystack` (both normalised). */
function containsTokens(haystack: string, needle: string): boolean {
  return haystack !== "" && needle !== "" && ` ${haystack} `.includes(` ${needle} `);
}

// ---------------------------------------------------------------------------
// §3.3 Lexical similarity
// ---------------------------------------------------------------------------

/** Pre-normalised text, its token set and code points (computed once per title). */
interface Prepared {
  normalized: string;
  tokens: Set<string>;
  chars: string[];
}

function prepare(text: string): Prepared {
  const normalized = normalizeTitle(text);
  return {
    normalized,
    tokens: new Set(normalized === "" ? [] : normalized.split(" ")),
    chars: Array.from(normalized),
  };
}

function jaccardOfSets(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

/** Levenshtein distance over code-point arrays (two-row DP). */
export function levenshtein(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let current = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length]!;
}

/** Token-set Jaccard of two titles (normalised internally). Empty titles score `0`. */
export function tokenJaccard(a: string, b: string): number {
  return jaccardOfSets(prepare(a).tokens, prepare(b).tokens);
}

/** `1 − lev / max(len)` over code points of the normalised titles. Empty titles score `0`. */
export function normalizedLevenshtein(a: string, b: string): number {
  const pa = prepare(a);
  const pb = prepare(b);
  const maxLength = Math.max(pa.chars.length, pb.chars.length);
  if (pa.normalized === "" || pb.normalized === "") return 0;
  return 1 - levenshtein(pa.chars, pb.chars) / maxLength;
}

/** §3.3 `0.6 * tokenJaccard + 0.4 * normalizedLevenshtein` (unrounded, no prefilter). */
export function similarity(a: string, b: string): number {
  const pa = prepare(a);
  const pb = prepare(b);
  if (pa.normalized === "" || pb.normalized === "") return 0;
  const maxLength = Math.max(pa.chars.length, pb.chars.length);
  return 0.6 * jaccardOfSets(pa.tokens, pb.tokens) + 0.4 * (1 - levenshtein(pa.chars, pb.chars) / maxLength);
}

/**
 * Fuzzy score if the pair matches (`score + 1e-9 >= 0.80`), else `null`.
 *
 * Prefilter (lossless): `nLev ≤ 1 − |la − lb| / max`, so `0.6·J + 0.4·(1 − |la − lb| / max)` is an
 * upper bound on the score. If even that bound misses the threshold, Levenshtein is skipped.
 * This one bound covers both §3.3 prefilters (`J < 2/3`, length ratio `> 0.5`).
 */
function fuzzyScore(a: Prepared, b: Prepared): number | null {
  if (a.normalized === "" || b.normalized === "") return null;
  const jaccard = jaccardOfSets(a.tokens, b.tokens);
  const maxLength = Math.max(a.chars.length, b.chars.length);
  const lengthBound = 1 - Math.abs(a.chars.length - b.chars.length) / maxLength;
  if (0.6 * jaccard + 0.4 * lengthBound + EPSILON < FUZZY_THRESHOLD) return null;
  const score = 0.6 * jaccard + 0.4 * (1 - levenshtein(a.chars, b.chars) / maxLength);
  return score + EPSILON >= FUZZY_THRESHOLD ? score : null;
}

/** `true` when two titles are a §3.3 fuzzy match. */
export function isFuzzyMatch(a: string, b: string): boolean {
  return fuzzyScore(prepare(a), prepare(b)) !== null;
}

// ---------------------------------------------------------------------------
// §6 Merge deterministic (Stage 1) + AI (Stage 2) items
// ---------------------------------------------------------------------------

export interface MergeResult {
  items: ReconcileItem[];
  /** AI items dropped as duplicates of a deterministic item or of a stronger AI item. */
  droppedAiDuplicates: number;
  /** AI items whose title normalises to nothing. */
  droppedAiEmpty: number;
}

function locationOf(line: number | null, page: number | null): string | null {
  if (line !== null) return `line ${line}`;
  if (page !== null) return `page ${page}`;
  return null;
}

function fromParsedItem(item: ParsedItem): ReconcileItem {
  return {
    origin: item.origin,
    title: item.title,
    status: item.status,
    section: item.section,
    line: item.line,
    page: item.page,
    evidence: item.evidence,
    sourceLocation: locationOf(item.line, item.page),
    fingerprint: item.fingerprint,
    occurrence: item.occurrence,
    refId: item.refId,
    refHint: item.refHint,
    confidence: 1,
    priority: null,
    dueDate: null,
  };
}

interface AiCandidate {
  index: number;
  input: AiItemInput;
  title: string;
  fingerprint: string;
  prepared: Prepared;
  evidence: string;
  normalizedEvidence: string;
  confidence: number;
}

/**
 * Merges Stage 1 items (kept as parsed, so their `refId`s match what the export patcher sees)
 * with Stage 2 AI items. An AI item is dropped when it has the same fingerprint as a
 * deterministic item, is a fuzzy match (≥ 0.80) of one, or its normalised evidence contains /
 * is contained in a deterministic item's normalised evidence line (whole-token containment).
 * AI-vs-AI duplicates (same fingerprint or fuzzy) keep the higher confidence (tie: earlier).
 * Deterministic status always wins because the deterministic item is the one kept.
 */
export function mergeItems(deterministic: readonly ParsedItem[], ai: readonly AiItemInput[] = []): MergeResult {
  const items = deterministic.map(fromParsedItem);
  const detFingerprints = new Set(items.map((item) => item.fingerprint));
  const detPrepared = items.map((item) => prepare(item.title));
  const detEvidence = items.map((item) => normalizeTitle(item.evidence)).filter((value) => value !== "");

  let droppedAiEmpty = 0;
  let droppedAiDuplicates = 0;
  const candidates: AiCandidate[] = [];

  ai.forEach((input, index) => {
    const title = toDisplayTitle(input.title);
    const prepared = prepare(title);
    if (prepared.normalized === "") {
      droppedAiEmpty += 1;
      return;
    }
    const evidence = truncateCodePoints(input.evidenceQuote.trim(), MAX_EVIDENCE_CODE_POINTS);
    candidates.push({
      index,
      input,
      title,
      fingerprint: fingerprint(title),
      prepared,
      evidence,
      normalizedEvidence: normalizeTitle(evidence),
      confidence: clampConfidence(input.confidence),
    });
  });

  const notDeterministicDuplicate = candidates.filter((candidate) => {
    const duplicate =
      detFingerprints.has(candidate.fingerprint) ||
      detPrepared.some((det) => fuzzyScore(candidate.prepared, det) !== null) ||
      detEvidence.some(
        (det) => containsTokens(det, candidate.normalizedEvidence) || containsTokens(candidate.normalizedEvidence, det),
      );
    if (duplicate) droppedAiDuplicates += 1;
    return !duplicate;
  });

  // AI-vs-AI: strongest first (stable), keep an item only if it duplicates nothing already kept.
  const byStrength = [...notDeterministicDuplicate].sort((a, b) => b.confidence - a.confidence || a.index - b.index);
  const kept: AiCandidate[] = [];
  for (const candidate of byStrength) {
    const duplicate = kept.some(
      (other) => other.fingerprint === candidate.fingerprint || fuzzyScore(other.prepared, candidate.prepared) !== null,
    );
    if (duplicate) droppedAiDuplicates += 1;
    else kept.push(candidate);
  }
  kept.sort((a, b) => a.index - b.index);

  const occurrences = new Map<string, number>();
  for (const item of items) occurrences.set(item.fingerprint, (occurrences.get(item.fingerprint) ?? 0) + 1);

  for (const candidate of kept) {
    const occurrence = occurrences.get(candidate.fingerprint) ?? 0;
    occurrences.set(candidate.fingerprint, occurrence + 1);
    const location = candidate.input.sourceLocation?.trim() ?? "";
    const parsedLocation = LOCATION_PATTERN.exec(location);
    const section = candidate.input.section === null ? "" : toDisplayTitle(candidate.input.section, MAX_SECTION_CODE_POINTS);
    items.push({
      origin: "ai",
      title: candidate.title,
      status: candidate.input.status,
      section: section === "" ? null : section,
      line: parsedLocation?.[1]?.toLowerCase() === "line" ? Number(parsedLocation[2]) : null,
      page: parsedLocation?.[1]?.toLowerCase() === "page" ? Number(parsedLocation[2]) : null,
      evidence: candidate.evidence,
      sourceLocation: location === "" ? null : truncateCodePoints(location, MAX_LOCATION_CODE_POINTS),
      fingerprint: candidate.fingerprint,
      occurrence,
      refId: `ai:${candidate.fingerprint.slice(0, 16)}:${occurrence}`,
      refHint: null,
      confidence: candidate.confidence,
      priority: candidate.input.priority,
      dueDate: candidate.input.dueDate,
    });
  }

  return { items, droppedAiDuplicates, droppedAiEmpty };
}

// ---------------------------------------------------------------------------
// §3.4 Matching
// ---------------------------------------------------------------------------

/** The item fields `matchItems` needs (a `ParsedItem` or a `ReconcileItem`). */
export type MatchableItem = Pick<ReconcileItem, "refId" | "fingerprint" | "refHint" | "title" | "line">;
/** The task fields `matchItems` needs (a `SyncTask` or a `ReconcileTask`). */
export type MatchableTask = Pick<SyncTask, "id" | "title" | "status" | "sourceDocumentId" | "sourceFingerprint" | "createdAt">;

/**
 * §3.4 pool: tasks of the project (the caller passes one project's tasks) that belong to this
 * document or to no document, **including archived** ones (so an archived task is never
 * re-created). Tasks owned by other documents are never matched. Sorted by `(createdAt, id)`.
 */
export function selectPool<T extends MatchableTask>(tasks: readonly T[], documentId: string | null): T[] {
  return tasks
    .filter((task) => task.sourceDocumentId === null || (documentId !== null && task.sourceDocumentId === documentId))
    .sort(compareTasks);
}

interface FuzzyPair {
  itemIndex: number;
  line: number;
  task: MatchableTask;
  score: number;
}

/**
 * §3.4 matching: hint pass → exact fingerprint pass → ambiguity check → greedy fuzzy pass.
 * Also used by the export route to pair parsed checkboxes with tasks for `exportMarkdown`.
 *
 * @throws Error if two items share a `refId` (caller bug; message carries no document text).
 */
export function matchItems(
  items: readonly MatchableItem[],
  tasks: readonly MatchableTask[],
  documentId: string | null,
): MatchResult {
  const refIds = new Set<string>();
  for (const item of items) {
    if (refIds.has(item.refId)) throw new Error("matchItems: item refIds must be unique.");
    refIds.add(item.refId);
  }

  const pool = selectPool(tasks, documentId);
  const matchedTasks = new Set<string>();
  const matchByIndex = new Map<number, ReconcileMatch>();
  const pair = (index: number, task: MatchableTask, type: "exact" | "fuzzy", score: number) => {
    matchByIndex.set(index, { refId: items[index]!.refId, taskId: task.id, type, score: round3(score) });
    matchedTasks.add(task.id);
  };

  // 1. Hint pass: the unique pool task whose stored fingerprint starts with the item's `ph:` hint.
  items.forEach((item, index) => {
    if (item.refHint === null || !HINT_HEX.test(item.refHint)) return;
    const hint = item.refHint;
    const candidates = pool.filter((task) => task.sourceFingerprint?.startsWith(hint) === true);
    const only = candidates.length === 1 ? candidates[0]! : null;
    if (only !== null && !matchedTasks.has(only.id)) pair(index, only, "exact", 1);
  });

  // 2. Exact pass: k-th item with fingerprint f ↔ k-th remaining pool task with source_fingerprint f.
  const byFingerprint = new Map<string, MatchableTask[]>();
  for (const task of pool) {
    if (matchedTasks.has(task.id) || task.sourceFingerprint === null) continue;
    const list = byFingerprint.get(task.sourceFingerprint) ?? [];
    list.push(task);
    byFingerprint.set(task.sourceFingerprint, list);
  }
  items.forEach((item, index) => {
    if (matchByIndex.has(index)) return;
    const next = byFingerprint.get(item.fingerprint)?.shift();
    if (next !== undefined) pair(index, next, "exact", 1);
  });

  // 3–4. Fuzzy candidates over what is left; ambiguous items sit out and protect their candidates.
  const remainingTasks = pool.filter((task) => !matchedTasks.has(task.id));
  const preparedTasks = remainingTasks.map((task) => prepare(task.title));
  const ambiguousByIndex = new Map<number, AmbiguousItem>();
  const protectedTasks = new Set<string>();
  const pairs: FuzzyPair[] = [];

  items.forEach((item, index) => {
    if (matchByIndex.has(index)) return;
    const preparedItem = prepare(item.title);
    const candidates: FuzzyPair[] = [];
    remainingTasks.forEach((task, taskIndex) => {
      const score = fuzzyScore(preparedItem, preparedTasks[taskIndex]!);
      if (score !== null) candidates.push({ itemIndex: index, line: item.line ?? Number.POSITIVE_INFINITY, task, score });
    });
    candidates.sort((a, b) => b.score - a.score || compareTasks(a.task, b.task));
    const best = candidates[0];
    const second = candidates[1];
    if (best !== undefined && second !== undefined && best.score - second.score + EPSILON < AMBIGUITY_MARGIN) {
      const within = candidates
        .filter((candidate) => best.score - candidate.score + EPSILON < AMBIGUITY_MARGIN)
        .slice(0, MAX_AMBIGUITY_CANDIDATES);
      const list: AmbiguityCandidate[] = within.map((candidate) => ({
        taskId: candidate.task.id,
        score: round3(candidate.score),
      }));
      for (const candidate of within) protectedTasks.add(candidate.task.id);
      ambiguousByIndex.set(index, { refId: item.refId, candidates: list });
      return;
    }
    pairs.push(...candidates);
  });

  pairs.sort(
    (a, b) => b.score - a.score || a.line - b.line || a.itemIndex - b.itemIndex || compareTasks(a.task, b.task),
  );
  for (const candidate of pairs) {
    if (matchByIndex.has(candidate.itemIndex) || matchedTasks.has(candidate.task.id)) continue;
    pair(candidate.itemIndex, candidate.task, "fuzzy", candidate.score);
  }

  // 5. New items and missing tasks.
  const matches: ReconcileMatch[] = [];
  const ambiguous: AmbiguousItem[] = [];
  const newRefIds: string[] = [];
  items.forEach((item, index) => {
    const match = matchByIndex.get(index);
    const ambiguity = ambiguousByIndex.get(index);
    if (match !== undefined) matches.push(match);
    else if (ambiguity !== undefined) ambiguous.push(ambiguity);
    else newRefIds.push(item.refId);
  });

  const missingTaskIds =
    documentId === null
      ? []
      : pool
          .filter(
            (task) =>
              task.sourceDocumentId === documentId &&
              task.status !== "archived" &&
              !matchedTasks.has(task.id) &&
              !protectedTasks.has(task.id),
          )
          .map((task) => task.id);

  return { matches, ambiguous, newRefIds, missingTaskIds };
}

// ---------------------------------------------------------------------------
// §6 3-way reconciliation
// ---------------------------------------------------------------------------

function itemBase(item: ReconcileItem, match: ReconcileMatch | null, prefix: string) {
  const confidence = round3(Math.min(clampConfidence(item.confidence), match?.score ?? 1));
  return {
    proposal_id: `${prefix}:${item.refId}`,
    confidence,
    origin: item.origin === "ai" ? ("ai" as const) : ("deterministic" as const),
    evidence_quote: item.evidence === "" ? null : item.evidence,
    source_location: item.sourceLocation,
    source_fingerprint: item.fingerprint,
    match: match === null ? null : { type: match.type, score: match.score },
  };
}

function newTaskFields(item: ReconcileItem) {
  return {
    title: item.title,
    status: item.status,
    priority: item.priority ?? DEFAULT_PRIORITY,
    due_date: item.dueDate,
    milestone_label: item.section,
  };
}

function missingMessage(count: number): string {
  const tasks = count === 1 ? "1 linked task was" : `${count} linked tasks were`;
  return `${tasks} not found in this upload, but the document could not be read completely, so nothing is marked as missing. No task was changed.`;
}

/**
 * §6: matches merged items against the project's tasks and returns review proposals.
 *
 * Per matched item, with A = live status, B = `last_synced_status` (`NULL` equals nothing),
 * D = document status, first hit wins:
 * T1 archived → no-op · T2 D = A → no-op (+ baseline update when metadata drifts) ·
 * T3 D = B → app-ahead no-op · T4/T5 A = B → `COMPLETE` / `UPDATE` · T6 otherwise → `CONFLICT`.
 * Unmatched items → `CREATE` (T0) or `AMBIGUOUS` (T8); unmatched linked tasks → `MISSING_FROM_DOC`
 * (T7) unless the extraction was incomplete, in which case they are suppressed with a warning.
 */
export function reconcile({ documentId, items, tasks, suppression = {} }: ReconcileInput): ReconcileResult {
  const result = matchItems(items, tasks, documentId);
  const taskById = new Map<string, ReconcileTask>(tasks.map((task) => [task.id, task]));
  const matchByRef = new Map(result.matches.map((match) => [match.refId, match]));
  const ambiguousByRef = new Map(result.ambiguous.map((entry) => [entry.refId, entry]));

  const proposals: Proposal[] = [];
  const baselineUpdates: BaselineUpdate[] = [];
  const warnings: SyncWarning[] = [];
  const counts: ReconcileCounts = { noop_in_sync: 0, noop_app_ahead: 0, noop_archived: 0 };

  for (const item of items) {
    const match = matchByRef.get(item.refId);
    const ambiguity = ambiguousByRef.get(item.refId);

    if (match === undefined && ambiguity !== undefined) {
      const proposal: AmbiguousProposal = {
        kind: "AMBIGUOUS",
        ...itemBase(item, null, "ambiguous"),
        default_selected: false,
        ...newTaskFields(item),
        candidates: ambiguity.candidates.map((candidate) => ({
          task_id: candidate.taskId,
          task_title: taskById.get(candidate.taskId)?.title ?? "",
          score: candidate.score,
        })),
      };
      proposals.push(proposal);
      continue;
    }

    if (match === undefined) {
      const base = itemBase(item, null, "create");
      proposals.push({
        kind: "CREATE",
        ...base,
        default_selected: base.confidence >= CREATE_PRECHECK,
        ...newTaskFields(item),
      });
      continue;
    }

    const task = taskById.get(match.taskId)!;
    const live = task.status;
    const base = toSyncStatus(task.lastSyncedStatus);
    const doc = item.status;

    // T1: archived tasks are never resurrected or re-created.
    if (live === "archived") {
      counts.noop_archived += 1;
      continue;
    }

    // T2: in sync. Only metadata may need a refresh (never status/title).
    if (doc === live) {
      counts.noop_in_sync += 1;
      const drift =
        base !== doc ||
        task.sourceDocumentId === null ||
        task.sourceFingerprint !== item.fingerprint ||
        task.sourceExcerpt !== (item.evidence === "" ? null : item.evidence) ||
        task.sourceLocation !== item.sourceLocation;
      if (drift) {
        baselineUpdates.push({
          task_id: task.id,
          last_synced_status: doc,
          source_fingerprint: item.fingerprint,
          source_excerpt: item.evidence === "" ? null : item.evidence,
          source_location: item.sourceLocation,
        });
      }
      continue;
    }

    // T3: the document did not change since the last sync; the app moved on. App wins, no write.
    if (doc === base) {
      counts.noop_app_ahead += 1;
      continue;
    }

    const ref = { task_id: task.id, task_title: task.title, app_status: live };

    // T4 / T5: the app did not change since the last sync; the document moved on.
    if (live === base) {
      if (doc === "done") {
        const proposalBase = itemBase(item, match, "complete");
        proposals.push({
          kind: "COMPLETE",
          ...proposalBase,
          default_selected: proposalBase.confidence >= COMPLETE_PRECHECK,
          ...ref,
          to_status: "done",
        });
      } else {
        const proposalBase = itemBase(item, match, "update");
        proposals.push({
          kind: "UPDATE",
          ...proposalBase,
          default_selected: proposalBase.confidence >= COMPLETE_PRECHECK,
          ...ref,
          to_status: doc,
        });
      }
      continue;
    }

    // T6: both sides changed (or there is no baseline). The user decides; never pre-checked.
    proposals.push({
      kind: "CONFLICT",
      ...itemBase(item, match, "conflict"),
      default_selected: false,
      ...ref,
      base_status: base,
      doc_status: doc,
    });
  }

  // T7: linked tasks the document no longer mentions. Never deleted, never pre-checked.
  const suppressed =
    suppression.aiDegraded === true ||
    suppression.aiTruncated === true ||
    suppression.lowText === true ||
    items.length === 0;
  if (result.missingTaskIds.length > 0 && suppressed) {
    warnings.push({ code: "missing_suppressed", message: missingMessage(result.missingTaskIds.length) });
  } else {
    for (const taskId of result.missingTaskIds) {
      const task = taskById.get(taskId)!;
      proposals.push({
        kind: "MISSING_FROM_DOC",
        proposal_id: `missing:${task.id}`,
        confidence: 1,
        default_selected: false,
        origin: "deterministic",
        evidence_quote: task.sourceExcerpt,
        source_location: task.sourceLocation,
        source_fingerprint:
          task.sourceFingerprint !== null && SHA256_HEX.test(task.sourceFingerprint)
            ? task.sourceFingerprint
            : fingerprint(task.title),
        match: null,
        task_id: task.id,
        task_title: task.title,
        app_status: task.status,
      });
    }
  }

  return { proposals, baselineUpdates, warnings, counts, matches: result.matches };
}
