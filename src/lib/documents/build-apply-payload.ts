import {
  ApplyPayloadSchema,
  MAX_PROJECT_DESCRIPTION_CHARS,
  SynthesisApplyPayloadSchema,
  countCodePoints,
  type SynthesisApplyPayload,
  type SynthesisResponse,
  type AnalyzeResponse,
  type ApplyPayload,
  type ApplyResponse,
  type ApprovedAction,
  type ProposalWire,
} from "@/lib/documents/schemas";

export type TaskPriorityValue = "low" | "medium" | "high";
export type ConflictChoice = "keep_app" | "use_doc";
export type MissingChoice = "keep_detached" | "archive";

export interface ProposalSelection {
  readonly selected: boolean;
  /** Editable inline on CREATE and AMBIGUOUS proposals. */
  readonly title?: string;
  /** Editable inline on CREATE and AMBIGUOUS proposals. */
  readonly priority?: TaskPriorityValue;
  /** Choice on CONFLICT proposals. */
  readonly conflictChoice?: ConflictChoice;
  /** Choice on MISSING_FROM_DOC proposals. */
  readonly missingChoice?: MissingChoice;
}

export type ReviewSelections = Readonly<Record<string, ProposalSelection>>;

export type ProposalSectionKey =
  | "new"
  | "completed"
  | "updated"
  | "conflicts"
  | "missing"
  | "ambiguous";

export interface ProposalSectionGroup {
  readonly key: ProposalSectionKey;
  readonly title: string;
  readonly description: string;
  readonly proposals: readonly ProposalWire[];
  /** True for sections where bulk "Select all" is intentionally omitted for safety. */
  readonly safetyCritical: boolean;
}

export const PROPOSAL_TITLE_MAX_CODE_POINTS = 300;

/**
 * Safety invariant (§6, §8.1, §9): CONFLICT, MISSING_FROM_DOC, and AMBIGUOUS
 * proposals must ALWAYS start unchecked in the review UI.
 */
export function isSafetyUncheckedKind(kind: ProposalWire["kind"]): boolean {
  return (
    kind === "CONFLICT" ||
    kind === "MISSING_FROM_DOC" ||
    kind === "AMBIGUOUS"
  );
}

/**
 * Builds the initial per-proposal review state from an `/api/documents/analyze`
 * proposal list. Respects `default_selected` verbatim for safe proposals and
 * enforces unchecked defaults for CONFLICT, MISSING_FROM_DOC, and AMBIGUOUS.
 */
export function createInitialReviewSelections(
  proposals: readonly ProposalWire[],
): Record<string, ProposalSelection> {
  const selections: Record<string, ProposalSelection> = {};

  for (const proposal of proposals) {
    const selected = isSafetyUncheckedKind(proposal.kind)
      ? false
      : proposal.default_selected;

    switch (proposal.kind) {
      case "CREATE":
      case "AMBIGUOUS":
        selections[proposal.proposal_id] = {
          selected,
          title: proposal.title,
          priority: proposal.priority,
        };
        break;
      case "CONFLICT":
        selections[proposal.proposal_id] = {
          selected: false,
          conflictChoice: "keep_app",
        };
        break;
      case "MISSING_FROM_DOC":
        selections[proposal.proposal_id] = {
          selected: false,
          missingChoice: "keep_detached",
        };
        break;
      case "COMPLETE":
      case "UPDATE":
        selections[proposal.proposal_id] = { selected };
        break;
    }
  }

  return selections;
}

/**
 * Groups proposals into the 6 ordered §8.1 UI review sections.
 * Empty sections are excluded from the returned list.
 */
export function groupProposalsBySection(
  proposals: readonly ProposalWire[],
): ProposalSectionGroup[] {
  const buckets: Record<ProposalSectionKey, ProposalWire[]> = {
    new: [],
    completed: [],
    updated: [],
    conflicts: [],
    missing: [],
    ambiguous: [],
  };

  for (const proposal of proposals) {
    switch (proposal.kind) {
      case "CREATE":
        buckets.new.push(proposal);
        break;
      case "COMPLETE":
        buckets.completed.push(proposal);
        break;
      case "UPDATE":
        buckets.updated.push(proposal);
        break;
      case "CONFLICT":
        buckets.conflicts.push(proposal);
        break;
      case "MISSING_FROM_DOC":
        buckets.missing.push(proposal);
        break;
      case "AMBIGUOUS":
        buckets.ambiguous.push(proposal);
        break;
    }
  }

  const definitions: readonly Omit<ProposalSectionGroup, "proposals">[] = [
    {
      key: "new",
      title: "New",
      description: "Tasks found in the document that are not in this project yet.",
      safetyCritical: false,
    },
    {
      key: "completed",
      title: "Completed",
      description: "Existing project tasks marked done in the document.",
      safetyCritical: false,
    },
    {
      key: "updated",
      title: "Updated",
      description: "Existing project tasks whose status changed in the document.",
      safetyCritical: false,
    },
    {
      key: "conflicts",
      title: "Conflicts",
      description:
        "Both the app and the document changed since the last sync. Unchecked by default — choose Keep App or Use Doc for each item you want to resolve.",
      safetyCritical: true,
    },
    {
      key: "missing",
      title: "Missing from Doc",
      description:
        "Tasks previously linked to this document were not found in the new upload. Unchecked by default — choose Keep Detached or Archive.",
      safetyCritical: true,
    },
    {
      key: "ambiguous",
      title: "Ambiguities",
      description:
        "Items closely matched multiple existing tasks. Unchecked by default — check an item only if you want to create it as a new task.",
      safetyCritical: true,
    },
  ];

  return definitions
    .map((def) => ({
      ...def,
      proposals: buckets[def.key],
    }))
    .filter((group) => group.proposals.length > 0);
}

