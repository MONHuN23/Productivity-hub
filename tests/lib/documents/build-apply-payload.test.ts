import { describe, expect, it } from "vitest";

import {
  DESCRIPTION_FIELD_KEY,
  buildApplyPayload,
  buildSynthesisApplyPayload,
  countSelectedProposals,
  createInitialReviewSelections,
  formatApplySummary,
  groupProposalsBySection,
  isSafetyUncheckedKind,
  type ProposalSelection,
} from "@/lib/documents/build-apply-payload";
import {
  ApplyPayloadSchema,
  SynthesisApplyPayloadSchema,
  type AnalyzeResponse,
  type SynthesisResponse,
  type ProposalWire,
} from "@/lib/documents/schemas";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const DOC_ID = "22222222-2222-4222-8222-222222222222";
const TASK_COMPLETE = "33333333-3333-4333-8333-333333333333";
const TASK_UPDATE = "44444444-4444-4444-8444-444444444444";
const TASK_CONFLICT = "55555555-5555-4555-8555-555555555555";
const TASK_MISSING = "66666666-6666-4666-8666-666666666666";
const TASK_CANDIDATE_1 = "77777777-7777-4777-8777-777777777777";
const TASK_CANDIDATE_2 = "88888888-8888-4888-8888-888888888888";
const TASK_BASELINE = "99999999-9999-4999-8999-999999999999";

const HASH_NEW = "a".repeat(64);
const HASH_BASE = "b".repeat(64);
const FP_1 = "1".repeat(64);
const FP_2 = "2".repeat(64);
const FP_3 = "3".repeat(64);
const FP_4 = "4".repeat(64);
const FP_5 = "5".repeat(64);
const FP_6 = "6".repeat(64);
const FP_BASE = "7".repeat(64);

function makeAllProposals(): ProposalWire[] {
  return [
    {
      kind: "CREATE",
      proposal_id: "p-create-1",
      confidence: 0.95,
      default_selected: true,
      origin: "deterministic",
      evidence_quote: "- [ ] Draft onboarding doc",
      source_location: "Line 4 · Phase 1",
      source_fingerprint: FP_1,
      match: null,
      title: "Draft onboarding doc",
      status: "todo",
      priority: "medium",
      due_date: "2026-12-15",
      milestone_label: "Phase 1",
    },
    {
      kind: "COMPLETE",
      proposal_id: "p-complete-1",
      confidence: 1,
      default_selected: true,
      origin: "deterministic",
      evidence_quote: "- [x] Set up CI",
      source_location: "Line 8",
      source_fingerprint: FP_2,
      match: { type: "exact", score: 1 },
      task_id: TASK_COMPLETE,
      task_title: "Set up CI",
      app_status: "todo",
      to_status: "done",
    },
    {
      kind: "UPDATE",
      proposal_id: "p-update-1",
      confidence: 0.9,
      default_selected: true,
      origin: "ai",
      evidence_quote: "API design is currently in progress",
      source_location: "Section 2",
      source_fingerprint: FP_3,
      match: { type: "fuzzy", score: 0.88 },
      task_id: TASK_UPDATE,
      task_title: "API design",
      app_status: "todo",
      to_status: "in_progress",
    },
    {
      kind: "CONFLICT",
      proposal_id: "p-conflict-1",
      confidence: 0.95,
      default_selected: false,
      origin: "deterministic",
      evidence_quote: "- [x] Ship beta",
      source_location: "Line 14",
      source_fingerprint: FP_4,
      match: { type: "exact", score: 1 },
      task_id: TASK_CONFLICT,
      task_title: "Ship beta",
      app_status: "in_progress",
      base_status: "todo",
      doc_status: "done",
    },
    {
      kind: "MISSING_FROM_DOC",
      proposal_id: "p-missing-1",
      confidence: 1,
      default_selected: false,
      origin: "deterministic",
      evidence_quote: "- [ ] Old checklist item",
      source_location: "Line 20",
      source_fingerprint: FP_5,
      match: null,
      task_id: TASK_MISSING,
      task_title: "Old checklist item",
      app_status: "todo",
    },
    {
      kind: "AMBIGUOUS",
      proposal_id: "p-ambiguous-1",
      confidence: 0.85,
      default_selected: false,
      origin: "deterministic",
      evidence_quote: "- [ ] Review tests",
      source_location: "Line 24",
      source_fingerprint: FP_6,
      match: null,
      title: "Review tests",
      status: "todo",
      priority: "low",
      due_date: null,
      milestone_label: null,
      candidates: [
        { task_id: TASK_CANDIDATE_1, task_title: "Review unit tests", score: 0.84 },
        { task_id: TASK_CANDIDATE_2, task_title: "Review API tests", score: 0.83 },
      ],
    },
  ];
}

