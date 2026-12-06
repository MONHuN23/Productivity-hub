import { synthesizeDocuments as defaultSynthesize, type SynthesisSource } from "@/lib/ai/synthesize-documents";
import {
  fetchDocumentTexts,
  fetchProjectTasks,
  loadProject,
  loadUserSettings,
  type DocumentsSupabase,
} from "@/lib/documents/data";
import { errorResponse, formString, jsonResponse, logRouteError, readUploadedFiles, zodDetails } from "@/lib/documents/http";
import {
  ALLOWED_EXTENSIONS,
  MAX_SYNTHESIS_DOCUMENTS,
  SynthesisApplyPayloadSchema,
  SynthesisFormSchema,
  type SynthesisApplyResponse,
  type SynthesisResponse,
} from "@/lib/documents/schemas";
import { getTodayLocal } from "@/lib/domain/dates";
import { toDisplayTitle } from "@/lib/domain/markdown-parser";
import { decodeUtf8, extractPdf } from "@/lib/domain/text-pdf-parser";
import type { Database } from "@/types/database";

/**
 * M6.2 `mode=synthesis` branches of `/api/documents/analyze` and `/api/documents/apply`.
 * Called by `handleAnalyze` / `handleApply` after auth and multipart parsing, so both stay the
 * single entry point of their route. Same rules as the single-document path: user-JWT client
 * only (RLS), every query also filtered by `project_id`, analyze writes nothing, apply writes
 * only what the user approved.
 */

export interface SynthesisDeps {
  synthesizeDocuments?: typeof defaultSynthesize;
  now?: () => Date;
}

type TaskInsert = Database["public"]["Tables"]["tasks"]["Insert"];

/** Multi-line description: drop control characters except tab / newline. */
function cleanDescription(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim();
}

export async function handleSynthesisAnalyze(
  form: FormData,
  supabase: DocumentsSupabase,
  userId: string,
  deps: SynthesisDeps,
): Promise<Response> {
  const documentIds = [...new Set(form.getAll("document_ids").filter((value): value is string => typeof value === "string"))];
  const fields = SynthesisFormSchema.safeParse({
    project_id: formString(form, "project_id"),
    ai_disclosure_ack: formString(form, "ai_disclosure_ack"),
    document_ids: documentIds,
  });
  if (!fields.success) return errorResponse("invalid_request", undefined, zodDetails(fields.error));

  const uploads = await readUploadedFiles(form);
  if (!uploads.ok) return uploads.response;
  const total = documentIds.length + uploads.files.length;
  if (total < 1 || total > MAX_SYNTHESIS_DOCUMENTS) {
    return errorResponse("invalid_request", `Choose between 1 and ${MAX_SYNTHESIS_DOCUMENTS} documents to synthesize.`);
  }

  const projectId = fields.data.project_id;
  const project = await loadProject(supabase, projectId);
  if (project === null) return errorResponse("project_not_found");

  const stored = await fetchDocumentTexts(supabase, projectId, documentIds);
  if (stored.length !== documentIds.length) return errorResponse("document_not_found");

  const documents: SynthesisResponse["documents"] = [];
  const sources: SynthesisSource[] = [];
  for (const row of stored) {
    const fileType = ALLOWED_EXTENSIONS.find((type) => type === row.file_type) ?? "txt";
    documents.push({ id: row.id, filename: row.filename, file_type: fileType });
    sources.push({ filename: row.filename, text: row.raw_text });
  }
  for (const file of uploads.files) {
    // Parse errors throw `DocumentParseError` → 400 in the caller.
    const text = file.fileType === "pdf" ? (await extractPdf(file.bytes)).rawText : decodeUtf8(file.bytes);
    documents.push({ id: null, filename: file.filename, file_type: file.fileType });
    sources.push({ filename: file.filename, text });
  }

  const [tasks, settings] = await Promise.all([fetchProjectTasks(supabase, projectId), loadUserSettings(supabase, userId)]);
  const synthesize = deps.synthesizeDocuments ?? defaultSynthesize;
  const result = await synthesize({
    sources,
    tasks,
    currentDescription: project.description,
    today: getTodayLocal(settings.timezone, deps.now?.() ?? new Date()),
    timezone: settings.timezone,
    aiProvider: settings.aiProvider,
  });

  const response: SynthesisResponse = {
    status: "ready",
    documents,
    warnings: result.warnings.slice(0, 20),
    proposals: result.proposals,
    description: { current: project.description, proposed: result.proposedDescription },
    stats: result.stats,
  };
  return jsonResponse(response);
}

export async function handleSynthesisApply(json: unknown, supabase: DocumentsSupabase): Promise<Response> {
  const parsed = SynthesisApplyPayloadSchema.safeParse(json);
  if (!parsed.success) return errorResponse("invalid_request", undefined, zodDetails(parsed.error));
  const payload = parsed.data;

  const emptyTitle = payload.approved.findIndex((action) => toDisplayTitle(action.title) === "");
  if (emptyTitle >= 0) {
    return errorResponse("invalid_request", undefined, [{ path: `approved.${emptyTitle}.title`, message: "Title is empty." }]);
  }
  const nextDescription = payload.description === null ? null : cleanDescription(payload.description.next);
  if (nextDescription === "") {
    return errorResponse("invalid_request", undefined, [{ path: "description.next", message: "Description is empty." }]);
  }

  if ((await loadProject(supabase, payload.project_id)) === null) return errorResponse("project_not_found");

  // (1) Description first, guarded by the value the AI saw: if it changed meanwhile nothing is written.
  let descriptionUpdated = false;
  if (payload.description !== null && nextDescription !== null) {
    const expected = payload.description.expected;
    let query = supabase.from("projects").update({ description: nextDescription }).eq("id", payload.project_id);
    query = expected === null ? query.is("description", null) : query.eq("description", expected);
    const { data, error } = await query.select("id");
    if (error) {
      logRouteError("apply", error);
      return errorResponse("internal");
    }
    if (!data || data.length === 0) {
      return errorResponse("stale_proposal", "The project description changed since synthesis. Synthesize again before applying.");
    }
    descriptionUpdated = true;
  }

  // (2) New tasks: plain project tasks, not linked to any document (no snapshot exists for them).
  const results: SynthesisApplyResponse["results"] = [];
  let created = 0;
  if (payload.approved.length > 0) {
    const rows: TaskInsert[] = payload.approved.map((action) => ({
      project_id: payload.project_id,
      title: toDisplayTitle(action.title),
      status: action.status,
      priority: action.priority,
      due_date: action.due_date,
      milestone_label: action.milestone_label === null ? null : toDisplayTitle(action.milestone_label, 80) || null,
      completed_at: null,
      source_document_id: null,
      // Fingerprint/excerpt let a later single-document sync adopt the task instead of duplicating it.
      source_fingerprint: action.source_fingerprint,
      source_excerpt: action.source_excerpt,
      source_location: action.source_location,
      last_synced_status: null,
    }));
    const { data, error } = await supabase.from("tasks").insert(rows).select("id");
    const ok = !error && Array.isArray(data) && data.length === rows.length;
    if (!ok) logRouteError("apply", error ?? new Error("insert count mismatch"));
    for (const action of payload.approved) {
      results.push(ok ? { proposal_id: action.proposal_id, ok: true } : { proposal_id: action.proposal_id, ok: false, error_code: "db_error" });
    }
    if (ok) created = rows.length;
  }

  const response: SynthesisApplyResponse = {
    ok: results.every((result) => result.ok),
    applied: { created, description_updated: descriptionUpdated },
    results,
  };
  return jsonResponse(response);
}
