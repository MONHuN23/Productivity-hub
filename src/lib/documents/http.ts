import type { ZodError } from "zod";

import {
  ALLOWED_EXTENSIONS,
  MAX_REQUEST_BYTES,
  MAX_UPLOAD_BYTES,
  countCodePoints,
  type ApiError,
  type ErrorCode,
} from "@/lib/documents/schemas";
import type { DocumentFileType } from "@/types/sync";

/**
 * Shared HTTP plumbing for the `/api/documents/*` Route Handlers (design doc §8).
 * No Next.js imports (plain `Request` / `Response`), so the handlers stay testable offline.
 */

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  unauthorized: 401,
  invalid_request: 400,
  disclosure_required: 400,
  project_not_found: 404,
  document_not_found: 404,
  file_too_large: 400,
  unsupported_file_type: 400,
  invalid_encoding: 400,
  too_many_items: 400,
  pdf_unreadable: 400,
  pdf_too_many_pages: 400,
  ai_unavailable: 503,
  stale_proposal: 409,
  managed_block_malformed: 409,
  internal: 500,
};

/** Fixed, plain-English messages. Never echo document text, SDK errors or stack traces. */
export const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  unauthorized: "Please sign in again.",
  invalid_request: "The request is not valid.",
  disclosure_required: "Please confirm the AI privacy notice before uploading.",
  project_not_found: "This project was not found.",
  document_not_found: "This document was not found.",
  file_too_large: "This file is larger than 10 MB.",
  unsupported_file_type: "Only .md, .txt and .pdf files are supported.",
  invalid_encoding: "This file is not valid UTF-8 text.",
  too_many_items: "This document has too many checkbox items.",
  pdf_unreadable: "This PDF could not be read.",
  pdf_too_many_pages: "This PDF has more than 50 pages.",
  ai_unavailable: "AI analysis is unavailable right now. Try again later.",
  stale_proposal: "This document changed since it was analysed. Analyse it again before applying.",
  managed_block_malformed:
    "The ProductivityHub sync block in this document is damaged (missing, duplicated, or out-of-order markers).",
  internal: "Something went wrong on our side. Please try again.",
};

export function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...NO_STORE_HEADERS, ...extraHeaders } });
}

export function errorResponse(code: ErrorCode, message?: string, details?: unknown): Response {
  const body: ApiError = { error: { code, message: (message ?? DEFAULT_MESSAGES[code]).slice(0, 300) } };
  if (details !== undefined) body.error.details = details;
  return jsonResponse(body, STATUS_BY_CODE[code]);
}

export function statusForCode(code: ErrorCode): number {
  return STATUS_BY_CODE[code];
}

/** Zod issues reduced to paths and messages (no input values are echoed back). */
export function zodDetails(error: ZodError): { path: string; message: string }[] {
  return error.issues.slice(0, 20).map((issue) => ({ path: issue.path.join("."), message: issue.message }));
}

/** Logs a failure by error class name only (no message: it could carry document text or keys). */
export function logRouteError(route: string, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  console.error(`[api/documents/${route}] ${name}`);
}

// ---------------------------------------------------------------------------
// Multipart body
// ---------------------------------------------------------------------------

export type FormResult = { ok: true; form: FormData } | { ok: false; response: Response };

/**
 * Reads a multipart body. Rejects a declared `Content-Length` above `MAX_REQUEST_BYTES`
 * before buffering anything, and any body that is not valid `multipart/form-data`.
 */
export async function readMultipart(request: Request): Promise<FormResult> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
    return { ok: false, response: errorResponse("file_too_large") };
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return { ok: false, response: errorResponse("invalid_request", "Send the file as multipart/form-data.") };
  }
  try {
    return { ok: true, form: await request.formData() };
  } catch {
    return { ok: false, response: errorResponse("invalid_request", "The upload could not be read.") };
  }
}

export interface UploadedFile {
  filename: string;
  fileType: DocumentFileType;
  bytes: Uint8Array;
}

export type UploadResult = { ok: true; file: UploadedFile } | { ok: false; response: Response };

// Control characters and path separators are never part of a real file name; rejecting them
// keeps the stored name (and the export `Content-Disposition`) free of header/path tricks.
const UNSAFE_FILENAME = /[\u0000-\u001F\u007F/\\]/;

/** §8.1 `file` field rules: name 1–255 chars, `.md` / `.txt` / `.pdf`, 1 byte … 10 MB. */
export async function readUploadedFile(form: FormData): Promise<UploadResult> {
  return readUploadEntry(form.get("file"));
}

/** Every `file` entry (synthesis mode), each checked like `readUploadedFile`; may be empty. */
export async function readUploadedFiles(form: FormData): Promise<{ ok: true; files: UploadedFile[] } | { ok: false; response: Response }> {
  const files: UploadedFile[] = [];
  for (const entry of form.getAll("file")) {
    const result = await readUploadEntry(entry);
    if (!result.ok) return result;
    files.push(result.file);
  }
  return { ok: true, files };
}

async function readUploadEntry(entry: FormDataEntryValue | null): Promise<UploadResult> {
  if (entry === null || typeof entry === "string") {
    return { ok: false, response: errorResponse("invalid_request", "Choose a file to upload.") };
  }
  const filename = entry.name;
  const length = countCodePoints(filename);
  if (length < 1 || length > 255 || UNSAFE_FILENAME.test(filename) || filename.trim() !== filename) {
    return { ok: false, response: errorResponse("invalid_request", "The file name is not valid.") };
  }
  const dot = filename.lastIndexOf(".");
  const extension = dot >= 0 ? filename.slice(dot + 1).toLowerCase() : "";
  const fileType = ALLOWED_EXTENSIONS.find((allowed) => allowed === extension);
  if (fileType === undefined) return { ok: false, response: errorResponse("unsupported_file_type") };
  if (entry.size > MAX_UPLOAD_BYTES) return { ok: false, response: errorResponse("file_too_large") };
  if (entry.size === 0) return { ok: false, response: errorResponse("invalid_request", "This file is empty.") };

  const bytes = new Uint8Array(await entry.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, response: errorResponse("file_too_large") };
  if (bytes.length === 0) return { ok: false, response: errorResponse("invalid_request", "This file is empty.") };
  return { ok: true, file: { filename, fileType, bytes } };
}

/** A single string form field, or `undefined` when absent / a file. */
export function formString(form: FormData, name: string): string | undefined {
  const value = form.get(name);
  return typeof value === "string" ? value : undefined;
}

// ---------------------------------------------------------------------------
// Export download headers
// ---------------------------------------------------------------------------

/** `name.ext` → `name` (keeps names without a dot; never empty). */
export function filenameStem(filename: string): string {
  const dot = filename.lastIndexOf(".");
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  return stem === "" ? "document" : stem;
}

/** RFC 5987 / 6266 `Content-Disposition: attachment` with an ASCII fallback and a UTF-8 `filename*`. */
export function attachmentDisposition(filename: string): string {
  const ascii = filename.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^[ .]+/, "") || "download.md";
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