function makeAnalysis(
  proposals: ProposalWire[] = makeAllProposals(),
): AnalyzeResponse {
  return {
    status: "ready",
    document: {
      id: DOC_ID,
      filename: "roadmap.md",
      file_type: "md",
      content_hash: HASH_NEW,
      base_content_hash: HASH_BASE,
      size_bytes: 1234,
      page_count: null,
      last_synced_at: "2026-12-01T10:00:00.000Z",
    },
    summary: "Added onboarding doc and completed CI setup.",
    ai_warning: null,
    warnings: [],
    proposals,
    baseline_updates: [
      {
        task_id: TASK_BASELINE,
        last_synced_status: "done",
        source_fingerprint: FP_BASE,
        source_excerpt: "- [x] Already synced task",
        source_location: "Line 2",
      },
    ],
    stats: {
      items_found: proposals.length + 1,
      ai_calls: 1,
      noop_in_sync: 1,
      noop_app_ahead: 0,
      noop_archived: 0,
      dropped_low_confidence: 0,
      dropped_unverified_quote: 0,
    },
  };
}

describe("createInitialReviewSelections (safety defaults)", () => {
  it("uses default_selected for CREATE/COMPLETE/UPDATE and forces unchecked for CONFLICT/MISSING_FROM_DOC/AMBIGUOUS", () => {
    const proposals = makeAllProposals();
    // Even if a crafted payload tried setting default_selected=true on safety-critical kinds,
    // the UI initializer must still force them unchecked.
    const tampered: ProposalWire[] = proposals.map((p) =>
      isSafetyUncheckedKind(p.kind) ? { ...p, default_selected: true } : p,
    );

    const selections = createInitialReviewSelections(tampered);

    expect(selections["p-create-1"]).toEqual({
      selected: true,
      title: "Draft onboarding doc",
      priority: "medium",
    });
    expect(selections["p-complete-1"]).toEqual({ selected: true });
    expect(selections["p-update-1"]).toEqual({ selected: true });

    expect(selections["p-conflict-1"]).toEqual({
      selected: false,
      conflictChoice: "keep_app",
    });
    expect(selections["p-missing-1"]).toEqual({
      selected: false,
      missingChoice: "keep_detached",
    });
    expect(selections["p-ambiguous-1"]).toEqual({
      selected: false,
      title: "Review tests",
      priority: "low",
    });
  });

  it("preserves default_selected=false for low-confidence CREATE/UPDATE proposals", () => {
    const proposals = makeAllProposals().map((p) =>
      p.proposal_id === "p-create-1" ? { ...p, default_selected: false } : p,
    );
    const selections = createInitialReviewSelections(proposals);
    expect(selections["p-create-1"]?.selected).toBe(false);
    expect(countSelectedProposals(proposals, selections)).toBe(2);
  });
});

