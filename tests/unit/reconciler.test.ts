import { describe, expect, it } from "vitest";

import { fingerprint, parseMarkdown } from "@/lib/domain/markdown-parser";
import {
  AMBIGUITY_MARGIN,
  COMPLETE_PRECHECK,
  CREATE_PRECHECK,
  FUZZY_THRESHOLD,
  MAX_AMBIGUITY_CANDIDATES,
  isFuzzyMatch,
  matchItems,
  mergeItems,
  reconcile,
  similarity,
} from "@/lib/domain/reconciler";
import type { AiItemInput, Proposal, ReconcileItem, ReconcileTask, SyncStatus, TaskStatus } from "@/types/sync";

const DOC_ID = "doc-reconcile-1";
const OTHER_DOC_ID = "doc-reconcile-other";
let seq = 0;

function makeTask(id: string, title: string, status: TaskStatus, overrides: Partial<ReconcileTask> = {}): ReconcileTask {
  seq += 1;
  return {
    id,
    title,
    status,
    sourceDocumentId: DOC_ID,
    sourceFingerprint: fingerprint(title),
    milestoneLabel: null,
    createdAt: new Date(Date.UTC(2026, 10, 30, 8, 0, seq)).toISOString(),
    lastSyncedStatus: status === "archived" ? "done" : status,
    sourceExcerpt: `- [ ] ${title}`,
    sourceLocation: "line 1",
    ...overrides,
  };
}

function makeItem(title: string, status: SyncStatus, overrides: Partial<ReconcileItem> = {}): ReconcileItem {
  const fp = fingerprint(title);
  return {
    origin: "checkbox",
    title,
    status,
    section: null,
    line: 1,
    page: null,
    evidence: `- [${status === "done" ? "x" : " "}] ${title}`,
    sourceLocation: "line 1",
    fingerprint: fp,
    occurrence: 0,
    refId: `${fp.slice(0, 16)}:0`,
    refHint: null,
    confidence: 1,
    priority: null,
    dueDate: null,
    ...overrides,
  };
}

function makeAi(title: string, overrides: Partial<AiItemInput> = {}): AiItemInput {
  return {
    title,
    status: "todo",
    priority: null,
    dueDate: null,
    section: null,
    evidenceQuote: `Action item: ${title}`,
    sourceLocation: "line 10",
    confidence: 0.9,
    ...overrides,
  };
}

