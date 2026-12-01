import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { fingerprint, parseMarkdown } from "@/lib/domain/markdown-parser";
import {
  COMPLETE_PRECHECK,
  CREATE_PRECHECK,
  isFuzzyMatch,
  levenshtein,
  matchItems,
  mergeItems,
  normalizedLevenshtein,
  reconcile,
  selectPool,
  similarity,
  toSyncStatus,
  tokenJaccard,
} from "@/lib/domain/reconciler";
import type {
  AiItemInput,
  Proposal,
  ReconcileInput,
  ReconcileItem,
  ReconcileTask,
  SyncStatus,
  TaskStatus,
} from "@/types/sync";

const DOC = "doc-1";
const OTHER_DOC = "doc-2";
let clock = 0;

function task(id: string, title: string, status: TaskStatus, extra: Partial<ReconcileTask> = {}): ReconcileTask {
  clock += 1;
  return {
    id,
    title,
    status,
    sourceDocumentId: DOC,
    sourceFingerprint: fingerprint(title),
    milestoneLabel: null,
    createdAt: new Date(Date.UTC(2026, 10, 30, 10, 0, clock)).toISOString(),
    lastSyncedStatus: status === "archived" ? "done" : status,
    sourceExcerpt: `- [ ] ${title}`,
    sourceLocation: "line 1",
    ...extra,
  };
}

function item(title: string, status: SyncStatus, extra: Partial<ReconcileItem> = {}): ReconcileItem {
  const fp = fingerprint(title);
  return {
    origin: "checkbox",
    title,
    status,
    section: null,
    line: 1,
    page: null,
    evidence: `- [ ] ${title}`,
    sourceLocation: "line 1",
    fingerprint: fp,
    occurrence: 0,
    refId: `${fp.slice(0, 16)}:0`,
    refHint: null,
    confidence: 1,
    priority: null,
    dueDate: null,
    ...extra,
  };
}

function aiInput(title: string, extra: Partial<AiItemInput> = {}): AiItemInput {
  return {
    title,
    status: "todo",
    priority: null,
    dueDate: null,
    section: null,
    evidenceQuote: `We still need to ${title.toLowerCase()} soon.`,
    sourceLocation: null,
    confidence: 0.9,
    ...extra,
  };
}

function run(input: Partial<ReconcileInput> & Pick<ReconcileInput, "items" | "tasks">) {
  return reconcile({ documentId: DOC, ...input });
}

function only<K extends Proposal["kind"]>(proposals: Proposal[], kind: K): Extract<Proposal, { kind: K }> {
  const found = proposals.filter((proposal) => proposal.kind === kind);
  expect(found).toHaveLength(1);
  return found[0] as Extract<Proposal, { kind: K }>;
}

// ---------------------------------------------------------------------------
// §3.3 similarity
// ---------------------------------------------------------------------------