describe("groupProposalsBySection", () => {
  it("groups proposals into the 6 ordered §8.1 sections and flags safety-critical sections", () => {
    const sections = groupProposalsBySection(makeAllProposals());
    expect(sections.map((s) => s.title)).toEqual([
      "New",
      "Completed",
      "Updated",
      "Conflicts",
      "Missing from Doc",
      "Ambiguities",
    ]);
    expect(sections.map((s) => s.safetyCritical)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
    for (const section of sections) {
      expect(section.proposals).toHaveLength(1);
    }
  });

  it("omits empty sections", () => {
    const onlyCreate = makeAllProposals().filter((p) => p.kind === "CREATE");
    const sections = groupProposalsBySection(onlyCreate);
    expect(sections).toHaveLength(1);
    expect(sections[0]?.title).toBe("New");
  });
});

describe("buildApplyPayload", () => {
  it("maps default selections and validates strictly with ApplyPayloadSchema", () => {
    const analysis = makeAnalysis();
    const selections = createInitialReviewSelections(analysis.proposals);

    const result = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Must pass ApplyPayloadSchema cleanly
    expect(ApplyPayloadSchema.safeParse(result.payload).success).toBe(true);

    expect(result.payload.project_id).toBe(PROJECT_ID);
    expect(result.payload.content_hash).toBe(HASH_NEW);
    expect(result.payload.base_content_hash).toBe(HASH_BASE);
    expect(result.payload.summary).toBe(analysis.summary);
    expect(result.payload.baseline_updates).toEqual(analysis.baseline_updates);

    // Only CREATE, COMPLETE, UPDATE were checked by default; CONFLICT/MISSING/AMBIGUOUS omitted.
    expect(result.payload.approved.map((a) => a.proposal_id)).toEqual([
      "p-create-1",
      "p-complete-1",
      "p-update-1",
    ]);
  });

  it("maps all 6 kinds when checked, including inline edits, conflict/missing choices, and AMBIGUOUS -> CREATE", () => {
    const analysis = makeAnalysis();
    const selections: Record<string, ProposalSelection> = {
      ...createInitialReviewSelections(analysis.proposals),
      "p-create-1": {
        selected: true,
        title: "  Write user onboarding guide  ",
        priority: "high",
      },
      "p-conflict-1": {
        selected: true,
        conflictChoice: "use_doc",
      },
      "p-missing-1": {
        selected: true,
        missingChoice: "archive",
      },
      "p-ambiguous-1": {
        selected: true,
        title: "Review end-to-end tests",
        priority: "high",
      },
    };

    const result = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(ApplyPayloadSchema.safeParse(result.payload).success).toBe(true);
    expect(result.payload.approved).toHaveLength(6);

    const [created, completed, updated, conflict, missing, ambiguousAsCreate] =
      result.payload.approved;

    expect(created).toEqual({
      kind: "CREATE",
      proposal_id: "p-create-1",
      title: "Write user onboarding guide",
      status: "todo",
      priority: "high",
      due_date: "2026-12-15",
      milestone_label: "Phase 1",
      source_fingerprint: FP_1,
      source_excerpt: "- [ ] Draft onboarding doc",
      source_location: "Line 4 · Phase 1",
    });

    expect(completed).toEqual({
      kind: "COMPLETE",
      proposal_id: "p-complete-1",
      task_id: TASK_COMPLETE,
      expected_status: "todo",
      source_fingerprint: FP_2,
      source_excerpt: "- [x] Set up CI",
      source_location: "Line 8",
    });

    expect(updated).toEqual({
      kind: "UPDATE",
      proposal_id: "p-update-1",
      task_id: TASK_UPDATE,
      expected_status: "todo",
      to_status: "in_progress",
      source_fingerprint: FP_3,
      source_excerpt: "API design is currently in progress",
      source_location: "Section 2",
    });

    expect(conflict).toEqual({
      kind: "CONFLICT",
      proposal_id: "p-conflict-1",
      task_id: TASK_CONFLICT,
      expected_status: "in_progress",
      choice: "use_doc",
      doc_status: "done",
      source_fingerprint: FP_4,
      source_excerpt: "- [x] Ship beta",
      source_location: "Line 14",
    });

    // MISSING_FROM_DOC must NOT include provenance fields
    expect(missing).toEqual({
      kind: "MISSING_FROM_DOC",
      proposal_id: "p-missing-1",
      task_id: TASK_MISSING,
      expected_status: "todo",
      choice: "archive",
    });
    expect(missing && "source_fingerprint" in missing).toBe(false);
    expect(missing && "source_excerpt" in missing).toBe(false);
    expect(missing && "source_location" in missing).toBe(false);

    // AMBIGUOUS checked -> plain CREATE action
    expect(ambiguousAsCreate).toEqual({
      kind: "CREATE",
      proposal_id: "p-ambiguous-1",
      title: "Review end-to-end tests",
      status: "todo",
      priority: "high",
      due_date: null,
      milestone_label: null,
      source_fingerprint: FP_6,
      source_excerpt: "- [ ] Review tests",
      source_location: "Line 24",
    });
  });

  it("supports keep_app conflict choice and keep_detached missing choice", () => {
    const analysis = makeAnalysis();
    const selections: Record<string, ProposalSelection> = {
      "p-conflict-1": { selected: true, conflictChoice: "keep_app" },
      "p-missing-1": { selected: true, missingChoice: "keep_detached" },
    };

    const result = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(ApplyPayloadSchema.safeParse(result.payload).success).toBe(true);
    expect(result.payload.approved).toHaveLength(2);
    expect(result.payload.approved[0]).toMatchObject({
      kind: "CONFLICT",
      choice: "keep_app",
      doc_status: "done",
    });
    expect(result.payload.approved[1]).toMatchObject({
      kind: "MISSING_FROM_DOC",
      choice: "keep_detached",
    });
  });

  it("allows applying 0 checked rows while forwarding baseline_updates verbatim", () => {
    const analysis = makeAnalysis();
    const result = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections: {},
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(ApplyPayloadSchema.safeParse(result.payload).success).toBe(true);
    expect(result.payload.approved).toEqual([]);
    expect(result.payload.baseline_updates).toEqual(analysis.baseline_updates);
  });

  it("returns fieldErrors when a checked CREATE or AMBIGUOUS has an empty or oversized title", () => {
    const analysis = makeAnalysis();
    const emoji300 = "😀".repeat(300); // 300 code points, 600 UTF-16 units — valid!
    const emoji301 = "😀".repeat(301); // 301 code points — invalid!

    const validEmojiResult = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections: {
        "p-create-1": { selected: true, title: emoji300, priority: "medium" },
      },
    });
    expect(validEmojiResult.ok).toBe(true);
    if (validEmojiResult.ok) {
      expect(ApplyPayloadSchema.safeParse(validEmojiResult.payload).success).toBe(true);
    }

    const invalidResult = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections: {
        "p-create-1": { selected: true, title: "   ", priority: "medium" },
        "p-ambiguous-1": { selected: true, title: emoji301, priority: "low" },
      },
    });

    expect(invalidResult.ok).toBe(false);
    if (invalidResult.ok) return;
    expect(invalidResult.fieldErrors["p-create-1"]).toBeTruthy();
    expect(invalidResult.fieldErrors["p-ambiguous-1"]).toBeTruthy();
  });

  it("rejects CONFLICT + use_doc on an archived task while allowing keep_app", () => {
    const proposals = makeAllProposals().map((p) =>
      p.kind === "CONFLICT" ? { ...p, app_status: "archived" as const } : p,
    );
    const analysis = makeAnalysis(proposals);

    const rejected = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections: {
        "p-conflict-1": { selected: true, conflictChoice: "use_doc" },
      },
    });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.fieldErrors["p-conflict-1"]).toContain("Archived");
    }

    const allowed = buildApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections: {
        "p-conflict-1": { selected: true, conflictChoice: "keep_app" },
      },
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(ApplyPayloadSchema.safeParse(allowed.payload).success).toBe(true);
    }
  });
});