function findSingle<K extends Proposal["kind"]>(proposals: readonly Proposal[], kind: K): Extract<Proposal, { kind: K }> {
  const matches = proposals.filter((p): p is Extract<Proposal, { kind: K }> => p.kind === kind);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

describe("M3.5 — Exact, fuzzy (0.80 boundary), and ambiguity matching (§3.3–§3.4)", () => {
  it("matches exact fingerprints and pairs duplicate titles in (created_at, id) order", () => {
    const tOlder = makeTask("t-2", "Review PR", "todo", { createdAt: "2026-11-30T09:00:00.000Z" });
    const tNewer = makeTask("t-1", "Review PR", "todo", { createdAt: "2026-11-30T09:05:00.000Z" });
    const fp = fingerprint("Review PR");
    const items = [
      makeItem("Review PR", "done", { refId: `${fp.slice(0, 16)}:0`, occurrence: 0, line: 2 }),
      makeItem("Review PR", "todo", { refId: `${fp.slice(0, 16)}:1`, occurrence: 1, line: 5 }),
    ];

    const res = matchItems(items, [tNewer, tOlder], DOC_ID);
    expect(res.matches).toEqual([
      { refId: `${fp.slice(0, 16)}:0`, taskId: "t-2", type: "exact", score: 1 },
      { refId: `${fp.slice(0, 16)}:1`, taskId: "t-1", type: "exact", score: 1 },
    ]);
    expect(res.newRefIds).toEqual([]);
    expect(res.missingTaskIds).toEqual([]);
  });

  it("enforces the 0.80 fuzzy threshold: exact 0.80 and just above match; just below creates + marks missing", () => {
    // Exact 0.80: J = 4/5 = 0.80, nLev = 1 - 4/20 = 0.80 -> 0.800
    const atBoundary = similarity("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eee");
    expect(atBoundary).toBeCloseTo(FUZZY_THRESHOLD, 9);
    expect(isFuzzyMatch("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eee")).toBe(true);

    // Just above 0.80 (~0.817)
    const above = similarity("aaaa bbb ccc ddd", "aaaa bbb ccc ddd ee");
    expect(above).toBeGreaterThan(FUZZY_THRESHOLD);
    expect(isFuzzyMatch("aaaa bbb ccc ddd", "aaaa bbb ccc ddd ee")).toBe(true);

    const taskAbove = makeTask("t-above", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null });
    const resAbove = reconcile({
      documentId: DOC_ID,
      items: [makeItem("aaaa bbb ccc ddd", "done")],
      tasks: [taskAbove],
    });
    const completeAbove = findSingle(resAbove.proposals, "COMPLETE");
    expect(completeAbove.match).toEqual({ type: "fuzzy", score: 0.817 });
    expect(completeAbove.default_selected).toBe(false); // 0.817 < 0.85

    // Just below 0.80 (~0.785)
    const below = similarity("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eeee");
    expect(below).toBeLessThan(FUZZY_THRESHOLD);
    expect(isFuzzyMatch("aaaa bbb ccc ddd", "aaaa bbb ccc ddd eeee")).toBe(false);

    const taskBelow = makeTask("t-below", "aaaa bbb ccc ddd eeee", "todo", { sourceFingerprint: null });
    const resBelow = reconcile({
      documentId: DOC_ID,
      items: [makeItem("aaaa bbb ccc ddd", "done")],
      tasks: [taskBelow],
    });
    expect(resBelow.proposals.map((p) => p.kind)).toEqual(["CREATE", "MISSING_FROM_DOC"]);
  });

  it("keeps lossless prefilters in full agreement with similarity() on boundary and length-skewed pairs", () => {
    const pairs: [string, string][] = [
      ["a b c", "a b c d e f g h"], // length ratio > 0.5
      ["one two three", "one two four five"], // Jaccard < 2/3
      ["aaaa bbb ccc ddd", "aaaa bbb ccc ddd eee"], // exact 0.80
      ["aaaa bbb ccc ddd", "aaaa bbb ccc ddd eeee"], // just below 0.80
      ["Deploy app to staging server", "Deploy the app to staging server"], // 0.85
      ["Fix login bug", "Fix logout bug"], // 1/2 Jaccard
    ];
    for (const [a, b] of pairs) {
      expect(isFuzzyMatch(a, b)).toBe(similarity(a, b) + 1e-9 >= FUZZY_THRESHOLD);
    }
  });

  it("flags ambiguity when runner-up >= 0.80 and margin < 0.05, and resolves when margin >= 0.05", () => {
    expect(AMBIGUITY_MARGIN).toBe(0.05);

    // Two equally close fuzzy tasks (~0.817 each -> margin 0 < 0.05) => AMBIGUOUS, both excluded from MISSING_FROM_DOC.
    const ambTasks = [
      makeTask("t-a1", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null }),
      makeTask("t-a2", "aaaa bbb ccc ddd ff", "todo", { sourceFingerprint: null }),
    ];
    const ambResult = reconcile({
      documentId: DOC_ID,
      items: [makeItem("aaaa bbb ccc ddd", "done")],
      tasks: ambTasks,
    });
    expect(ambResult.proposals.map((p) => p.kind)).toEqual(["AMBIGUOUS"]);
    const ambProposal = findSingle(ambResult.proposals, "AMBIGUOUS");
    expect(ambProposal.default_selected).toBe(false);
    expect(ambProposal.candidates.map((c) => c.task_id).sort()).toEqual(["t-a1", "t-a2"]);

    // Margin >= 0.05 (1.00 vs 0.80 -> margin 0.20) => resolves to top candidate, runner-up becomes MISSING_FROM_DOC.
    const clearTasks = [
      makeTask("t-c1", "aaaa bbb ccc ddd", "todo", { sourceFingerprint: null }),
      makeTask("t-c2", "aaaa bbb ccc ddd eee", "todo", { sourceFingerprint: null }),
    ];
    const clearResult = reconcile({
      documentId: DOC_ID,
      items: [makeItem("aaaa bbb ccc ddd", "done")],
      tasks: clearTasks,
    });
    expect(clearResult.proposals.map((p) => p.kind)).toEqual(["COMPLETE", "MISSING_FROM_DOC"]);
    expect(findSingle(clearResult.proposals, "COMPLETE").task_id).toBe("t-c1");
    expect(findSingle(clearResult.proposals, "MISSING_FROM_DOC").task_id).toBe("t-c2");
  });

  it("runs exact/hint passes before ambiguity check so an exact match is never blocked by a near fuzzy twin", () => {
    const exactTask = makeTask("t-exact", "aaaa bbb ccc ddd", "todo");
    const nearTask = makeTask("t-near", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null });
    const res = matchItems([makeItem("aaaa bbb ccc ddd", "done")], [exactTask, nearTask], DOC_ID);
    expect(res.ambiguous).toEqual([]);
    expect(res.matches).toEqual([
      { refId: `${fingerprint("aaaa bbb ccc ddd").slice(0, 16)}:0`, taskId: "t-exact", type: "exact", score: 1 },
    ]);
  });

  it(`caps ambiguity candidates at ${MAX_AMBIGUITY_CANDIDATES}`, () => {
    const suffixes = ["aa", "bb", "cc", "dd", "ee", "ff", "gg"];
    const tasks = suffixes.map((s, idx) =>
      makeTask(`t-${idx}`, `aaaa bbb ccc ddd ${s}`, "todo", { sourceFingerprint: null }),
    );
    const res = reconcile({
      documentId: DOC_ID,
      items: [makeItem("aaaa bbb ccc ddd", "todo")],
      tasks,
    });
    const amb = findSingle(res.proposals, "AMBIGUOUS");
    expect(amb.candidates).toHaveLength(MAX_AMBIGUITY_CANDIDATES);
    expect(amb.default_selected).toBe(false);
  });
});