describe("similarity (§3.3)", () => {
  it("scores identical titles 1 after normalisation (case, punctuation, NFKC)", () => {
    expect(similarity("Write  TESTS!", "write tests")).toBe(1);
    expect(isFuzzyMatch("Ｗｒｉｔｅ tests", "write tests")).toBe(true);
  });

  it("computes token Jaccard and code-point Levenshtein", () => {
    expect(tokenJaccard("a b c", "b c d")).toBeCloseTo(2 / 4);
    expect(levenshtein(Array.from("kitten"), Array.from("sitting"))).toBe(3);
    // An astral emoji is one code point, so one substitution.
    expect(levenshtein(Array.from("a😀b"), Array.from("a😃b"))).toBe(1);
    expect(normalizedLevenshtein("abcd", "abce")).toBeCloseTo(0.75);
  });

  it("never matches empty or punctuation-only titles", () => {
    expect(similarity("", "")).toBe(0);
    expect(similarity("!!!", "???")).toBe(0);
    expect(isFuzzyMatch("---", "---")).toBe(false);
    expect(tokenJaccard("", "a")).toBe(0);
    expect(normalizedLevenshtein("", "a")).toBe(0);
  });

  it("treats exactly 0.80 as a match (inclusive threshold)", () => {
    // J = 4/5, nLev = 1 − 4/20 ⇒ 0.6·0.8 + 0.4·0.8 = 0.80
    expect(similarity("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eee")).toBeCloseTo(0.8, 9);
    expect(isFuzzyMatch("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eee")).toBe(true);
  });

  it("matches just above 0.80 and rejects just below", () => {
    expect(similarity("aaaa bbb ccc ddd", "aaaa bbb ccc ddd ee")).toBeCloseTo(0.817, 3);
    expect(isFuzzyMatch("aaaa bbb ccc ddd", "aaaa bbb ccc ddd ee")).toBe(true);
    expect(similarity("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eeee")).toBeCloseTo(0.785, 3);
    expect(isFuzzyMatch("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eeee")).toBe(false);
  });

  it("matches a realistic rewording and rejects a looser one", () => {
    expect(similarity("Deploy app to staging server", "Deploy the app to staging server")).toBeCloseTo(0.85, 3);
    expect(isFuzzyMatch("Deploy app to staging server", "Deploy the app to staging server")).toBe(true);
    expect(isFuzzyMatch("Write API docs", "Write the API docs")).toBe(false);
  });

  it("prefilters are lossless: isFuzzyMatch agrees with the full score on many pairs", () => {
    const words = ["deploy", "app", "the", "to", "staging", "server", "write", "docs", "api", "x"];
    const titles: string[] = [];
    for (let mask = 1; mask < 1 << words.length; mask += 37) {
      titles.push(words.filter((_, bit) => (mask >> bit) & 1).join(" "));
    }
    let agreements = 0;
    for (const a of titles) {
      for (const b of titles) {
        expect(isFuzzyMatch(a, b)).toBe(similarity(a, b) + 1e-9 >= 0.8);
        agreements += 1;
      }
    }
    expect(agreements).toBeGreaterThan(100);
  });
});

