import {
  ALLOWED_EXTENSIONS,
  ApiErrorSchema,
  MAX_UPLOAD_BYTES,
  countCodePoints,
  type ApplyResultError,
  type ErrorCode,
} from "@/lib/documents/schemas";

export type DocumentFileTypeValue = (typeof ALLOWED_EXTENSIONS)[number];

export interface ProjectDocumentRecord {
  readonly id: string;
  readonly project_id: string;
  readonly filename: string;
  readonly file_type: DocumentFileTypeValue;
  readonly last_synced_at: string | null;
  readonly last_summary: string | null;
  readonly updated_at: string;
}

export const AI_DISCLOSURE_STORAGE_KEY = "phub.ai_disclosure_ack.v1";

const UNSAFE_FILENAME_CHARS = /[\u0000-\u001F\u007F/\\]/;

/**
 * Plain-English copy for every API `ErrorCode` defined in §8 (`ErrorCodeSchema`).
 * Never leaks raw server/SDK/database strings to the UI.
 */
export const DOCUMENT_ERROR_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  unauthorized: "Your session expired. Sign in again and retry.",
  invalid_request:
    "The request could not be processed. Check your file and try again.",
  disclosure_required:
    "Confirm the AI privacy notice before analyzing a document.",
  project_not_found:
    "This project could not be found. Reload the page and try again.",
  document_not_found:
    "This synced document could not be found. Refresh the list and try again.",
  file_too_large:
    "This file is larger than 10 MB. Choose a smaller file (large files over ~4.5 MB may also fail on the free host).",
  unsupported_file_type: "Only .md, .txt, and .pdf files are supported.",
  invalid_encoding:
    "This file is not valid UTF-8 text. Save it as UTF-8 and upload it again.",
  too_many_items:
    "This document has too many items to sync in one pass (max 2,000).",
  pdf_unreadable:
    "This PDF could not be read. Make sure it is not encrypted or damaged.",
  pdf_too_many_pages:
    "This PDF has more than 50 pages. Split it into smaller parts and try again.",
  ai_unavailable:
    "AI analysis is unavailable right now. Please try again in a moment.",
  stale_proposal:
    "This document changed since it was analyzed. Analyze it again before applying.",
  managed_block_malformed:
    "The ProductivityHub sync block in this Markdown file has damaged markers. Fix the markers, re-sync, and export again.",
  internal: "Something went wrong on our side. Please try again.",
};

/** Plain-English copy for per-row `ApplyResponse.results[].error_code` values. */
export const APPLY_RESULT_ERROR_MESSAGES: Readonly<
  Record<ApplyResultError, string>
> = {
  task_changed:
    "This task changed in the app while you were reviewing. Re-analyze the document before applying again.",
  task_not_found:
    "This task was deleted or moved out of this project. Re-analyze the document before applying again.",
  db_error:
    "Could not save this change right now. Re-analyze the document and try again.",
};

export function mapDocumentErrorCode(code: ErrorCode): string {
  return DOCUMENT_ERROR_MESSAGES[code];
}

export function mapApplyResultError(code: ApplyResultError): string {
  return APPLY_RESULT_ERROR_MESSAGES[code];
}

export type FileValidationResult =
  | { readonly ok: true; readonly fileType: DocumentFileTypeValue }
  | {
      readonly ok: false;
      readonly code: ErrorCode;
      readonly message: string;
    };

/**
 * Client-side preflight validation matching server upload rules in
 * `src/lib/documents/http.ts` (`readUploadedFile`).
 */
export function validateSelectedDocumentFile(file: {
  readonly name: string;
  readonly size: number;
}): FileValidationResult {
  const filename = file.name;
  const length = countCodePoints(filename);
  if (
    length < 1 ||
    length > 255 ||
    UNSAFE_FILENAME_CHARS.test(filename) ||
    filename.trim() !== filename
  ) {
    return {
      ok: false,
      code: "invalid_request",
      message:
        "This file name is not supported. Rename it without path characters or leading/trailing spaces.",
    };
  }

  const dot = filename.lastIndexOf(".");
  const ext = dot >= 0 ? filename.slice(dot + 1).toLowerCase() : "";
  const fileType = ALLOWED_EXTENSIONS.find((allowed) => allowed === ext);
  if (!fileType) {
    return {
      ok: false,
      code: "unsupported_file_type",
      message: mapDocumentErrorCode("unsupported_file_type"),
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      code: "invalid_request",
      message: "This file is empty. Choose a file with content to sync.",
    };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "file_too_large",
      message: mapDocumentErrorCode("file_too_large"),
    };
  }

  return { ok: true, fileType };
}

export interface MappedDocumentApiError {
  readonly kind: "error" | "offline";
  readonly code: ErrorCode | "network" | "payload_too_large";
  readonly message: string;
}

/**
 * Maps an HTTP error response from `/api/documents/{analyze,apply,[id]/export}`
 * into safe, plain-English UI copy.
 */
