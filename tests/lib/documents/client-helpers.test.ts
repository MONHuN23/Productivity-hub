import { describe, expect, it } from "vitest";

import {
  APPLY_RESULT_ERROR_MESSAGES,
  DOCUMENT_ERROR_MESSAGES,
  formatFileSize,
  formatSyncTaskStatusLabel,
  formatSyncedAtDisplay,
  mapApplyResultError,
  mapDocumentErrorCode,
  mapDocumentNetworkError,
  normalizeProjectDocumentRecord,
  parseContentDispositionFilename,
  parseDocumentApiError,
  validateSelectedDocumentFile,
} from "@/lib/documents/client-helpers";
import { attachmentDisposition } from "@/lib/documents/http";
import {
  ApplyResultErrorSchema,
  ErrorCodeSchema,
  MAX_UPLOAD_BYTES,
} from "@/lib/documents/schemas";

describe("error message maps (exhaustive coverage)", () => {
  it("maps every ErrorCode in ErrorCodeSchema to short plain-English copy", () => {
    for (const code of ErrorCodeSchema.options) {
      const message = mapDocumentErrorCode(code);
      expect(DOCUMENT_ERROR_MESSAGES[code]).toBe(message);
      expect(message.length).toBeGreaterThan(10);
      expect(message.length).toBeLessThan(200);
      expect(message).not.toContain(code);
    }
  });

  it("maps every ApplyResultError to plain-English copy", () => {
    for (const code of ApplyResultErrorSchema.options) {
      const message = mapApplyResultError(code);
      expect(APPLY_RESULT_ERROR_MESSAGES[code]).toBe(message);
      expect(message.length).toBeGreaterThan(10);
    }
  });
});