describe("toSyncStatus", () => {
  it("accepts the three document statuses and treats anything else as NULL", () => {
    expect(toSyncStatus("todo")).toBe("todo");
    expect(toSyncStatus("in_progress")).toBe("in_progress");
    expect(toSyncStatus("done")).toBe("done");
    expect(toSyncStatus("archived")).toBeNull();
    expect(toSyncStatus("DONE")).toBeNull();
    expect(toSyncStatus(null)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// §3.4 matching
// ---------------------------------------------------------------------------

describe("selectPool / matchItems (§3.4)", () => {
  it("pools this document's tasks and unlinked tasks (archived included), never other documents'", () => {
    const tasks = [
      task("t-other", "Other doc task", "todo", { sourceDocumentId: OTHER_DOC }),
      task("t-arch", "Archived", "archived"),
      task("t-free", "Unlinked", "todo", { sourceDocumentId: null, sourceFingerprint: null }),
      task("t-mine", "Mine", "todo"),
    ];
    expect(selectPool(tasks, DOC).map((t) => t.id)).toEqual(["t-arch", "t-free", "t-mine"]);
    expect(selectPool(tasks, null).map((t) => t.id)).toEqual(["t-free"]);
  });

  it("never matches a task owned by another document, even with an identical fingerprint", () => {
    const tasks = [task("t-other", "Write tests", "todo", { sourceDocumentId: OTHER_DOC })];
    const result = matchItems([item("Write tests", "todo")], tasks, DOC);
    expect(result.matches).toEqual([]);
    expect(result.newRefIds).toHaveLength(1);
    expect(result.missingTaskIds).toEqual([]);
  });

  it("exact pass pairs duplicate titles in document order with tasks in (created_at, id) order", () => {
    const first = task("t-b", "Review", "todo");
    const second = task("t-a", "Review", "todo");
    const fp = fingerprint("Review");
    const items = [
      item("Review", "todo", { refId: `${fp.slice(0, 16)}:0`, occurrence: 0, line: 3 }),
      item("Review", "todo", { refId: `${fp.slice(0, 16)}:1`, occurrence: 1, line: 9 }),
    ];
    const result = matchItems(items, [second, first], DOC);
    expect(result.matches.map((m) => [m.refId, m.taskId, m.type, m.score])).toEqual([
      [`${fp.slice(0, 16)}:0`, "t-b", "exact", 1],
      [`${fp.slice(0, 16)}:1`, "t-a", "exact", 1],
    ]);
  });

  it("orders tasks with the same created_at by id", () => {
    const createdAt = "2026-11-30T10:00:00.000Z";
    const tasks = [task("t-2", "X", "todo", { createdAt }), task("t-1", "X", "todo", { createdAt })];
    expect(selectPool(tasks, DOC).map((t) => t.id)).toEqual(["t-1", "t-2"]);
  });

  it("hint pass re-matches a task renamed in the app via its ph: hint", () => {
    const original = fingerprint("Old title");
    const renamed = task("t-1", "New title", "todo", { sourceFingerprint: original });
    const blockItem = item("New title", "done", { refHint: original.slice(0, 16) });
    const result = matchItems([blockItem], [renamed], DOC);
    expect(result.matches).toEqual([{ refId: blockItem.refId, taskId: "t-1", type: "exact", score: 1 }]);
  });

  it("ignores a hint that matches more than one task or is not 16 hex chars", () => {
    const fp = fingerprint("Old title");
    const tasks = [
      task("t-1", "A", "todo", { sourceFingerprint: fp }),
      task("t-2", "B", "todo", { sourceFingerprint: fp }),
    ];
    const hinted = matchItems([item("Something else entirely", "todo", { refHint: fp.slice(0, 16) })], tasks, DOC);
    expect(hinted.matches).toEqual([]);
    const bad = matchItems([item("Zzz", "todo", { refHint: "XYZ" })], tasks, DOC);
    expect(bad.matches).toEqual([]);
  });

  it("fuzzy pass matches a reworded item to an unlinked app task", () => {
    const appTask = task("t-1", "Deploy the app to staging server", "todo", {
      sourceDocumentId: null,
      sourceFingerprint: null,
    });
    const result = matchItems([item("Deploy app to staging server", "todo")], [appTask], DOC);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]).toMatchObject({ taskId: "t-1", type: "fuzzy", score: 0.85 });
  });

  it("greedy fuzzy assignment takes the highest score first (over doc order) and uses each task once", () => {
    const tasks = [
      task("t-1", "alpha beta gamma delta", "todo", { sourceFingerprint: null }),
      task("t-2", "zzz unrelated", "todo"),
    ];
    const items = [
      item("alpha beta gamma delta x", "todo", { line: 1 }), // t-1 ≈ 0.847
      item("alpha beta gamma delta", "todo", { line: 2 }), // t-1 = 1
    ];
    const result = matchItems(items, tasks, DOC);
    expect(result.matches.map((m) => [m.refId, m.taskId, m.score])).toEqual([[items[1]!.refId, "t-1", 1]]);
    expect(result.newRefIds).toEqual([items[0]!.refId]);
    // t-2 is linked to DOC, unmatched, and not an ambiguity candidate.
    expect(result.missingTaskIds).toEqual(["t-2"]);
  });

  it("flags an ambiguous item (two candidates within 0.05), never matches it, and protects both tasks", () => {
    const tasks = [
      task("t-1", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null }),
      task("t-2", "aaaa bbb ccc ddd ff", "todo", { sourceFingerprint: null }),
    ];
    const result = matchItems([item("aaaa bbb ccc ddd", "todo")], tasks, DOC);
    expect(result.matches).toEqual([]);
    expect(result.newRefIds).toEqual([]);
    expect(result.ambiguous).toHaveLength(1);
    expect(result.ambiguous[0]!.candidates.map((c) => c.taskId).sort()).toEqual(["t-1", "t-2"]);
    expect(result.missingTaskIds).toEqual([]);
  });

  it("is not ambiguous when the runner-up trails by 0.05 or more", () => {
    const tasks = [
      task("t-1", "aaaa bbb ccc ddd", "todo", { sourceFingerprint: null }),
      task("t-2", "aaaa bbb ccc ddd eee", "todo", { sourceFingerprint: null }),
    ];
    const result = matchItems([item("aaaa bbb ccc ddd", "todo")], tasks, DOC);
    expect(result.ambiguous).toEqual([]);
    expect(result.matches[0]).toMatchObject({ taskId: "t-1", type: "fuzzy", score: 1 });
  });

  it("rejects duplicate refIds without echoing document text", () => {
    const a = item("Secret plan", "todo");
    expect(() => matchItems([a, { ...a }], [], DOC)).toThrow("matchItems: item refIds must be unique.");
  });

  it("accepts parser output directly (export route usage)", () => {
    const { items } = parseMarkdown("- [ ] Write tests\n- [x] Ship it\n");
    const result = matchItems(items, [task("t-1", "Ship it", "done")], DOC);
    expect(result.matches.map((m) => m.taskId)).toEqual(["t-1"]);
    expect(result.newRefIds).toEqual([items[0]!.refId]);
  });
});

// ---------------------------------------------------------------------------
// §6 merge of deterministic + AI items
// ---------------------------------------------------------------------------

describe("mergeItems (§6 dedup)", () => {
  const parsed = parseMarkdown("# Launch\n- [ ] Write the release notes for version two\n- [x] Book the venue\n").items;

  it("keeps deterministic items unchanged (refIds stay patcher-compatible)", () => {
    const { items } = mergeItems(parsed);
    expect(items.map((i) => [i.refId, i.origin, i.confidence, i.sourceLocation])).toEqual([
      [parsed[0]!.refId, "checkbox", 1, "line 2"],
      [parsed[1]!.refId, "checkbox", 1, "line 3"],
    ]);
  });

  it("drops an AI item with the same fingerprint as a checkbox (deterministic status wins)", () => {
    const { items, droppedAiDuplicates } = mergeItems(parsed, [aiInput("book the venue!", { status: "todo" })]);
    expect(items).toHaveLength(2);
    expect(items[1]!.status).toBe("done");
    expect(droppedAiDuplicates).toBe(1);
  });

  it("drops an AI item that fuzzy-matches a checkbox title", () => {
    const { items, droppedAiDuplicates } = mergeItems(parsed, [
      aiInput("Write release notes for version two", { evidenceQuote: "Someone has to write release notes." }),
    ]);
    expect(similarity("Write release notes for version two", "Write the release notes for version two")).toBeGreaterThanOrEqual(0.8);
    expect(items).toHaveLength(2);
    expect(droppedAiDuplicates).toBe(1);
  });

  it("drops an AI item whose evidence contains, or is contained in, a checkbox line", () => {
    const contains = mergeItems(parsed, [aiInput("Finalize venue", { evidenceQuote: "[x] Book the venue" })]);
    expect(contains.items).toHaveLength(2);
    const contained = mergeItems(parsed, [aiInput("Organize event", { evidenceQuote: "x book" })]);
    expect(contained.items).toHaveLength(2);
  });

  it("uses whole-token containment, so a one-letter checkbox does not swallow prose", () => {
    const tiny = parseMarkdown("- [ ] A\n").items;
    const { items } = mergeItems(tiny, [aiInput("Draft the paragraph", { evidenceQuote: "Draft a paragraph." })]);
    // "a" is a whole token of "draft a paragraph", so it IS contained…
    expect(items).toHaveLength(1);
    const other = mergeItems(tiny, [aiInput("Draft the paragraph", { evidenceQuote: "Draft the paragraph." })]);
    // …but "a" inside "paragraph" is not a token match.
    expect(other.items).toHaveLength(2);
  });

  it("keeps the higher-confidence AI item among AI duplicates and preserves AI order", () => {
    const { items, droppedAiDuplicates } = mergeItems(
      [],
      [
        aiInput("Order team shirts", { confidence: 0.6, evidenceQuote: "shirts for the team" }),
        aiInput("Call the caterer", { confidence: 0.7, evidenceQuote: "call caterer" }),
        aiInput("ORDER team shirts!", { confidence: 0.9, evidenceQuote: "order team shirts today" }),
        aiInput("Write release notes for version two", { confidence: 0.5, evidenceQuote: "notes v2" }),
        aiInput("Write the release notes for version two", { confidence: 0.8, evidenceQuote: "notes" }),
      ],
    );
    expect(items.map((i) => [i.title, i.confidence])).toEqual([
      ["Call the caterer", 0.7],
      ["ORDER team shirts!", 0.9],
      ["Write the release notes for version two", 0.8],
    ]);
    expect(droppedAiDuplicates).toBe(2);
  });

  it("maps AI fields: ai: refId, cleaned title/section, location, priority, due date, clamped confidence", () => {
    const { items, droppedAiEmpty } = mergeItems(
      [],
      [
        aiInput("  Plan‮  sprint  ", {
          section: "  Milestone\u0007 2 ",
          sourceLocation: "page 3",
          priority: "high",
          dueDate: "2026-12-24",
          confidence: 1.7,
        }),
        aiInput("!!!"),
      ],
    );
    expect(droppedAiEmpty).toBe(1);
    const [mapped] = items;
    expect(mapped).toMatchObject({
      origin: "ai",
      title: "Plan sprint",
      section: "Milestone 2",
      page: 3,
      line: null,
      sourceLocation: "page 3",
      priority: "high",
      dueDate: "2026-12-24",
      confidence: 1,
      occurrence: 0,
    });
    expect(mapped!.refId).toBe(`ai:${fingerprint("Plan sprint").slice(0, 16)}:0`);
  });
});

// ---------------------------------------------------------------------------
// §6 3-way reconciliation
// ---------------------------------------------------------------------------

describe("reconcile — outcomes (§6 T0–T8)", () => {
  it("T0: new deterministic item → CREATE, pre-checked, with section as milestone label", () => {
    const result = run({ items: [item("Write tests", "todo", { section: "M1" })], tasks: [] });
    const create = only(result.proposals, "CREATE");
    expect(create).toMatchObject({
      proposal_id: `create:${fingerprint("Write tests").slice(0, 16)}:0`,
      title: "Write tests",
      status: "todo",
      priority: "medium",
      milestone_label: "M1",
      confidence: 1,
      default_selected: true,
      origin: "deterministic",
      match: null,
    });
  });

  it("T0: AI CREATE is pre-checked only at confidence ≥ 0.75", () => {
    const low = run({ items: [item("A task", "todo", { origin: "ai", confidence: 0.749 })], tasks: [] });
    expect(only(low.proposals, "CREATE")).toMatchObject({ confidence: 0.749, default_selected: false, origin: "ai" });
    const edge = run({ items: [item("A task", "todo", { origin: "ai", confidence: CREATE_PRECHECK })], tasks: [] });
    expect(only(edge.proposals, "CREATE").default_selected).toBe(true);
  });

  it("T1: matched archived task → no-op (never resurrected, never re-created)", () => {
    const result = run({ items: [item("Old", "todo")], tasks: [task("t-1", "Old", "archived")] });
    expect(result.proposals).toEqual([]);
    expect(result.counts.noop_archived).toBe(1);
  });

  it("T2: in sync with an unchanged baseline → no proposal, no baseline update", () => {
    const t = task("t-1", "Write tests", "done", { sourceExcerpt: "- [ ] Write tests", sourceLocation: "line 1" });
    const result = run({ items: [item("Write tests", "done")], tasks: [t] });
    expect(result.proposals).toEqual([]);
    expect(result.baselineUpdates).toEqual([]);
    expect(result.counts.noop_in_sync).toBe(1);
  });

  it("T2: in sync but baseline/provenance drifted → metadata-only baseline update", () => {
    const t = task("t-1", "Write tests", "done", { lastSyncedStatus: "todo", sourceLocation: "line 9" });
    const result = run({ items: [item("Write tests", "done", { line: 4, sourceLocation: "line 4" })], tasks: [t] });
    expect(result.proposals).toEqual([]);
    expect(result.baselineUpdates).toEqual([
      {
        task_id: "t-1",
        last_synced_status: "done",
        source_fingerprint: fingerprint("Write tests"),
        source_excerpt: "- [ ] Write tests",
        source_location: "line 4",
      },
    ]);
  });

  it("T2: an unlinked app task found in the doc gets linked via a baseline update", () => {
    const t = task("t-1", "Write tests", "todo", {
      sourceDocumentId: null,
      sourceFingerprint: null,
      lastSyncedStatus: null,
      sourceExcerpt: null,
      sourceLocation: null,
    });
    const result = run({ items: [item("Write tests", "todo")], tasks: [t] });
    expect(result.proposals).toEqual([]);
    expect(result.baselineUpdates).toHaveLength(1);
    expect(result.baselineUpdates[0]).toMatchObject({ task_id: "t-1", last_synced_status: "todo" });
  });

  it("T3: app ahead (doc unchanged since last sync) → no-op, app wins, nothing written", () => {
    const t = task("t-1", "Write tests", "done", { lastSyncedStatus: "todo" });
    const result = run({ items: [item("Write tests", "todo")], tasks: [t] });
    expect(result.proposals).toEqual([]);
    expect(result.baselineUpdates).toEqual([]);
    expect(result.counts.noop_app_ahead).toBe(1);
  });

  it("T4: doc ticked, app unchanged → COMPLETE pre-checked at confidence ≥ 0.85", () => {
    const t = task("t-1", "Write tests", "todo", { lastSyncedStatus: "todo" });
    const result = run({ items: [item("Write tests", "done")], tasks: [t] });
    expect(only(result.proposals, "COMPLETE")).toMatchObject({
      proposal_id: `complete:${fingerprint("Write tests").slice(0, 16)}:0`,
      task_id: "t-1",
      app_status: "todo",
      to_status: "done",
      default_selected: true,
      match: { type: "exact", score: 1 },
    });
  });

  it("T4: AI-sourced COMPLETE below 0.85 stays unchecked; at 0.85 it is pre-checked", () => {
    const t = task("t-1", "Write tests", "todo");
    const below = run({ items: [item("Write tests", "done", { origin: "ai", confidence: 0.849 })], tasks: [t] });
    expect(only(below.proposals, "COMPLETE").default_selected).toBe(false);
    const edge = run({ items: [item("Write tests", "done", { origin: "ai", confidence: COMPLETE_PRECHECK })], tasks: [t] });
    expect(only(edge.proposals, "COMPLETE").default_selected).toBe(true);
  });

  it("T4: a fuzzy match carries its score as confidence and is unchecked below 0.85", () => {
    const t = task("t-1", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null });
    const result = run({ items: [item("aaaa bbb ccc ddd", "done")], tasks: [t] });
    const complete = only(result.proposals, "COMPLETE");
    expect(complete.match).toEqual({ type: "fuzzy", score: 0.817 });
    expect(complete.confidence).toBe(0.817);
    expect(complete.default_selected).toBe(false);
  });

  it("T5: doc reopened / moved to in progress, app unchanged → UPDATE", () => {
    const t = task("t-1", "Write tests", "done", { lastSyncedStatus: "done" });
    const result = run({ items: [item("Write tests", "todo")], tasks: [t] });
    expect(only(result.proposals, "UPDATE")).toMatchObject({ to_status: "todo", app_status: "done", default_selected: true });
  });

  it("T6: both sides changed → CONFLICT, never pre-checked", () => {
    const t = task("t-1", "Write tests", "todo", { lastSyncedStatus: "done" });
    const result = run({ items: [item("Write tests", "in_progress")], tasks: [t] });
    expect(only(result.proposals, "CONFLICT")).toMatchObject({
      app_status: "todo",
      base_status: "done",
      doc_status: "in_progress",
      default_selected: false,
    });
  });

  it("T6: NULL or unknown last_synced_status never equals anything → CONFLICT", () => {
    for (const lastSyncedStatus of [null, "archived", "garbage"]) {
      const t = task("t-1", "Write tests", "todo", { lastSyncedStatus });
      const result = run({ items: [item("Write tests", "done")], tasks: [t] });
      expect(only(result.proposals, "CONFLICT")).toMatchObject({ base_status: null, default_selected: false });
    }
  });

  it("T7: linked task absent from the doc → MISSING_FROM_DOC, unchecked, with stored provenance", () => {
    const t = task("t-1", "Dropped item", "in_progress", { sourceExcerpt: "- [ ] Dropped item", sourceLocation: "line 7" });
    const result = run({ items: [item("Something else", "todo")], tasks: [t] });
    expect(only(result.proposals, "MISSING_FROM_DOC")).toEqual({
      kind: "MISSING_FROM_DOC",
      proposal_id: "missing:t-1",
      confidence: 1,
      default_selected: false,
      origin: "deterministic",
      evidence_quote: "- [ ] Dropped item",
      source_location: "line 7",
      source_fingerprint: fingerprint("Dropped item"),
      match: null,
      task_id: "t-1",
      task_title: "Dropped item",
      app_status: "in_progress",
    });
  });

  it("T7: a missing task with a tampered fingerprint still gets a valid 64-hex fingerprint", () => {
    const t = task("t-1", "Dropped", "todo", { sourceFingerprint: "--> not hex" });
    const result = run({ items: [item("Other", "todo")], tasks: [t] });
    expect(only(result.proposals, "MISSING_FROM_DOC").source_fingerprint).toBe(fingerprint("Dropped"));
  });

  it("T7: archived, unlinked, and other-document tasks are never reported missing", () => {
    const tasks = [
      task("t-arch", "Archived", "archived"),
      task("t-free", "Unlinked", "todo", { sourceDocumentId: null }),
      task("t-other", "Other", "todo", { sourceDocumentId: OTHER_DOC }),
    ];
    const result = run({ items: [item("New thing", "todo")], tasks });
    expect(result.proposals.map((p) => p.kind)).toEqual(["CREATE"]);
  });

  it("T8: ambiguous item → AMBIGUOUS, unchecked, with both candidates and no MISSING for them", () => {
    const tasks = [
      task("t-1", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null }),
      task("t-2", "aaaa bbb ccc ddd ff", "todo", { sourceFingerprint: null }),
    ];
    const result = run({ items: [item("aaaa bbb ccc ddd", "done")], tasks });
    expect(result.proposals.map((p) => p.kind)).toEqual(["AMBIGUOUS"]);
    const ambiguous = only(result.proposals, "AMBIGUOUS");
    expect(ambiguous.default_selected).toBe(false);
    expect(ambiguous.match).toBeNull();
    expect(ambiguous.candidates.map((c) => [c.task_id, c.task_title, c.score]).sort()).toEqual([
      ["t-1", "aaaa bbb ccc ddd ee", 0.817],
      ["t-2", "aaaa bbb ccc ddd ff", 0.817],
    ]);
  });

  it.each([
    // A (live) / B (last synced) / D (doc) → expected row (§6 worked checks)
    ["todo", "todo", "done", "COMPLETE"],
    ["done", "todo", "todo", "noop_app_ahead"],
    ["done", "done", "todo", "UPDATE"],
    ["done", "todo", "done", "noop_in_sync"],
    ["todo", "done", "done", "noop_app_ahead"],
    ["todo", "done", "in_progress", "CONFLICT"],
    ["in_progress", "todo", "done", "CONFLICT"],
    ["todo", null, "done", "CONFLICT"],
  ] as const)("worked check A=%s B=%s D=%s → %s", (live, lastSynced, doc, expected) => {
    const t = task("t-1", "Write tests", live, { lastSyncedStatus: lastSynced });
    const result = run({ items: [item("Write tests", doc)], tasks: [t] });
    if (expected.startsWith("noop_")) {
      expect(result.proposals).toEqual([]);
      expect(result.counts[expected as "noop_in_sync" | "noop_app_ahead"]).toBe(1);
    } else {
      expect(result.proposals.map((p) => p.kind)).toEqual([expected]);
    }
  });
});