export async function parseDocumentApiError(
  response: Pick<Response, "status" | "json">,
  context: "analyze" | "apply" | "export",
): Promise<MappedDocumentApiError> {
  try {
    const body: unknown = await response.json();
    const parsed = ApiErrorSchema.safeParse(body);
    if (parsed.success) {
      return {
        kind: "error",
        code: parsed.data.error.code,
        message: mapDocumentErrorCode(parsed.data.error.code),
      };
    }
  } catch {
    // Non-JSON or empty body (e.g., 413 from host proxy or 500 PatchIntegrityError)
  }

  if (response.status === 413) {
    return {
      kind: "error",
      code: "payload_too_large",
      message:
        "This upload was rejected as too large by the host. Large files (over ~4.5 MB) may fail on the free host.",
    };
  }

  if (response.status === 401) {
    return {
      kind: "error",
      code: "unauthorized",
      message: mapDocumentErrorCode("unauthorized"),
    };
  }

  if (response.status === 404) {
    const code: ErrorCode =
      context === "export" ? "document_not_found" : "project_not_found";
    return { kind: "error", code, message: mapDocumentErrorCode(code) };
  }

  if (response.status === 409) {
    const code: ErrorCode =
      context === "export" ? "managed_block_malformed" : "stale_proposal";
    return { kind: "error", code, message: mapDocumentErrorCode(code) };
  }

  if (response.status === 503) {
    return {
      kind: "error",
      code: "ai_unavailable",
      message: mapDocumentErrorCode("ai_unavailable"),
    };
  }

  if (context === "export" && response.status >= 500) {
    return {
      kind: "error",
      code: "internal",
      message:
        "Export stopped to keep your Markdown file safe. Re-sync the document or check its formatting and try again.",
    };
  }

  return {
    kind: "error",
    code: "internal",
    message: mapDocumentErrorCode("internal"),
  };
}

/**
 * Classifies thrown fetch/Supabase client errors as offline vs generic error
 * without exposing raw internal error messages.
 */
export function mapDocumentNetworkError(
  error: unknown,
  isOnline = true,
  fallbackMessage = "Could not complete the document request. Please try again.",
): MappedDocumentApiError {
  const message =
    error instanceof Error ? error.message.toLowerCase() : "";
  const looksOffline =
    !isOnline ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("load failed") ||
    message.includes("offline");

  if (looksOffline) {
    return {
      kind: "offline",
      code: "network",
      message:
        "You appear to be offline or the connection was interrupted. Reconnect to the internet and try again.",
    };
  }

  return {
    kind: "error",
    code: "internal",
    message: fallbackMessage,
  };
}

/**
 * Extracts the download filename from an HTTP `Content-Disposition` header,
 * preferring RFC 5987 `filename*` (UTF-8 percent-encoded) over ASCII `filename`.
 */
export function parseContentDispositionFilename(
  header: string | null,
  fallback: string,
): string {
  const sanitize = (raw: string): string => {
    const cleaned = raw
      .replace(/[\u0000-\u001F\u007F/\\]/g, "_")
      .trim();
    return cleaned.length > 0 ? cleaned : fallback;
  };

  if (!header) return sanitize(fallback);

  const starMatch = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(
    header,
  );
  if (starMatch?.[1]) {
    const rawValue = starMatch[1].trim().replace(/^"(.*)"$/, "$1");
    try {
      return sanitize(decodeURIComponent(rawValue));
    } catch {
      return sanitize(rawValue);
    }
  }

  const quotedMatch = /filename\s*=\s*"([^"\r\n]+)"/i.exec(header);
  if (quotedMatch?.[1]) {
    return sanitize(quotedMatch[1]);
  }

  const unquotedMatch = /filename\s*=\s*([^;\r\n]+)/i.exec(header);
  if (unquotedMatch?.[1]) {
    return sanitize(unquotedMatch[1]);
  }

  return sanitize(fallback);
}

/** Normalizes a raw `project_documents` Supabase row into a typed record. */
export function normalizeProjectDocumentRecord(row: {
  readonly id: string;
  readonly project_id: string;
  readonly filename: string;
  readonly file_type: string;
  readonly last_synced_at: string | null;
  readonly last_summary: string | null;
  readonly updated_at: string;
}): ProjectDocumentRecord {
  const fileType: DocumentFileTypeValue =
    row.file_type === "pdf" || row.file_type === "txt" ? row.file_type : "md";

  return {
    id: row.id,
    project_id: row.project_id,
    filename: row.filename,
    file_type: fileType,
    last_synced_at: row.last_synced_at,
    last_summary: row.last_summary,
    updated_at: row.updated_at,
  };
}

/** Formats a byte count into a short human-readable string (e.g. `142 KB`, `2.4 MB`). */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Formats an ISO timestamp (e.g. `last_synced_at` or `X-Synced-At`) in the user's timezone. */
export function formatSyncedAtDisplay(
  isoTimestamp: string | null,
  timeZone?: string,
): string {
  if (!isoTimestamp) return "Sync not finished";
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return "Unknown sync time";

  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      ...(timeZone ? { timeZone } : {}),
    }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(parsed);
  }
}

/** Plain-English label for task statuses shown in the diff review modal. */
export function formatSyncTaskStatusLabel(
  status: "todo" | "in_progress" | "done" | "archived",
): string {
  switch (status) {
    case "todo":
      return "To do";
    case "in_progress":
      return "In progress";
    case "done":
      return "Done";
    case "archived":
      return "Archived";
  }
}