describe("validateSelectedDocumentFile", () => {
  it("accepts .md, .txt, and .pdf files up to 10 MB (case-insensitive)", () => {
    expect(
      validateSelectedDocumentFile({ name: "plan.md", size: 1 }),
    ).toEqual({ ok: true, fileType: "md" });
    expect(
      validateSelectedDocumentFile({ name: "NOTES.TXT", size: 512 }),
    ).toEqual({ ok: true, fileType: "txt" });
    expect(
      validateSelectedDocumentFile({
        name: "spec.PDF",
        size: MAX_UPLOAD_BYTES,
      }),
    ).toEqual({ ok: true, fileType: "pdf" });
  });

  it("rejects files larger than 10 MB with file_too_large", () => {
    const result = validateSelectedDocumentFile({
      name: "huge.pdf",
      size: MAX_UPLOAD_BYTES + 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("file_too_large");
      expect(result.message).toContain("10 MB");
    }
  });

  it("rejects empty files, unsupported extensions, and unsafe filenames", () => {
    expect(validateSelectedDocumentFile({ name: "empty.md", size: 0 })).toMatchObject({
      ok: false,
      code: "invalid_request",
    });
    expect(
      validateSelectedDocumentFile({ name: "sheet.docx", size: 100 }),
    ).toMatchObject({
      ok: false,
      code: "unsupported_file_type",
    });
    expect(
      validateSelectedDocumentFile({ name: "../evil.md", size: 100 }),
    ).toMatchObject({
      ok: false,
      code: "invalid_request",
    });
    expect(
      validateSelectedDocumentFile({ name: " leading.md", size: 100 }),
    ).toMatchObject({
      ok: false,
      code: "invalid_request",
    });
    expect(
      validateSelectedDocumentFile({ name: `${"a".repeat(253)}.md`, size: 100 }),
    ).toMatchObject({
      ok: false,
      code: "invalid_request",
    });
  });
});

describe("parseDocumentApiError", () => {
  it("maps structured ApiError JSON bodies via ErrorCode", async () => {
    const response = {
      status: 409,
      json: async () => ({
        error: { code: "stale_proposal", message: "raw server message" },
      }),
    };
    const mapped = await parseDocumentApiError(response, "apply");
    expect(mapped).toEqual({
      kind: "error",
      code: "stale_proposal",
      message: mapDocumentErrorCode("stale_proposal"),
    });
  });

  it("handles 413 host body limit (Vercel Hobby) with a clear hint", async () => {
    const response = {
      status: 413,
      json: async () => {
        throw new Error("not json");
      },
    };
    const mapped = await parseDocumentApiError(response, "analyze");
    expect(mapped.code).toBe("payload_too_large");
    expect(mapped.message).toContain("free host");
  });

  it("handles empty 500 response on export safely (PatchIntegrityError)", async () => {
    const response = {
      status: 500,
      json: async () => {
        throw new Error("empty body");
      },
    };
    const mapped = await parseDocumentApiError(response, "export");
    expect(mapped.code).toBe("internal");
    expect(mapped.message).toContain("Markdown file safe");
  });

  it("falls back cleanly by HTTP status when body is not ApiError JSON", async () => {
    const nonJson = (status: number) => ({
      status,
      json: async () => ({ unexpected: true }),
    });
    expect((await parseDocumentApiError(nonJson(401), "analyze")).code).toBe("unauthorized");
    expect((await parseDocumentApiError(nonJson(404), "export")).code).toBe("document_not_found");
    expect((await parseDocumentApiError(nonJson(404), "analyze")).code).toBe("project_not_found");
    expect((await parseDocumentApiError(nonJson(409), "export")).code).toBe("managed_block_malformed");
    expect((await parseDocumentApiError(nonJson(409), "apply")).code).toBe("stale_proposal");
    expect((await parseDocumentApiError(nonJson(503), "analyze")).code).toBe("ai_unavailable");
  });
});

describe("mapDocumentNetworkError", () => {
  it("classifies offline and fetch network errors as offline", () => {
    expect(mapDocumentNetworkError(new Error("boom"), false).kind).toBe("offline");
    expect(
      mapDocumentNetworkError(new TypeError("Failed to fetch"), true).kind,
    ).toBe("offline");
    expect(
      mapDocumentNetworkError(new Error("Unexpected parse issue"), true),
    ).toMatchObject({
      kind: "error",
      code: "internal",
    });
  });
});

describe("parseContentDispositionFilename", () => {
  it("parses RFC 5987 filename* generated by attachmentDisposition (including Unicode)", () => {
    const header = attachmentDisposition("café roadmap (v2).updated.md");
    expect(parseContentDispositionFilename(header, "fallback.md")).toBe(
      "café roadmap (v2).updated.md",
    );
  });

  it("falls back to quoted ASCII filename and then to the provided fallback", () => {
    expect(
      parseContentDispositionFilename(
        'attachment; filename="project.updated.md"',
        "fallback.md",
      ),
    ).toBe("project.updated.md");
    expect(parseContentDispositionFilename(null, "fallback.md")).toBe(
      "fallback.md",
    );
  });

  it("sanitizes path separators from malformed headers", () => {
    expect(
      parseContentDispositionFilename(
        'attachment; filename="../etc/passwd.md"',
        "fallback.md",
      ),
    ).toBe(".._etc_passwd.md");
  });
});

describe("display & row helpers", () => {
  it("formats file sizes and synced timestamps safely", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe("2.5 MB");

    expect(formatSyncedAtDisplay(null, "UTC")).toBe("Sync not finished");
    expect(formatSyncedAtDisplay("not-a-date", "UTC")).toBe("Unknown sync time");
    expect(formatSyncedAtDisplay("2026-12-01T15:30:00.000Z", "UTC")).toContain(
      "2026",
    );
  });

  it("normalizes project_documents rows and task status labels", () => {
    const doc = normalizeProjectDocumentRecord({
      id: "11111111-1111-4111-8111-111111111111",
      project_id: "22222222-2222-4222-8222-222222222222",
      filename: "spec.pdf",
      file_type: "pdf",
      last_synced_at: null,
      last_summary: "Summary text",
      updated_at: "2026-12-01T12:00:00.000Z",
    });
    expect(doc.file_type).toBe("pdf");
    expect(formatSyncTaskStatusLabel("in_progress")).toBe("In progress");
    expect(formatSyncTaskStatusLabel("archived")).toBe("Archived");
  });
});