describe("reconcile — MISSING_FROM_DOC suppression (§6, §12 T4)", () => {
  const linked = [task("t-1", "Linked one", "todo"), task("t-2", "Linked two", "done")];

  it.each([
    ["AI degraded", { aiDegraded: true }],
    ["AI input truncated", { aiTruncated: true }],
    ["low-text PDF", { lowText: true }],
  ] as const)("suppresses missing tasks with a warning when %s", (_label, suppression) => {
    const result = run({ items: [item("Unrelated", "todo")], tasks: linked, suppression });
    expect(result.proposals.map((p) => p.kind)).toEqual(["CREATE"]);
    expect(result.warnings).toEqual([
      {
        code: "missing_suppressed",
        message:
          "2 linked tasks were not found in this upload, but the document could not be read completely, so nothing is marked as missing. No task was changed.",
      },
    ]);
  });

  it("suppresses when the extraction produced 0 items but the document has linked tasks", () => {
    const result = run({ items: [], tasks: [linked[0]!] });
    expect(result.proposals).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.message).toMatch(/^1 linked task was not found/);
  });

  it("emits no warning when nothing would have been missing", () => {
    const result = run({ items: [], tasks: [], suppression: { aiDegraded: true } });
    expect(result.warnings).toEqual([]);
  });
});