describe("M3.5 — §6 table rows T0–T8 & all 8 worked A/B/D checks", () => {
  it("T0: CREATE uses 3-decimal rounded confidence for the 0.75 pre-check threshold", () => {
    expect(CREATE_PRECHECK).toBe(0.75);
    // 0.7496 rounds to 0.750 -> pre-checked
    const roundedUp = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Task A", "todo", { origin: "ai", confidence: 0.7496 })],
      tasks: [],
    });
    expect(findSingle(roundedUp.proposals, "CREATE")).toMatchObject({
      confidence: 0.75,
      default_selected: true,
    });

    // 0.7494 rounds to 0.749 -> unchecked
    const roundedDown = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Task B", "todo", { origin: "ai", confidence: 0.7494 })],
      tasks: [],
    });
    expect(findSingle(roundedDown.proposals, "CREATE")).toMatchObject({
      confidence: 0.749,
      default_selected: false,
    });
  });

  it("T1: matched archived task is a no-op (never resurrected, never re-created)", () => {
    const res = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Old archived task", "todo")],
      tasks: [makeTask("t-arch", "Old archived task", "archived")],
    });
    expect(res.proposals).toEqual([]);
    expect(res.baselineUpdates).toEqual([]);
    expect(res.counts.noop_archived).toBe(1);
  });

  it("T2: in-sync (D = A) emits no proposal and emits baseline_update only when metadata/baseline drifted", () => {
    const drifted = makeTask("t-1", "Sync check", "done", {
      lastSyncedStatus: "todo",
      sourceLocation: "line 2",
    });
    const res = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Sync check", "done", { line: 8, sourceLocation: "line 8" })],
      tasks: [drifted],
    });
    expect(res.proposals).toEqual([]);
    expect(res.counts.noop_in_sync).toBe(1);
    expect(res.baselineUpdates).toEqual([
      {
        task_id: "t-1",
        last_synced_status: "done",
        source_fingerprint: fingerprint("Sync check"),
        source_excerpt: "- [x] Sync check",
        source_location: "line 8",
      },
    ]);
  });

  it("T3: app-ahead (D != A, D = B) preserves app status with zero proposals and zero baseline updates", () => {
    const tasks = [
      makeTask("t-1", "Finished in app", "done", { lastSyncedStatus: "todo" }),
      makeTask("t-2", "Reopened in app", "todo", { lastSyncedStatus: "done" }),
      makeTask("t-3", "Started in app", "in_progress", { lastSyncedStatus: "todo" }),
    ];
    const items = [
      makeItem("Finished in app", "todo", { line: 1 }),
      makeItem("Reopened in app", "done", { line: 2 }),
      makeItem("Started in app", "todo", { line: 3 }),
    ];
    const res = reconcile({ documentId: DOC_ID, items, tasks });
    expect(res.proposals).toEqual([]);
    expect(res.baselineUpdates).toEqual([]);
    expect(res.counts.noop_app_ahead).toBe(3);
  });

  it("T4 & T5: COMPLETE and UPDATE use 3-decimal rounded confidence at the 0.85 pre-check threshold", () => {
    expect(COMPLETE_PRECHECK).toBe(0.85);

    const tComplete = makeTask("t-comp", "Finish report", "todo", { lastSyncedStatus: "todo" });
    const compChecked = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Finish report", "done", { origin: "ai", confidence: 0.8496 })],
      tasks: [tComplete],
    });
    expect(findSingle(compChecked.proposals, "COMPLETE")).toMatchObject({
      confidence: 0.85,
      default_selected: true,
      to_status: "done",
    });

    const tUpdate = makeTask("t-upd", "Reopen report", "done", { lastSyncedStatus: "done" });
    const updUnchecked = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Reopen report", "in_progress", { origin: "ai", confidence: 0.8494 })],
      tasks: [tUpdate],
    });
    expect(findSingle(updUnchecked.proposals, "UPDATE")).toMatchObject({
      confidence: 0.849,
      default_selected: false,
      app_status: "done",
      to_status: "in_progress",
    });
  });

  it("T6, T7, T8: CONFLICT, MISSING_FROM_DOC, and AMBIGUOUS are always unchecked (default_selected = false)", () => {
    const tasks = [
      makeTask("t-conf", "Both changed", "in_progress", { lastSyncedStatus: "todo" }),
      makeTask("t-miss", "Removed from doc", "todo"),
      makeTask("t-amb1", "aaaa bbb ccc ddd ee", "todo", { sourceFingerprint: null }),
      makeTask("t-amb2", "aaaa bbb ccc ddd ff", "todo", { sourceFingerprint: null }),
      makeTask("t-other", "Other document task", "todo", { sourceDocumentId: OTHER_DOC_ID }),
    ];
    const items = [
      makeItem("Both changed", "done", { line: 1, confidence: 1 }),
      makeItem("aaaa bbb ccc ddd", "todo", { line: 2, confidence: 1 }),
    ];

    const res = reconcile({ documentId: DOC_ID, items, tasks });
    const conflict = findSingle(res.proposals, "CONFLICT");
    const missing = findSingle(res.proposals, "MISSING_FROM_DOC");
    const ambiguous = findSingle(res.proposals, "AMBIGUOUS");

    expect(conflict.default_selected).toBe(false);
    expect(missing.default_selected).toBe(false);
    expect(ambiguous.default_selected).toBe(false);
    expect(missing.task_id).toBe("t-miss");
  });

  it.each([
    // A (app live) / B (last_synced_status) / D (doc) -> expected outcome (§6 worked checks)
    ["todo", "todo", "done", "COMPLETE"],
    ["done", "todo", "todo", "noop_app_ahead"],
    ["done", "done", "todo", "UPDATE"],
    ["done", "todo", "done", "noop_in_sync"],
    ["todo", "done", "done", "noop_app_ahead"],
    ["todo", "done", "in_progress", "CONFLICT"],
    ["in_progress", "todo", "done", "CONFLICT"],
    ["todo", null, "done", "CONFLICT"],
  ] as const)("worked check A=%s / B=%s / D=%s -> %s", (appStatus, baseStatus, docStatus, expected) => {
    const t = makeTask("t-check", "Worked check task", appStatus, { lastSyncedStatus: baseStatus });
    const res = reconcile({
      documentId: DOC_ID,
      items: [makeItem("Worked check task", docStatus)],
      tasks: [t],
    });

    if (expected === "noop_app_ahead" || expected === "noop_in_sync") {
      expect(res.proposals).toEqual([]);
      expect(res.counts[expected]).toBe(1);
    } else {
      expect(res.proposals).toHaveLength(1);
      expect(res.proposals[0]!.kind).toBe(expected);
      if (expected === "CONFLICT") {
        expect(res.proposals[0]!.default_selected).toBe(false);
      }
    }
  });
});