describe("formatApplySummary", () => {
  it("formats mixed applied counts, baseline-only, and zero-change snapshots", () => {
    expect(
      formatApplySummary({
        created: 2,
        completed: 1,
        updated: 0,
        conflicts_resolved: 1,
        detached: 1,
        archived: 0,
        baselines: 3,
      }),
    ).toBe("Sync applied: 2 created, 1 completed, 1 conflict resolved, 1 detached.");

    expect(
      formatApplySummary({
        created: 0,
        completed: 0,
        updated: 0,
        conflicts_resolved: 2,
        detached: 0,
        archived: 1,
        baselines: 0,
      }),
    ).toBe("Sync applied: 2 conflicts resolved, 1 archived.");

    expect(
      formatApplySummary({
        created: 0,
        completed: 0,
        updated: 0,
        conflicts_resolved: 0,
        detached: 0,
        archived: 0,
        baselines: 4,
      }),
    ).toBe("Document synced and task baselines refreshed.");

    expect(
      formatApplySummary({
        created: 0,
        completed: 0,
        updated: 0,
        conflicts_resolved: 0,
        detached: 0,
        archived: 0,
        baselines: 0,
      }),
    ).toBe("Document snapshot saved with no task changes.");
  });
});

// ---------------------------------------------------------------------------
// M6.2 buildSynthesisApplyPayload
// ---------------------------------------------------------------------------