describe("reconcile — safety invariants", () => {
  function mixedScenario() {
    const tasks = [
      task("t-sync", "In sync", "todo"),
      task("t-complete", "To complete", "todo"),
      task("t-conflict", "Conflicted", "in_progress", { lastSyncedStatus: "todo" }),
      task("t-missing-1", "Gone one", "todo"),
      task("t-missing-2", "Gone two", "done"),
      task("t-amb-1", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null }),
      task("t-amb-2", "aaaa bbb ccc ddd ff", "todo", { sourceFingerprint: null }),
      task("t-arch", "Archived gone", "archived"),
      task("t-other", "Other doc", "todo", { sourceDocumentId: OTHER_DOC }),
    ];
    const items = [
      item("In sync", "todo", { line: 1 }),
      item("To complete", "done", { line: 2 }),
      item("Conflicted", "done", { line: 3 }),
      item("Brand new", "todo", { line: 4 }),
      item("aaaa bbb ccc ddd", "todo", { line: 5 }),
    ];
    return { tasks, items };
  }

  it("never emits a delete and only uses the six §8 kinds", () => {
    const { tasks, items } = mixedScenario();
    const result = run({ items, tasks });
    const allowed = new Set(["CREATE", "COMPLETE", "UPDATE", "CONFLICT", "MISSING_FROM_DOC", "AMBIGUOUS"]);
    for (const proposal of result.proposals) expect(allowed.has(proposal.kind)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/delete/i);
  });

  it("CONFLICT, MISSING_FROM_DOC and AMBIGUOUS are always unchecked", () => {
    const { tasks, items } = mixedScenario();
    const result = run({ items, tasks });
    const risky = result.proposals.filter((p) => ["CONFLICT", "MISSING_FROM_DOC", "AMBIGUOUS"].includes(p.kind));
    expect(risky.map((p) => p.kind).sort()).toEqual(["AMBIGUOUS", "CONFLICT", "MISSING_FROM_DOC", "MISSING_FROM_DOC"]);
    for (const proposal of risky) expect(proposal.default_selected).toBe(false);
  });

  it("accounts for every linked, non-archived task: matched, ambiguity candidate, or MISSING (never dropped)", () => {
    const { tasks, items } = mixedScenario();
    const result = run({ items, tasks });
    const matched = new Set(result.matches.map((m) => m.taskId));
    const proposalTaskIds = new Set(
      result.proposals.flatMap((p) =>
        p.kind === "AMBIGUOUS" ? p.candidates.map((c) => c.task_id) : "task_id" in p ? [p.task_id] : [],
      ),
    );
    for (const t of tasks.filter((x) => x.sourceDocumentId === DOC && x.status !== "archived")) {
      expect(matched.has(t.id) || proposalTaskIds.has(t.id)).toBe(true);
    }
  });

  it("produces unique proposal ids ≤ 64 chars", () => {
    const { tasks, items } = mixedScenario();
    const ids = run({ items, tasks }).proposals.map((p) => p.proposal_id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(64);
  });

  it("does not mutate its inputs and is deterministic", () => {
    const { tasks, items } = mixedScenario();
    const frozenTasks = Object.freeze(tasks.map((t) => Object.freeze({ ...t })));
    const frozenItems = Object.freeze(items.map((i) => Object.freeze({ ...i })));
    const first = run({ items: frozenItems, tasks: frozenTasks });
    const second = run({ items: frozenItems, tasks: [...frozenTasks].reverse() });
    expect(second).toEqual(first);
  });

  it("re-sync after applying every CREATE yields zero duplicates and zero proposals", () => {
    const raw = "# Sprint\n- [ ] Write tests\n- [x] Ship it\n- [ ] Write tests\n";
    const { items } = mergeItems(parseMarkdown(raw).items, [
      aiInput("Email the client", { evidenceQuote: "email the client", confidence: 0.95 }),
    ]);
    const first = reconcile({ documentId: null, items, tasks: [] });
    expect(first.proposals.map((p) => p.kind)).toEqual(["CREATE", "CREATE", "CREATE", "CREATE"]);

    // Simulate /apply of every CREATE (§6 apply semantics).
    const created: ReconcileTask[] = first.proposals.map((p, index) => {
      if (p.kind !== "CREATE") throw new Error("unexpected kind");
      return {
        id: `t-${index}`,
        title: p.title,
        status: p.status,
        sourceDocumentId: DOC,
        sourceFingerprint: p.source_fingerprint,
        milestoneLabel: p.milestone_label,
        createdAt: `2026-11-30T10:00:0${index}.000Z`,
        lastSyncedStatus: p.status,
        sourceExcerpt: p.evidence_quote,
        sourceLocation: p.source_location,
      };
    });
    const second = reconcile({ documentId: DOC, items, tasks: created });
    expect(second.proposals).toEqual([]);
    expect(second.baselineUpdates).toEqual([]);
    expect(second.counts.noop_in_sync).toBe(4);
  });
});

describe("reconciler purity (Core Invariant 3)", () => {
  it("imports only the domain parser and the plain sync types", () => {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/lib/domain/reconciler.ts");
    const source = readFileSync(file, "utf8");
    const specifiers = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
    expect(specifiers.sort()).toEqual(["@/lib/domain/markdown-parser", "@/types/sync"]);
  });
});
