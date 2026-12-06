import type { SupabaseClient } from "@supabase/supabase-js";

import { isValidTimeZone } from "@/lib/domain/dates";
import type { Database } from "@/types/database";
import type { ReconcileTask, TaskStatus } from "@/types/sync";

/**
 * Reads for the `/api/documents/*` routes. Every query runs on the caller's
 * user-JWT client, so Postgres RLS (`auth.uid() = user_id`) scopes it; no
 * service-role key exists anywhere. Callers pass the client in (tests use a fake).
 */

export type DocumentsSupabase = SupabaseClient<Database>;

/** Thrown when a read fails; the route maps it to `500 internal` without echoing details. */
export class DataAccessError extends Error {
  constructor(operation: string) {
    super(`Database read failed: ${operation}`);
    this.name = "DataAccessError";
  }
}

/** The signed-in user's id, or `null` (fails closed on any auth error or throw). */
export async function getAuthenticatedUserId(supabase: DocumentsSupabase): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

/** `true` if the project exists and RLS lets the caller see it. */
export async function projectExists(supabase: DocumentsSupabase, projectId: string): Promise<boolean> {
  const { data, error } = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (error) throw new DataAccessError("projects");
  return data !== null;
}

/** `{ description }` of a project visible under RLS, or `null` when it does not exist. */
export async function loadProject(
  supabase: DocumentsSupabase,
  projectId: string,
): Promise<{ description: string | null } | null> {
  const { data, error } = await supabase.from("projects").select("description").eq("id", projectId).maybeSingle();
  if (error) throw new DataAccessError("projects");
  return data;
}

export interface StoredDocumentText {
  id: string;
  filename: string;
  file_type: string;
  raw_text: string;
}

/** Stored snapshots of the given documents, only if they belong to `projectId` (RLS + filter). */
export async function fetchDocumentTexts(
  supabase: DocumentsSupabase,
  projectId: string,
  ids: readonly string[],
): Promise<StoredDocumentText[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("project_documents")
    .select("id, filename, file_type, raw_text")
    .eq("project_id", projectId)
    .in("id", [...ids]);
  if (error || !data) throw new DataAccessError("project_documents");
  return data;
}

export const TASK_COLUMNS =
  "id, title, status, milestone_label, created_at, source_document_id, source_fingerprint, source_excerpt, source_location, last_synced_status";

/** PostgREST returns at most 1000 rows per request on Supabase; page through all of them. */
export const TASK_PAGE_SIZE = 1000;
/** Hard stop (50 000 tasks) so a bug can never loop forever. */
const MAX_TASK_PAGES = 50;

interface TaskRow {
  id: string;
  title: string;
  status: string;
  milestone_label: string | null;
  created_at: string;
  source_document_id: string | null;
  source_fingerprint: string | null;
  source_excerpt: string | null;
  source_location: string | null;
  last_synced_status: string | null;
}

const TASK_STATUSES: readonly string[] = ["todo", "in_progress", "done", "archived"];

export function toReconcileTask(row: TaskRow): ReconcileTask {
  if (!TASK_STATUSES.includes(row.status)) throw new DataAccessError("tasks.status");
  return {
    id: row.id,
    title: row.title,
    status: row.status as TaskStatus,
    sourceDocumentId: row.source_document_id,
    sourceFingerprint: row.source_fingerprint,
    milestoneLabel: row.milestone_label,
    createdAt: row.created_at,
    lastSyncedStatus: row.last_synced_status,
    sourceExcerpt: row.source_excerpt,
    sourceLocation: row.source_location,
  };
}

/**
 * All tasks of one project (any status, any source document), in `(created_at, id)` order.
 * A truncated list would make the reconciler propose duplicate CREATEs, so this pages
 * until a short page arrives.
 */
export async function fetchProjectTasks(supabase: DocumentsSupabase, projectId: string): Promise<ReconcileTask[]> {
  const tasks: ReconcileTask[] = [];
  for (let page = 0; page < MAX_TASK_PAGES; page += 1) {
    const from = page * TASK_PAGE_SIZE;
    const { data, error } = await supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("project_id", projectId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + TASK_PAGE_SIZE - 1);
    if (error || !data) throw new DataAccessError("tasks");
    for (const row of data as TaskRow[]) tasks.push(toReconcileTask(row));
    if (data.length < TASK_PAGE_SIZE) return tasks;
  }
  throw new DataAccessError("tasks (too many pages)");
}

export interface UserSyncSettings {
  timezone: string;
  aiProvider: string | null;
}

/** `user_settings` row of the caller; missing row or unknown zone → `UTC`. */
export async function loadUserSettings(supabase: DocumentsSupabase, userId: string): Promise<UserSyncSettings> {
  const { data, error } = await supabase
    .from("user_settings")
    .select("timezone, ai_provider")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new DataAccessError("user_settings");
  const timezone = data?.timezone && isValidTimeZone(data.timezone) ? data.timezone : "UTC";
  return { timezone, aiProvider: data?.ai_provider ?? null };
}

export interface StoredDocument {
  id: string;
  project_id: string;
  filename: string;
  file_type: string;
  content_hash: string;
  last_summary: string | null;
  last_synced_at: string | null;
}

const DOCUMENT_COLUMNS = "id, project_id, filename, file_type, content_hash, last_summary, last_synced_at";

/** The `project_documents` row for `(project_id, filename)` (unique per user), or `null`. */
export async function findDocumentByName(
  supabase: DocumentsSupabase,
  projectId: string,
  filename: string,
): Promise<StoredDocument | null> {
  const { data, error } = await supabase
    .from("project_documents")
    .select(DOCUMENT_COLUMNS)
    .eq("project_id", projectId)
    .eq("filename", filename)
    .maybeSingle();
  if (error) throw new DataAccessError("project_documents");
  return data;
}

/**
 * The hash the client must have analysed against (§8.2 `base_content_hash`). A row whose
 * first apply never finished (`last_synced_at IS NULL`) counts as "no baseline", so a
 * new document whose first apply failed part-way can be re-analysed and applied again.
 */
export function effectiveBaseHash(document: Pick<StoredDocument, "content_hash" | "last_synced_at"> | null): string | null {
  return document !== null && document.last_synced_at !== null ? document.content_hash : null;
}

/** Normalises a Postgres `timestamptz` string to ISO-8601 UTC (`…Z`), or `null`. */
export function toIsoTimestamp(value: string | null): string | null {
  if (value === null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