describe("M3.5 — Zero duplicates on re-sync & conflict keep_app lifecycle", () => {
  it("produces zero duplicates on re-sync and transitions CONFLICT + keep_app to T3 app-ahead", () => {
    const md = "# Release\n- [ ] Write changelog\n- [x] Tag release\n";
    const parsed = parseMarkdown(md).items;
    const merged = mergeItems(parsed, [
      makeAi("Email stakeholders", { evidenceQuote: "Email stakeholders after tagging." }),
    ]);

    // Sync 1: first upload (documentId: null) -> 3 CREATEs
    const sync1 = reconcile({ documentId: null, items: merged.items, tasks: [] });
    expect(sync1.proposals.map((p) => p.kind)).toEqual(["CREATE", "CREATE", "CREATE"]);

    const persistedTasks: ReconcileTask[] = sync1.proposals.map((p, idx) => {
      if (p.kind !== "CREATE") throw new Error("Expected CREATE");
      return {
        id: `task-${idx}`,
        title: p.title,
        status: p.status,
        sourceDocumentId: DOC_ID,
        sourceFingerprint: p.source_fingerprint,
        milestoneLabel: p.milestone_label,
        createdAt: `2026-11-30T10:00:0${idx}.000Z`,
        lastSyncedStatus: p.status,
        sourceExcerpt: p.evidence_quote,
        sourceLocation: p.source_location,
      };
    });

    // Sync 2: exact same document -> 0 proposals, 0 duplicates, 3 noop_in_sync
    const sync2 = reconcile({ documentId: DOC_ID, items: merged.items, tasks: persistedTasks });
    expect(sync2.proposals).toEqual([]);
    expect(sync2.baselineUpdates).toEqual([]);
    expect(sync2.counts.noop_in_sync).toBe(3);

    // Sync 3: task-0 becomes in_progress in app while doc changes to done -> CONFLICT
    const appMoved = persistedTasks.map((t) => (t.id === "task-0" ? { ...t, status: "in_progress" as const } : t));
    const docEdited = mergeItems(parseMarkdown("# Release\n- [x] Write changelog\n- [x] Tag release\n").items, [
      makeAi("Email stakeholders", { evidenceQuote: "Email stakeholders after tagging." }),
    ]).items;

    const sync3 = reconcile({ documentId: DOC_ID, items: docEdited, tasks: appMoved });
    const conflict = findSingle(sync3.proposals, "CONFLICT");
    expect(conflict).toMatchObject({
      task_id: "task-0",
      app_status: "in_progress",
      base_status: "todo",
      doc_status: "done",
      default_selected: false,
    });

    // User resolves CONFLICT with keep_app -> status stays in_progress, lastSyncedStatus becomes doc_status ('done')
    const afterKeepApp = appMoved.map((t) =>
      t.id === "task-0" ? { ...t, lastSyncedStatus: conflict.doc_status } : t,
    );

    // Sync 4: re-upload same doc -> now T3 app-ahead (0 proposals)
    const sync4 = reconcile({ documentId: DOC_ID, items: docEdited, tasks: afterKeepApp });
    expect(sync4.proposals).toEqual([]);
    expect(sync4.counts.noop_app_ahead).toBe(1);
    expect(sync4.counts.noop_in_sync).toBe(2);
  });
});

