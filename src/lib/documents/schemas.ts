import { z } from "zod";

/**
 * Wire contract of the document-sync API routes (design doc
 * `docs/design/document-sync-design.md` §8). Pure Zod, no server imports, so the
 * M4.2 UI may import these schemas and their inferred types.
 *
 * Text caps count **Unicode code points**, not UTF-16 units (Zod's `.max()`).
 * The parsers cap `evidence` / titles in code points and Postgres `char_length`
 * counts code points too, so an emoji-heavy 500-code-point excerpt (up to 1000
 * UTF-16 units) must pass here. `.max(2 * n)` runs first as a cheap length bound.
 */

/** Number of Unicode code points in `value` (a surrogate pair counts once). */
export function countCodePoints(value: string): number {
  let count = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    // A high surrogate followed by a low surrogate is one code point.
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) index += 1;
    }
    count += 1;
  }
  return count;
}

/** A string of at most `max` code points (and at most `2 * max` UTF-16 units). */
function cpString(max: number) {
  return z
    .string()
    .max(max * 2)
    .refine((value) => countCodePoints(value) <= max, { message: `Must be at most ${max} characters.` });
}

/** Trimmed variant of `cpString`, optionally non-empty. */
function trimmedCpString(max: number, min = 0) {
  return z
    .string()
    .trim()
    .min(min)
    .max(max * 2)
    .refine((value) => countCodePoints(value) <= max, { message: `Must be at most ${max} characters.` });
}

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/** §1 `MAX_FILE_BYTES` (also the `raw_text` CHECK). */
export const MAX_UPLOAD_BYTES = 10_485_760;
/** Upper bound for the JSON `payload` form field of `/apply` (UTF-16 units). */
export const MAX_APPLY_PAYLOAD_CHARS = 12_000_000;
/**
 * Whole multipart request bound (file + payload + multipart overhead). Must not exceed
 * `experimental.proxyClientMaxBodySize` in `next.config.ts`, or the proxy would hand the
 * route a silently truncated body.
 */