function synthesisAnalysis(current: string | null = "Old"): SynthesisResponse {
  return {
    status: "ready",
    documents: [{ id: DOC_ID, filename: "spec.md", file_type: "md" }],
    warnings: [],
    proposals: [
      {
        kind: "CREATE",
        proposal_id: "synth:a",
        confidence: 0.9,
        default_selected: true,
        origin: "ai",
        evidence_quote: "migrate the blog",
        source_location: "spec.md, line 3",
        source_fingerprint: "a".repeat(64),
        match: null,
        title: "Migrate the blog",
        status: "todo",
        priority: "medium",
        due_date: null,
        milestone_label: null,
      },
    ],
    description: { current, proposed: "New" },
    stats: { items_found: 1, ai_calls: 1, dropped_low_confidence: 0, dropped_unverified_quote: 0, dropped_existing: 0, dropped_done: 0 },
  };
}

describe("buildSynthesisApplyPayload", () => {
  it("sends checked tasks and no description unless it is ticked", () => {
    const analysis = synthesisAnalysis();
    const result = buildSynthesisApplyPayload({
      projectId: PROJECT_ID,
      analysis,
      selections: createInitialReviewSelections(analysis.proposals),
      description: { selected: false, text: "New" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(SynthesisApplyPayloadSchema.safeParse(result.payload).success).toBe(true);
    expect(result.payload.approved.map((action) => action.title)).toEqual(["Migrate the blog"]);
    expect(result.payload.description).toBeNull();
  });

  it("guards a ticked description with the value the AI saw", () => {
    const result = buildSynthesisApplyPayload({
      projectId: PROJECT_ID,
      analysis: synthesisAnalysis(null),
      selections: { "synth:a": { selected: false } },
      description: { selected: true, text: "  Edited  " },
    });
    expect(result.ok && result.payload.description).toEqual({ expected: null, next: "Edited" });
  });

  it("reports an empty ticked description and an empty selection", () => {
    const empty = buildSynthesisApplyPayload({
      projectId: PROJECT_ID,
      analysis: synthesisAnalysis(),
      selections: { "synth:a": { selected: false } },
      description: { selected: true, text: " " },
    });
    expect(!empty.ok && empty.fieldErrors[DESCRIPTION_FIELD_KEY]).toBeTruthy();
    const nothing = buildSynthesisApplyPayload({
      projectId: PROJECT_ID,
      analysis: synthesisAnalysis(),
      selections: { "synth:a": { selected: false } },
      description: { selected: false, text: "" },
    });
    expect(nothing.ok).toBe(false);
  });
});
