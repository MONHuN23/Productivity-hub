import {
  effectiveBaseHash,
  fetchProjectTasks,
  findDocumentByName,
  getAuthenticatedUserId,
  projectExists,
  toIsoTimestamp,
  type DocumentsSupabase,
} from "@/lib/documents/data";
import {
  errorResponse,
  formString,
  jsonResponse,
  logRouteError,
  readMultipart,
  readUploadedFile,
  zodDetails,
} from "@/lib/documents/http";
import {
  ApplyPayloadSchema,
  MAX_APPLY_PAYLOAD_CHARS,
  type ApplyPayload,
  type ApplyResponse,
  type ApplyResultError,
  type ApprovedAction,
} from "@/lib/documents/schemas";
import { handleSynthesisApply } from "@/lib/documents/synthesis-handler";
import { DocumentParseError, contentHash, toDisplayTitle } from "@/lib/domain/markdown-parser";
import { decodeUtf8, extractPdf } from "@/lib/domain/text-pdf-parser";
import type { Database } from "@/types/database";
import type { DocumentFileType, ReconcileTask, SyncStatus } from "@/types/sync";

/**
 * `POST /api/documents/apply` (design doc §6 apply semantics, §8.2, §12 T3/T8).
 *
 * The only route that writes. The client re-sends the file; the server recomputes the
 * hash and `raw_text` itself and rejects stale proposals (`409`). Every write runs on the
 * user-JWT client (RLS) and is also constrained by `project_id`; writes to existing tasks
 * add the optimistic `status = expected_status` guard (0 rows ⇒ `task_changed`, nothing
 * overwritten). No AI call, no delete. The document snapshot (`content_hash`, `raw_text`,
 * `last_synced_at`) is written only after every task write succeeded, so a failed run
 * keeps the old baseline and the UI re-analyses before trying again.
 */

export interface ApplyHandlerDeps {
  getSupabase: () => Promise<DocumentsSupabase>;
  now?: () => Date;
}

type TaskInsert = Database["public"]["Tables"]["tasks"]["Insert"];
type TaskUpdate = Database["public"]["Tables"]["tasks"]["Update"];

type ActionResult = ApplyResponse["results"][number];
type AppliedCounts = ApplyResponse["applied"];

/** Batch size for CREATE inserts (one statement each ⇒ all-or-nothing per batch). */
const INSERT_BATCH = 500;
/** Parallel single-row updates (keeps a 2 500-action apply well under a minute). */
const UPDATE_CONCURRENCY = 8;

function emptyCounts(): AppliedCounts {
  return { created: 0, completed: 0, updated: 0, conflicts_resolved: 0, detached: 0, archived: 0, baselines: 0 };
}

/** `completed_at` for a status change (§5): `now` entering `done`, `null` leaving it. */
function completedAtFor(status: SyncStatus, nowIso: string): string | null {
  return status === "done" ? nowIso : null;
}

/** Derives the stored `raw_text` from the re-sent bytes (§8.2; PDF bytes are never stored). */
async function deriveRawText(fileType: DocumentFileType, bytes: Uint8Array): Promise<string> {
  if (fileType === "pdf") return (await extractPdf(bytes)).rawText;
  return decodeUtf8(bytes);
}

async function runWithConcurrency<T>(items: readonly T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next]!;
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

type ExistingAction = Exclude<ApprovedAction, { kind: "CREATE" }>;

/** Builds the guarded update for one action on an existing task (§6 apply semantics). */
function buildUpdate(
  action: ExistingAction,
  documentId: string,
  nowIso: string,
): { values: TaskUpdate; counter: keyof AppliedCounts; requireLinked: boolean } {
  switch (action.kind) {
    case "COMPLETE":
      return {
        values: {
          status: "done",
          completed_at: nowIso,
          last_synced_status: "done",
          source_document_id: documentId,
          source_fingerprint: action.source_fingerprint,
          source_excerpt: action.source_excerpt,
          source_location: action.source_location,
        },
        counter: "completed",
        requireLinked: false,
      };
    case "UPDATE":
      return {
        values: {
          status: action.to_status,
          completed_at: completedAtFor(action.to_status, nowIso),
          last_synced_status: action.to_status,
          source_document_id: documentId,
          source_fingerprint: action.source_fingerprint,
          source_excerpt: action.source_excerpt,
          source_location: action.source_location,
        },
        counter: "updated",
        requireLinked: false,
      };
    case "CONFLICT": {
      const provenance: TaskUpdate = {
        last_synced_status: action.doc_status,
        source_document_id: documentId,
        source_fingerprint: action.source_fingerprint,
        source_excerpt: action.source_excerpt,
        source_location: action.source_location,
      };
      // keep_app acknowledges the document (next sync is T3 app-ahead) without touching status.
      const values: TaskUpdate =
        action.choice === "use_doc"
          ? { ...provenance, status: action.doc_status, completed_at: completedAtFor(action.doc_status, nowIso) }
          : provenance;
      return { values, counter: "conflicts_resolved", requireLinked: false };
    }
    case "MISSING_FROM_DOC":
      return action.choice === "archive"
        ? { values: { status: "archived" }, counter: "archived", requireLinked: true }
        : {
            values: {
              source_document_id: null,
              source_fingerprint: null,
              source_excerpt: null,
              source_location: null,
              last_synced_status: null,
            },
            counter: "detached",
            requireLinked: true,
          };
  }
}