/** Counts how many proposals are currently checked for apply. */
export function countSelectedProposals(
  proposals: readonly ProposalWire[],
  selections: ReviewSelections,
): number {
  let count = 0;
  for (const proposal of proposals) {
    if (selections[proposal.proposal_id]?.selected) {
      count += 1;
    }
  }
  return count;
}

export type BuildApplyPayloadResult =
  | { readonly ok: true; readonly payload: ApplyPayload }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fieldErrors: Readonly<Record<string, string>>;
    };

/**
 * Pure mapper from an `AnalyzeResponse` and user review selections to a
 * schema-validated `ApplyPayload` for `POST /api/documents/apply`.
 *
 * Unchecked proposals are omitted; `baseline_updates` are forwarded verbatim.
 */
export function buildApplyPayload(params: {
  readonly projectId: string;
  readonly analysis: AnalyzeResponse;
  readonly selections: ReviewSelections;
}): BuildApplyPayloadResult {
  const { projectId, analysis, selections } = params;
  const approved: ApprovedAction[] = [];
  const fieldErrors: Record<string, string> = {};

  for (const proposal of analysis.proposals) {
    const selection = selections[proposal.proposal_id];
    if (!selection?.selected) continue;

    switch (proposal.kind) {
      case "CREATE":
      case "AMBIGUOUS": {
        const create = toCreateAction(proposal, selection);
        if (typeof create === "string") {
          fieldErrors[proposal.proposal_id] = create;
          continue;
        }
        approved.push(create);
        break;
      }

      case "COMPLETE":
        approved.push({
          kind: "COMPLETE",
          proposal_id: proposal.proposal_id,
          task_id: proposal.task_id,
          expected_status: proposal.app_status,
          source_fingerprint: proposal.source_fingerprint,
          source_excerpt: proposal.evidence_quote,
          source_location: proposal.source_location,
        });
        break;

      case "UPDATE":
        approved.push({
          kind: "UPDATE",
          proposal_id: proposal.proposal_id,
          task_id: proposal.task_id,
          expected_status: proposal.app_status,
          to_status: proposal.to_status,
          source_fingerprint: proposal.source_fingerprint,
          source_excerpt: proposal.evidence_quote,
          source_location: proposal.source_location,
        });
        break;

      case "CONFLICT": {
        const choice: ConflictChoice = selection.conflictChoice ?? "keep_app";
        if (choice === "use_doc" && proposal.app_status === "archived") {
          fieldErrors[proposal.proposal_id] =
            "Archived tasks cannot be changed by a document. Choose Keep App or uncheck this item.";
          continue;
        }
        approved.push({
          kind: "CONFLICT",
          proposal_id: proposal.proposal_id,
          task_id: proposal.task_id,
          expected_status: proposal.app_status,
          choice,
          doc_status: proposal.doc_status,
          source_fingerprint: proposal.source_fingerprint,
          source_excerpt: proposal.evidence_quote,
          source_location: proposal.source_location,
        });
        break;
      }

      case "MISSING_FROM_DOC":
        approved.push({
          kind: "MISSING_FROM_DOC",
          proposal_id: proposal.proposal_id,
          task_id: proposal.task_id,
          expected_status: proposal.app_status,
          choice: selection.missingChoice ?? "keep_detached",
        });
        break;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: "Fix the highlighted items before applying.",
      fieldErrors,
    };
  }

  const candidate = {
    project_id: projectId,
    content_hash: analysis.document.content_hash,
    base_content_hash: analysis.document.base_content_hash,
    summary: analysis.summary === null ? null : analysis.summary.trim(),
    approved,
    baseline_updates: analysis.baseline_updates,
  };

  const parsed = ApplyPayloadSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "The selected sync changes could not be validated. Re-analyze the document and try again.",
      fieldErrors: {},
    };
  }

  return { ok: true, payload: parsed.data };
}