describe("M3.5 — AI deduplication (§6 mergeItems)", () => {
  const deterministic = parseMarkdown(
    [
      "# Launch",
      "- [x] Deploy application to staging server",
      "- [ ] A",
    ].join("\n"),
  ).items;

  it("drops AI items matching a deterministic item by fingerprint, fuzzy similarity, or whole-token evidence containment", () => {
    const aiItems: AiItemInput[] = [
      // Same fingerprint (deterministic 'done' wins over AI 'todo')
      makeAi("deploy application to staging server!", {
        status: "todo",
        evidenceQuote: "completely separate prose",
      }),
      // Fuzzy match (>= 0.80)
      makeAi("Deploy the application to staging server", {
        evidenceQuote: "different sentence altogether",
      }),
      // Evidence containment (AI evidence contains deterministic evidence)
      makeAi("Push staging build", {
        evidenceQuote: "Line says - [x] Deploy application to staging server today",
      }),
      // Whole-token containment: single-letter checkbox "A" is a whole token in "Draft a proposal" -> dropped
      makeAi("Draft proposal", {
        evidenceQuote: "Draft a proposal",
      }),
      // Non-whole-token: "a" inside "paragraph" is NOT a whole token -> kept
      makeAi("Polish intro", {
        evidenceQuote: "Polish the paragraph",
      }),
    ];

    const { items, droppedAiDuplicates } = mergeItems(deterministic, aiItems);
    expect(droppedAiDuplicates).toBe(4);
    expect(items.map((i) => [i.origin, i.title, i.status])).toEqual([
      ["checkbox", "Deploy application to staging server", "done"],
      ["checkbox", "A", "todo"],
      ["ai", "Polish intro", "todo"],
    ]);
  });

  it("keeps the higher-confidence AI item on AI-vs-AI exact and fuzzy duplicates", () => {
    const { items, droppedAiDuplicates } = mergeItems([], [
      makeAi("Prepare quarterly budget review", { confidence: 0.65, evidenceQuote: "budget review q4" }),
      makeAi("Prepare the quarterly budget review", { confidence: 0.92, evidenceQuote: "q4 budget review" }),
      makeAi("Book flights", { confidence: 0.8, evidenceQuote: "book flights" }),
      makeAi("book flights!", { confidence: 0.75, evidenceQuote: "flights to book" }),
    ]);

    expect(droppedAiDuplicates).toBe(2);
    expect(items.map((i) => [i.title, i.confidence])).toEqual([
      ["Prepare the quarterly budget review", 0.92],
      ["Book flights", 0.8],
    ]);
  });
});