export async function handleApply(request: Request, deps: ApplyHandlerDeps): Promise<Response> {
  try {
    const supabase = await deps.getSupabase();
    const userId = await getAuthenticatedUserId(supabase);
    if (userId === null) return errorResponse("unauthorized");

    const body = await readMultipart(request);
    if (!body.ok) return body.response;
    const { form } = body;

    // Payload first (cheap), then the file.
    const rawPayload = formString(form, "payload");
    if (rawPayload === undefined || rawPayload.length > MAX_APPLY_PAYLOAD_CHARS) {
      return errorResponse("invalid_request", "The approval payload is missing or too large.");
    }
    let json: unknown;
    try {
      json = JSON.parse(rawPayload);
    } catch {
      return errorResponse("invalid_request", "The approval payload is not valid JSON.");
    }
    // M6.2: a synthesis approval has no file and no document snapshot.
    if (typeof json === "object" && json !== null && (json as { mode?: unknown }).mode === "synthesis") {
      return await handleSynthesisApply(json, supabase);
    }
    const parsed = ApplyPayloadSchema.safeParse(json);
    if (!parsed.success) return errorResponse("invalid_request", undefined, zodDetails(parsed.error));
    const payload: ApplyPayload = parsed.data;
    // §9.2: titles are stored without control / bidi characters, so a title made only of
    // them is empty and rejected up front (before any write).
    const emptyTitle = payload.approved.findIndex((action) => action.kind === "CREATE" && toDisplayTitle(action.title) === "");
    if (emptyTitle >= 0) {
      return errorResponse("invalid_request", undefined, [{ path: `approved.${emptyTitle}.title`, message: "Title is empty." }]);
    }

    const upload = await readUploadedFile(form);
    if (!upload.ok) return upload.response;
    const { filename, fileType, bytes } = upload.file;

    // §8.2 / §12 T3: the server's own hash must equal what was analysed.
    const hash = contentHash(bytes);
    if (hash !== payload.content_hash) return errorResponse("stale_proposal");

    if (!(await projectExists(supabase, payload.project_id))) return errorResponse("project_not_found");

    const stored = await findDocumentByName(supabase, payload.project_id, filename);
    if (stored !== null && stored.file_type !== fileType) return errorResponse("stale_proposal");
    const baseHash = effectiveBaseHash(stored);
    if (baseHash !== payload.base_content_hash) return errorResponse("stale_proposal");

    const rawText = await deriveRawText(fileType, bytes);
    const nowIso = (deps.now?.() ?? new Date()).toISOString();

    // (1) New document → row with last_synced_at = NULL (a never-finished row is reused).
    let documentId: string;
    if (stored !== null) {
      documentId = stored.id;
    } else {
      const { data, error } = await supabase
        .from("project_documents")
        .insert({
          project_id: payload.project_id,
          filename,
          file_type: fileType,
          content_hash: hash,
          raw_text: rawText,
          last_summary: null,
          last_synced_at: null,
        })
        .select("id")
        .single();
      if (error || !data) {
        // A concurrent first apply created the same (project, filename) row meanwhile.
        if (error?.code === "23505") return errorResponse("stale_proposal");
        logRouteError("apply", error);
        return errorResponse("internal");
      }
      documentId = data.id;
    }

    // (2) Task writes.
    const tasks = await fetchProjectTasks(supabase, payload.project_id);
    const tasksById = new Map<string, ReconcileTask>(tasks.map((task) => [task.id, task]));
    const results: ActionResult[] = [];
    const applied = emptyCounts();
    const fail = (proposalId: string, code: ApplyResultError) => results.push({ proposal_id: proposalId, ok: false, error_code: code });

    const creates = payload.approved.filter((action): action is Extract<ApprovedAction, { kind: "CREATE" }> => action.kind === "CREATE");
    for (let start = 0; start < creates.length; start += INSERT_BATCH) {
      const batch = creates.slice(start, start + INSERT_BATCH);
      const rows: TaskInsert[] = batch.map((action) => ({
          project_id: payload.project_id,
          // §9.2: strip control / bidi characters from user-edited titles too.
          title: toDisplayTitle(action.title),
          status: action.status,
          priority: action.priority,
          due_date: action.due_date,
          milestone_label:
            action.milestone_label === null ? null : toDisplayTitle(action.milestone_label, 80) || null,
          completed_at: completedAtFor(action.status, nowIso),
          source_document_id: documentId,
          source_fingerprint: action.source_fingerprint,
          source_excerpt: action.source_excerpt,
          source_location: action.source_location,
          last_synced_status: action.status,
        }));
      const { data, error } = await supabase.from("tasks").insert(rows).select("id");
      const ok = !error && Array.isArray(data) && data.length === rows.length;
      if (!ok) logRouteError("apply", error ?? new Error("insert count mismatch"));
      for (const action of batch) {
        if (ok) results.push({ proposal_id: action.proposal_id, ok: true });
        else fail(action.proposal_id, "db_error");
      }
      if (ok) applied.created += rows.length;
    }

    const existing = payload.approved.filter((action): action is ExistingAction => action.kind !== "CREATE");
    await runWithConcurrency(existing, UPDATE_CONCURRENCY, async (action) => {
      const task = tasksById.get(action.task_id);
      const { values, counter, requireLinked } = buildUpdate(action, documentId, nowIso);
      // Server-side re-validation (§8.2): the task is in this project and belongs to this
      // document (or, for status/link actions, to no document yet).
      const linkedHere = task?.sourceDocumentId === documentId;
      if (!task || (requireLinked ? !linkedHere : !(linkedHere || task.sourceDocumentId === null))) {
        fail(action.proposal_id, "task_not_found");
        return;
      }
      if (task.status !== action.expected_status) {
        fail(action.proposal_id, "task_changed");
        return;
      }
      let query = supabase
        .from("tasks")
        .update(values)
        .eq("id", action.task_id)
        .eq("project_id", payload.project_id)
        .eq("status", action.expected_status);
      query = requireLinked
        ? query.eq("source_document_id", documentId)
        : task.sourceDocumentId === null
          ? query.is("source_document_id", null)
          : query.eq("source_document_id", documentId);
      const { data, error } = await query.select("id");
      if (error) {
        logRouteError("apply", error);
        fail(action.proposal_id, "db_error");
        return;
      }
      if (!data || data.length === 0) {
        fail(action.proposal_id, "task_changed");
        return;
      }
      results.push({ proposal_id: action.proposal_id, ok: true });
      applied[counter] += 1;
    });

    await runWithConcurrency(payload.baseline_updates, UPDATE_CONCURRENCY, async (update) => {
      const proposalId = `baseline:${update.task_id}`;
      const task = tasksById.get(update.task_id);
      if (!task || !(task.sourceDocumentId === documentId || task.sourceDocumentId === null)) {
        fail(proposalId, "task_not_found");
        return;
      }
      // Metadata only (§6): never touches status or title.
      let query = supabase
        .from("tasks")
        .update({
          last_synced_status: update.last_synced_status,
          source_document_id: documentId,
          source_fingerprint: update.source_fingerprint,
          source_excerpt: update.source_excerpt,
          source_location: update.source_location,
        })
        .eq("id", update.task_id)
        .eq("project_id", payload.project_id);
      query =
        task.sourceDocumentId === null ? query.is("source_document_id", null) : query.eq("source_document_id", documentId);
      const { data, error } = await query.select("id");
      if (error) {
        logRouteError("apply", error);
        fail(proposalId, "db_error");
        return;
      }
      if (!data || data.length === 0) {
        fail(proposalId, "task_changed");
        return;
      }
      results.push({ proposal_id: proposalId, ok: true });
      applied.baselines += 1;
    });

    // (3) Snapshot only after every write succeeded (§12 T8).
    const allOk = results.every((result) => result.ok);
    let lastSyncedAt: string | null = toIsoTimestamp(stored?.last_synced_at ?? null);
    let documentOk = false;
    if (allOk) {
      let query = supabase
        .from("project_documents")
        .update({
          content_hash: hash,
          raw_text: rawText,
          last_summary: payload.summary,
          last_synced_at: nowIso,
        })
        .eq("id", documentId)
        .eq("project_id", payload.project_id);
      // Optimistic: the stored baseline must still be the one this apply started from.
      if (stored !== null) query = query.eq("content_hash", stored.content_hash);
      const { data, error } = await query.select("last_synced_at");
      if (error) logRouteError("apply", error);
      if (!error && data && data.length === 1) {
        documentOk = true;
        lastSyncedAt = toIsoTimestamp(data[0]!.last_synced_at);
      }
    }

    const response: ApplyResponse = {
      ok: allOk && documentOk,
      document: { id: documentId, last_synced_at: lastSyncedAt },
      applied,
      results,
    };
    return jsonResponse(response);
  } catch (error) {
    if (error instanceof DocumentParseError) return errorResponse(error.code, error.message);
    logRouteError("apply", error);
    return errorResponse("internal");
  }
}