export const MAX_REQUEST_BYTES = 24 * 1024 * 1024;
export const ALLOWED_EXTENSIONS = ["md", "txt", "pdf"] as const;
export const MAX_APPROVED_ACTIONS = 2500;
export const MAX_BASELINE_UPDATES = 2000;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export const ErrorCodeSchema = z.enum([
  "unauthorized",
  "invalid_request",
  "disclosure_required",
  "project_not_found",
  "document_not_found",
  "file_too_large",
  "unsupported_file_type",
  "invalid_encoding",
  "too_many_items",
  "pdf_unreadable",
  "pdf_too_many_pages",
  "ai_unavailable",
  "stale_proposal",
  "managed_block_malformed",
  "internal",
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({ code: ErrorCodeSchema, message: z.string().max(300), details: z.unknown().optional() }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export const Uuid = z.uuid();
export const Sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);
export const SyncStatusSchema = z.enum(["todo", "in_progress", "done"]);
export const TaskStatusSchema = z.enum(["todo", "in_progress", "done", "archived"]);
export const PrioritySchema = z.enum(["low", "medium", "high"]);
const Confidence = z.number().min(0).max(1);
const ProposalId = z.string().min(1).max(64);

const ProposalBase = z.object({
  proposal_id: ProposalId,
  confidence: Confidence,
  default_selected: z.boolean(),
  origin: z.enum(["deterministic", "ai"]),
  evidence_quote: cpString(500).nullable(),
  source_location: cpString(120).nullable(),
  source_fingerprint: Sha256Hex,
  match: z.object({ type: z.enum(["exact", "fuzzy"]), score: Confidence }).nullable(),
});
const ExistingTaskRef = z.object({ task_id: Uuid, task_title: cpString(300), app_status: TaskStatusSchema });
const NewTaskFields = z.object({
  title: cpString(300).pipe(z.string().min(1)),
  status: SyncStatusSchema,
  priority: PrioritySchema,
  due_date: z.iso.date().nullable(),
  milestone_label: cpString(80).nullable(),
});

const CreateProposalSchema = ProposalBase.extend({ kind: z.literal("CREATE"), ...NewTaskFields.shape });

export const ProposalSchema = z.discriminatedUnion("kind", [
  CreateProposalSchema,
  ProposalBase.extend({ kind: z.literal("COMPLETE"), ...ExistingTaskRef.shape, to_status: z.literal("done") }),
  ProposalBase.extend({ kind: z.literal("UPDATE"), ...ExistingTaskRef.shape, to_status: SyncStatusSchema }),
  ProposalBase.extend({
    kind: z.literal("CONFLICT"),
    ...ExistingTaskRef.shape,
    base_status: SyncStatusSchema.nullable(),
    doc_status: SyncStatusSchema,
  }),
  ProposalBase.extend({ kind: z.literal("MISSING_FROM_DOC"), ...ExistingTaskRef.shape }),
  ProposalBase.extend({
    kind: z.literal("AMBIGUOUS"),
    ...NewTaskFields.shape,
    candidates: z
      .array(z.object({ task_id: Uuid, task_title: cpString(300), score: Confidence }))
      .min(2)
      .max(5),
  }),
]);
export type ProposalWire = z.infer<typeof ProposalSchema>;

export const BaselineUpdateSchema = z.object({
  task_id: Uuid,
  last_synced_status: SyncStatusSchema,
  source_fingerprint: Sha256Hex,
  source_excerpt: cpString(500).nullable(),
  source_location: cpString(120).nullable(),
});

export const WarningSchema = z.object({
  code: z.enum(["ai_truncated", "low_text", "missing_suppressed", "skipped_empty_items", "unpatchable_checkbox"]),
  message: z.string().max(300),
});

// ---------------------------------------------------------------------------
// §8.1 POST /api/documents/analyze
// ---------------------------------------------------------------------------

/** Form fields other than `file` (checked separately by `readUploadedFile`). */
export const AnalyzeFormSchema = z.object({
  project_id: Uuid,
  ai_disclosure_ack: z.literal("true"),
  force: z.enum(["true", "false"]).default("false"),
});

export const AnalyzeResponseSchema = z.object({
  status: z.enum(["ready", "unchanged"]),
  document: z.object({
    id: Uuid.nullable(),
    filename: cpString(255).pipe(z.string().min(1)),
    file_type: z.enum(ALLOWED_EXTENSIONS),
    content_hash: Sha256Hex,
    base_content_hash: Sha256Hex.nullable(),
    size_bytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
    page_count: z.number().int().min(1).max(50).nullable(),
    last_synced_at: z.iso.datetime({ offset: true }).nullable(),
  }),
  summary: cpString(500).nullable(),
  ai_warning: z.string().max(300).nullable(),
  warnings: z.array(WarningSchema).max(20),
  proposals: z.array(ProposalSchema).max(MAX_APPROVED_ACTIONS),
  baseline_updates: z.array(BaselineUpdateSchema).max(MAX_BASELINE_UPDATES),
  stats: z.object({
    items_found: z.number().int(),
    ai_calls: z.union([z.literal(0), z.literal(1)]),
    noop_in_sync: z.number().int(),
    noop_app_ahead: z.number().int(),
    noop_archived: z.number().int(),
    dropped_low_confidence: z.number().int(),
    dropped_unverified_quote: z.number().int(),
  }),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

// ---------------------------------------------------------------------------
// §8.2 POST /api/documents/apply
// ---------------------------------------------------------------------------

const Provenance = z.object({
  source_fingerprint: Sha256Hex,
  source_excerpt: cpString(500).nullable(),
  source_location: cpString(120).nullable(),
});
const OnExisting = Provenance.extend({ proposal_id: ProposalId, task_id: Uuid, expected_status: TaskStatusSchema });

const CreateActionSchema = Provenance.extend({
  kind: z.literal("CREATE"),
  proposal_id: ProposalId,
  title: trimmedCpString(300, 1),
  status: SyncStatusSchema,
  priority: PrioritySchema,
  due_date: z.iso.date().nullable(),
  milestone_label: trimmedCpString(80).nullable(),
});

export const ApprovedActionSchema = z.discriminatedUnion("kind", [
  CreateActionSchema,
  OnExisting.extend({ kind: z.literal("COMPLETE") }),
  OnExisting.extend({ kind: z.literal("UPDATE"), to_status: SyncStatusSchema }),
  OnExisting.extend({
    kind: z.literal("CONFLICT"),
    choice: z.enum(["keep_app", "use_doc"]),
    doc_status: SyncStatusSchema,
  }),
  z.object({
    kind: z.literal("MISSING_FROM_DOC"),
    proposal_id: ProposalId,
    task_id: Uuid,
    expected_status: TaskStatusSchema,
    choice: z.enum(["keep_detached", "archive"]),
  }),
]);
export type ApprovedAction = z.infer<typeof ApprovedActionSchema>;

export const ApplyPayloadSchema = z
  .object({
    project_id: Uuid,
    content_hash: Sha256Hex,
    base_content_hash: Sha256Hex.nullable(),
    summary: trimmedCpString(500).nullable(),
    approved: z.array(ApprovedActionSchema).max(MAX_APPROVED_ACTIONS),
    baseline_updates: z.array(BaselineUpdateSchema).max(MAX_BASELINE_UPDATES),
  })
  .superRefine((payload, ctx) => {
    // One action per proposal and per task: a task touched twice would race its own guard.
    const proposalIds = new Set<string>();
    const taskIds = new Set<string>();
    payload.approved.forEach((action, index) => {
      if (proposalIds.has(action.proposal_id)) {
        ctx.addIssue({ code: "custom", path: ["approved", index, "proposal_id"], message: "Duplicate proposal_id." });
      }
      proposalIds.add(action.proposal_id);
      if (action.kind === "CREATE") return;
      if (taskIds.has(action.task_id)) {
        ctx.addIssue({ code: "custom", path: ["approved", index, "task_id"], message: "Task appears more than once." });
      }
      taskIds.add(action.task_id);
      // §6 T1: an archived task is never resurrected by a document.
      const changesStatus =
        action.kind === "COMPLETE" || action.kind === "UPDATE" || (action.kind === "CONFLICT" && action.choice === "use_doc");
      if (changesStatus && action.expected_status === "archived") {
        ctx.addIssue({
          code: "custom",
          path: ["approved", index, "expected_status"],
          message: "Archived tasks cannot be changed by a document.",
        });
      }
    });
    payload.baseline_updates.forEach((update, index) => {
      if (taskIds.has(update.task_id)) {
        ctx.addIssue({ code: "custom", path: ["baseline_updates", index, "task_id"], message: "Task appears more than once." });
      }
      taskIds.add(update.task_id);
    });
  });
export type ApplyPayload = z.infer<typeof ApplyPayloadSchema>;

export const ApplyResultErrorSchema = z.enum(["task_changed", "task_not_found", "db_error"]);
export type ApplyResultError = z.infer<typeof ApplyResultErrorSchema>;

export const ApplyResponseSchema = z.object({
  ok: z.boolean(),
  document: z.object({ id: Uuid, last_synced_at: z.iso.datetime({ offset: true }).nullable() }).nullable(),
  applied: z.object({
    created: z.number().int(),
    completed: z.number().int(),
    updated: z.number().int(),
    conflicts_resolved: z.number().int(),
    detached: z.number().int(),
    archived: z.number().int(),
    baselines: z.number().int(),
  }),
  results: z.array(
    z.object({
      proposal_id: z.string(),
      ok: z.boolean(),
      error_code: ApplyResultErrorSchema.optional(),
    }),
  ),
});
export type ApplyResponse = z.infer<typeof ApplyResponseSchema>;

// ---------------------------------------------------------------------------
// M6.2 multi-document synthesis (`mode=synthesis` on /analyze and /apply)
// ---------------------------------------------------------------------------

/** Stored documents + new uploads read in one synthesis pass. */
export const MAX_SYNTHESIS_DOCUMENTS = 5;
/** Same as `MAX_AI_TASKS` (kept local so this file stays free of server imports). */
export const MAX_SYNTHESIS_TASKS = 100;
/** `projects.description` CHECK (`char_length <= 2000`). */
export const MAX_PROJECT_DESCRIPTION_CHARS = 2000;

/** Form fields of a synthesis `/analyze` call other than the repeated `file` entries. */
export const SynthesisFormSchema = z.object({
  project_id: Uuid,
  ai_disclosure_ack: z.literal("true"),
  document_ids: z.array(Uuid).max(MAX_SYNTHESIS_DOCUMENTS),
});

const OpenStatusSchema = z.enum(["todo", "in_progress"]);

export const SynthesisResponseSchema = z.object({
  status: z.literal("ready"),
  documents: z
    .array(
      z.object({
        id: Uuid.nullable(),
        filename: cpString(255).pipe(z.string().min(1)),
        file_type: z.enum(ALLOWED_EXTENSIONS),
      }),
    )
    .min(1)
    .max(MAX_SYNTHESIS_DOCUMENTS),
  warnings: z.array(WarningSchema).max(20),
  /** Open tasks only, none matching an existing project task. */
  proposals: z.array(CreateProposalSchema.extend({ status: OpenStatusSchema })).max(MAX_SYNTHESIS_TASKS),
  description: z.object({
    /** The value the AI saw; `/apply` only writes while the column still holds it. */
    current: cpString(MAX_PROJECT_DESCRIPTION_CHARS).nullable(),
    proposed: cpString(MAX_PROJECT_DESCRIPTION_CHARS).nullable(),
  }),
  stats: z.object({
    items_found: z.number().int(),
    ai_calls: z.union([z.literal(0), z.literal(1)]),
    dropped_low_confidence: z.number().int(),
    dropped_unverified_quote: z.number().int(),
    dropped_existing: z.number().int(),
    dropped_done: z.number().int(),
  }),
});
export type SynthesisResponse = z.infer<typeof SynthesisResponseSchema>;

export const SynthesisApplyPayloadSchema = z
  .object({
    mode: z.literal("synthesis"),
    project_id: Uuid,
    approved: z.array(CreateActionSchema.extend({ status: OpenStatusSchema })).max(MAX_SYNTHESIS_TASKS),
    description: z
      .object({
        expected: cpString(MAX_PROJECT_DESCRIPTION_CHARS).nullable(),
        next: trimmedCpString(MAX_PROJECT_DESCRIPTION_CHARS, 1),
      })
      .nullable(),
  })
  .superRefine((payload, ctx) => {
    if (payload.approved.length === 0 && payload.description === null) {
      ctx.addIssue({ code: "custom", path: ["approved"], message: "Nothing was approved." });
    }
    const ids = new Set<string>();
    payload.approved.forEach((action, index) => {
      if (ids.has(action.proposal_id)) {
        ctx.addIssue({ code: "custom", path: ["approved", index, "proposal_id"], message: "Duplicate proposal_id." });
      }
      ids.add(action.proposal_id);
    });
  });
export type SynthesisApplyPayload = z.infer<typeof SynthesisApplyPayloadSchema>;

export const SynthesisApplyResponseSchema = z.object({
  ok: z.boolean(),
  applied: z.object({ created: z.number().int(), description_updated: z.boolean() }),
  results: ApplyResponseSchema.shape.results,
});
export type SynthesisApplyResponse = z.infer<typeof SynthesisApplyResponseSchema>;

// ---------------------------------------------------------------------------
// §8.3 GET /api/documents/[id]/export
// ---------------------------------------------------------------------------

export const ExportParamsSchema = z.object({ id: Uuid });
