import {
  fetchProjectTasks,
  getAuthenticatedUserId,
  loadUserSettings,
  toIsoTimestamp,
  type DocumentsSupabase,
} from "@/lib/documents/data";
import {
  NO_STORE_HEADERS,
  attachmentDisposition,
  errorResponse,
  filenameStem,
  logRouteError,
  zodDetails,
} from "@/lib/documents/http";
import { ExportParamsSchema } from "@/lib/documents/schemas";
import { parseMarkdown } from "@/lib/domain/markdown-parser";
import { ManagedBlockMalformedError, buildProgressSummary, exportMarkdown } from "@/lib/domain/markdown-patcher";
import { matchItems } from "@/lib/domain/reconciler";

/**
 * `GET /api/documents/[id]/export` (design doc §4.2 D, §8.3).
 *
 * `.md` → the stored last-synced snapshot patched by `exportMarkdown` (`<stem>.updated.md`,
 * `X-Synced-At`). `.txt` / `.pdf` → Markdown Progress Summary (`<stem>.progress.md`, no
 * document prose). Read-only: nothing is written, and no original file is ever touched.
 */

export interface ExportHandlerDeps {
  getSupabase: () => Promise<DocumentsSupabase>;
  now?: () => Date;
}

interface ExportDocumentRow {
  id: string;
  project_id: string;
  filename: string;
  file_type: string;
  raw_text: string;
  last_synced_at: string | null;
}

export async function handleExport(params: { id?: unknown }, deps: ExportHandlerDeps): Promise<Response> {
  try {
    const supabase = await deps.getSupabase();
    const userId = await getAuthenticatedUserId(supabase);
    if (userId === null) return errorResponse("unauthorized");

    const parsed = ExportParamsSchema.safeParse(params);
    if (!parsed.success) return errorResponse("invalid_request", undefined, zodDetails(parsed.error));

    const { data, error } = await supabase
      .from("project_documents")
      .select("id, project_id, filename, file_type, raw_text, last_synced_at")
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (error) {
      logRouteError("export", error);
      return errorResponse("internal");
    }
    if (data === null) return errorResponse("document_not_found");
    const document: ExportDocumentRow = data;

    const tasks = await fetchProjectTasks(supabase, document.project_id);
    const syncedAt = toIsoTimestamp(document.last_synced_at);
    const headers: Record<string, string> = {
      ...NO_STORE_HEADERS,
      "Content-Type": "text/markdown; charset=utf-8",
    };
    if (syncedAt !== null) headers["X-Synced-At"] = syncedAt;

    if (document.file_type === "md") {
      const { items } = parseMarkdown(document.raw_text);
      const { matches } = matchItems(items, tasks, document.id);
      let content: string;
      try {
        content = exportMarkdown({ raw: document.raw_text, documentId: document.id, items, tasks, matches });
      } catch (patchError) {
        if (patchError instanceof ManagedBlockMalformedError) return errorResponse("managed_block_malformed");
        // §4.2 C: PatchIntegrityError (or anything else) → 500 with no body, never a best-effort patch.
        logRouteError("export", patchError);
        return new Response(null, { status: 500, headers: NO_STORE_HEADERS });
      }
      headers["Content-Disposition"] = attachmentDisposition(`${filenameStem(document.filename)}.updated.md`);
      return new Response(content, { status: 200, headers });
    }

    const { timezone } = await loadUserSettings(supabase, userId);
    const content = buildProgressSummary({
      filename: document.filename,
      documentId: document.id,
      tasks,
      timeZone: timezone,
      generatedAt: deps.now?.() ?? new Date(),
      lastSyncedAt: syncedAt === null ? null : new Date(syncedAt),
    });
    headers["Content-Disposition"] = attachmentDisposition(`${filenameStem(document.filename)}.progress.md`);
    return new Response(content, { status: 200, headers });
  } catch (error) {
    logRouteError("export", error);
    return errorResponse("internal");
  }
}