type CreateAction = Extract<ApprovedAction, { kind: "CREATE" }>;

/** The CREATE action for a selected new-task proposal, or a field error message. */
function toCreateAction(
  proposal: Extract<ProposalWire, { kind: "CREATE" | "AMBIGUOUS" }>,
  selection: ProposalSelection,
): CreateAction | string {
  const trimmedTitle = (selection.title ?? proposal.title).trim();
  if (trimmedTitle.length === 0) return "Enter a task title before applying.";
  if (countCodePoints(trimmedTitle) > PROPOSAL_TITLE_MAX_CODE_POINTS) {
    return `Task title must be ${PROPOSAL_TITLE_MAX_CODE_POINTS} characters or fewer.`;
  }
  return {
    kind: "CREATE",
    proposal_id: proposal.proposal_id,
    title: trimmedTitle,
    status: proposal.status,
    priority: selection.priority ?? proposal.priority,
    due_date: proposal.due_date,
    milestone_label: proposal.milestone_label === null ? null : proposal.milestone_label.trim(),
    source_fingerprint: proposal.source_fingerprint,
    source_excerpt: proposal.evidence_quote,
    source_location: proposal.source_location,
  };
}

export type BuildSynthesisPayloadResult =
  | { readonly ok: true; readonly payload: SynthesisApplyPayload }
  | { readonly ok: false; readonly fieldErrors: Readonly<Record<string, string>>; readonly message: string };

/** Key for the description field in `fieldErrors`. */
export const DESCRIPTION_FIELD_KEY = "description";

/**
 * M6.2: turns the synthesis review state into the `/apply` payload. Only checked tasks are
 * sent; the description is sent only when the user ticked it (`expected` = what the AI saw).
 */
export function buildSynthesisApplyPayload(params: {
  readonly projectId: string;
  readonly analysis: SynthesisResponse;
  readonly selections: ReviewSelections;
  readonly description: { readonly selected: boolean; readonly text: string };
}): BuildSynthesisPayloadResult {
  const { projectId, analysis, selections, description } = params;
  const approved: SynthesisApplyPayload["approved"] = [];
  const fieldErrors: Record<string, string> = {};

  for (const proposal of analysis.proposals) {
    const selection = selections[proposal.proposal_id];
    if (!selection?.selected) continue;
    const create = toCreateAction(proposal, selection);
    if (typeof create === "string") fieldErrors[proposal.proposal_id] = create;
    else approved.push({ ...create, status: proposal.status });
  }

  let descriptionUpdate: SynthesisApplyPayload["description"] = null;
  if (description.selected) {
    const next = description.text.trim();
    if (next.length === 0) fieldErrors[DESCRIPTION_FIELD_KEY] = "Enter a description or untick it.";
    else if (countCodePoints(next) > MAX_PROJECT_DESCRIPTION_CHARS) {
      fieldErrors[DESCRIPTION_FIELD_KEY] = `The description must be ${MAX_PROJECT_DESCRIPTION_CHARS} characters or fewer.`;
    } else descriptionUpdate = { expected: analysis.description.current, next };
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors, message: "Fix the highlighted items before applying." };
  }
  if (approved.length === 0 && descriptionUpdate === null) {
    return { ok: false, fieldErrors, message: "Select at least one task or the description to apply." };
  }
  const parsed = SynthesisApplyPayloadSchema.safeParse({
    mode: "synthesis",
    project_id: projectId,
    approved,
    description: descriptionUpdate,
  });
  if (!parsed.success) return { ok: false, fieldErrors, message: "The selection could not be prepared. Please try again." };
  return { ok: true, payload: parsed.data };
}

/** Builds a concise, human-readable summary sentence for a completed apply response. */
export function formatApplySummary(applied: ApplyResponse["applied"]): string {
  const parts: string[] = [];
  if (applied.created > 0) parts.push(`${applied.created} created`);
  if (applied.completed > 0) parts.push(`${applied.completed} completed`);
  if (applied.updated > 0) parts.push(`${applied.updated} updated`);
  if (applied.conflicts_resolved > 0) {
    parts.push(
      `${applied.conflicts_resolved} ${
        applied.conflicts_resolved === 1 ? "conflict resolved" : "conflicts resolved"
      }`,
    );
  }
  if (applied.detached > 0) parts.push(`${applied.detached} detached`);
  if (applied.archived > 0) parts.push(`${applied.archived} archived`);

  if (parts.length === 0) {
    return applied.baselines > 0
      ? "Document synced and task baselines refreshed."
      : "Document snapshot saved with no task changes.";
  }

  return `Sync applied: ${parts.join(", ")}.`;
}
