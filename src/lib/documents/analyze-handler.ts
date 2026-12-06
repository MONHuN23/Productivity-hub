import { AiUnavailableError, analyzeDocument as defaultAnalyzeDocument } from "@/lib/ai/analyze-document";
import {
  effectiveBaseHash,
  fetchProjectTasks,
  findDocumentByName,
  getAuthenticatedUserId,
  loadUserSettings,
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
import { AnalyzeFormSchema, type AnalyzeResponse } from "@/lib/documents/schemas";
import { handleSynthesisAnalyze, type SynthesisDeps } from "@/lib/documents/synthesis-handler";
import { getTodayLocal } from "@/lib/domain/dates";
import { DocumentParseError } from "@/lib/domain/markdown-parser";

/**
 * `POST /api/documents/analyze` (design doc §8.1).
 *
 * auth → multipart + disclosure + file checks → project visible under RLS → stored row by
 * `(project_id, filename)` → `analyzeDocument` (Stage 0 unchanged short-circuit, parse, one
 * AI call, reconcile). Reads only: this handler never inserts, updates or deletes anything.
 */

export interface AnalyzeHandlerDeps {
  /** The per-request user-JWT client (`createServerSupabaseClient`). */
  getSupabase: () => Promise<DocumentsSupabase>;
  analyzeDocument?: typeof defaultAnalyzeDocument;
  /** M6.2 `mode=synthesis` seam. */
  synthesizeDocuments?: SynthesisDeps["synthesizeDocuments"];
  now?: () => Date;
}

export async function handleAnalyze(request: Request, deps: AnalyzeHandlerDeps): Promise<Response> {
  try {
    const supabase = await deps.getSupabase();
    const userId = await getAuthenticatedUserId(supabase);
    if (userId === null) return errorResponse("unauthorized");

    const body = await readMultipart(request);
    if (!body.ok) return body.response;
    const { form } = body;

    if (formString(form, "ai_disclosure_ack") !== "true") return errorResponse("disclosure_required");
    if (formString(form, "mode") === "synthesis") {
      return await handleSynthesisAnalyze(form, supabase, userId, {
        synthesizeDocuments: deps.synthesizeDocuments,
        now: deps.now,
      });
    }
    const fields = AnalyzeFormSchema.safeParse({
      project_id: formString(form, "project_id"),
      ai_disclosure_ack: formString(form, "ai_disclosure_ack"),
      force: formString(form, "force"),
    });
    if (!fields.success) return errorResponse("invalid_request", undefined, zodDetails(fields.error));

    const upload = await readUploadedFile(form);
    if (!upload.ok) return upload.response;
    const { filename, fileType, bytes } = upload.file;
    const projectId = fields.data.project_id;

    if (!(await projectExists(supabase, projectId))) return errorResponse("project_not_found");

    const stored = await findDocumentByName(supabase, projectId, filename);
    const [tasks, settings] = await Promise.all([
      fetchProjectTasks(supabase, projectId),
      loadUserSettings(supabase, userId),
    ]);
    const now = deps.now?.() ?? new Date();
    const analyze = deps.analyzeDocument ?? defaultAnalyzeDocument;

    const result = await analyze({
      fileType,
      bytes,
      existing:
        stored === null ? null : { id: stored.id, contentHash: stored.content_hash, lastSyncedAt: stored.last_synced_at },
      force: fields.data.force === "true",
      tasks,
      today: getTodayLocal(settings.timezone, now),
      timezone: settings.timezone,
      aiProvider: settings.aiProvider,
    });

    const document: AnalyzeResponse["document"] = {
      id: stored?.id ?? null,
      filename,
      file_type: fileType,
      content_hash: result.contentHash,
      base_content_hash: effectiveBaseHash(stored),
      size_bytes: bytes.length,
      page_count: result.status === "ready" ? result.pageCount : null,
      last_synced_at: toIsoTimestamp(stored?.last_synced_at ?? null),
    };

    if (result.status === "unchanged") {
      const response: AnalyzeResponse = {
        status: "unchanged",
        document,
        summary: stored?.last_summary ?? null,
        ai_warning: null,
        warnings: [],
        proposals: [],
        baseline_updates: [],
        stats: result.stats,
      };
      return jsonResponse(response);
    }

    // Log-safe reason enum only; never the SDK error or document text.
    if (result.aiFailure !== null) console.warn(`[api/documents/analyze] ai degraded: ${result.aiFailure}`);

    const response: AnalyzeResponse = {
      status: "ready",
      document,
      summary: result.summary,
      ai_warning: result.aiWarning,
      warnings: result.warnings,
      proposals: result.proposals,
      baseline_updates: result.baselineUpdates,
      stats: result.stats,
    };
    return jsonResponse(response);
  } catch (error) {
    if (error instanceof DocumentParseError) return errorResponse(error.code, error.message);
    if (error instanceof AiUnavailableError) {
      console.warn(`[api/documents/analyze] ai unavailable: ${error.reason}`);
      return errorResponse("ai_unavailable", error.message);
    }
    logRouteError("analyze", error);
    return errorResponse("internal");
  }
}
