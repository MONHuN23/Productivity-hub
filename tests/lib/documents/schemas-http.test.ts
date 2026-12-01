import { describe, expect, it } from "vitest";

import { attachmentDisposition, filenameStem, readUploadedFile } from "@/lib/documents/http";
import {
  AnalyzeFormSchema,
  ApplyPayloadSchema,
  BaselineUpdateSchema,
  MAX_APPROVED_ACTIONS,
  MAX_UPLOAD_BYTES,
  ProposalSchema,
  countCodePoints,
} from "@/lib/documents/schemas";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const PROJECT = "11111111-1111-4111-8111-111111111111";
const TASK_1 = "22222222-2222-4222-8222-222222222222";
const TASK_2 = "33333333-3333-4333-8333-333333333333";
const EMOJI = "😀"; // 1 code point, 2 UTF-16 units

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    project_id: PROJECT,
    content_hash: HASH_A,
    base_content_hash: null,
    summary: null,
    approved: [],
    baseline_updates: [],
    ...overrides,
  };
}

const createAction = (overrides: Record<string, unknown> = {}) => ({
  kind: "CREATE",
  proposal_id: "create:abc:0",
  title: "Write tests",
  status: "todo",
  priority: "medium",
  due_date: null,
  milestone_label: null,
  source_fingerprint: HASH_B,
  source_excerpt: "- [ ] Write tests",
  source_location: "line 3",
  ...overrides,
});

describe("countCodePoints", () => {
  it("counts surrogate pairs once and lone surrogates as one", () => {
    expect(countCodePoints("")).toBe(0);
    expect(countCodePoints("abc")).toBe(3);
    expect(countCodePoints(EMOJI.repeat(3))).toBe(3);
    expect(countCodePoints("a\uD83Db")).toBe(3);
    expect(countCodePoints("é👍🏽")).toBe(3); // é + thumbs-up + skin-tone modifier
  });
});

describe("code-point caps (M3.3/M3.5 open note: evidence ≤ 500 code points)", () => {
  const proposal = (evidence: string) => ({
    kind: "CREATE",
    proposal_id: "create:x:0",
    confidence: 1,
    default_selected: true,
    origin: "deterministic",
    evidence_quote: evidence,
    source_location: "line 1",
    source_fingerprint: HASH_A,
    match: null,
    title: "T",
    status: "todo",
    priority: "medium",
    due_date: null,
    milestone_label: null,
  });

  it("accepts a 500-emoji evidence quote (1000 UTF-16 units)", () => {
    expect(ProposalSchema.safeParse(proposal(EMOJI.repeat(500))).success).toBe(true);
  });

  it("rejects 501 code points", () => {
    expect(ProposalSchema.safeParse(proposal(EMOJI.repeat(501))).success).toBe(false);
    expect(ProposalSchema.safeParse(proposal("x".repeat(501))).success).toBe(false);
  });

  it("applies the same rule to /apply provenance and CREATE titles", () => {
    const ok = ApplyPayloadSchema.safeParse(
      basePayload({ approved: [createAction({ title: EMOJI.repeat(300), source_excerpt: EMOJI.repeat(500) })] }),
    );
    expect(ok.success).toBe(true);
    const tooLong = ApplyPayloadSchema.safeParse(basePayload({ approved: [createAction({ title: EMOJI.repeat(301) })] }));
    expect(tooLong.success).toBe(false);
    expect(
      BaselineUpdateSchema.safeParse({
        task_id: TASK_1,
        last_synced_status: "todo",
        source_fingerprint: HASH_A,
        source_excerpt: EMOJI.repeat(500),
        source_location: null,
      }).success,
    ).toBe(true);
  });
});

describe("AnalyzeFormSchema", () => {
  it("defaults force to 'false' and requires the literal ack", () => {
    expect(AnalyzeFormSchema.parse({ project_id: PROJECT, ai_disclosure_ack: "true" }).force).toBe("false");
    expect(AnalyzeFormSchema.safeParse({ project_id: PROJECT, ai_disclosure_ack: "yes" }).success).toBe(false);
    expect(AnalyzeFormSchema.safeParse({ project_id: "nope", ai_disclosure_ack: "true" }).success).toBe(false);
  });
});

describe("ApplyPayloadSchema", () => {
  it("accepts every approved action kind", () => {
    const result = ApplyPayloadSchema.safeParse(
      basePayload({
        base_content_hash: HASH_B,
        summary: "  A plan.  ",
        approved: [
          createAction(),
          { kind: "COMPLETE", proposal_id: "p2", task_id: TASK_1, expected_status: "todo", source_fingerprint: HASH_A, source_excerpt: null, source_location: null },
          { kind: "MISSING_FROM_DOC", proposal_id: "p3", task_id: TASK_2, expected_status: "archived", choice: "archive" },
        ],
      }),
    );
    expect(result.success).toBe(true);
    expect(result.success && result.data.summary).toBe("A plan.");
  });

  it.each([
    ["unknown kind", { approved: [createAction({ kind: "DELETE" })] }],
    ["missing conflict choice", {
      approved: [{ kind: "CONFLICT", proposal_id: "p", task_id: TASK_1, expected_status: "todo", doc_status: "done", source_fingerprint: HASH_A, source_excerpt: null, source_location: null }],
    }],
    ["invalid missing choice", {
      approved: [{ kind: "MISSING_FROM_DOC", proposal_id: "p", task_id: TASK_1, expected_status: "todo", choice: "delete" }],
    }],
    ["uppercase hash", { content_hash: "A".repeat(64) }],
    ["non-uuid project", { project_id: "project-1" }],
    ["blank title", { approved: [createAction({ title: "   " })] }],
    ["CREATE with archived status", { approved: [createAction({ status: "archived" })] }],
    ["bad due date", { approved: [createAction({ due_date: "2026-02-30" })] }],
    ["extra-long proposal id", { approved: [createAction({ proposal_id: "p".repeat(65) })] }],
  ])("rejects %s", (_label, overrides) => {
    expect(ApplyPayloadSchema.safeParse(basePayload(overrides)).success).toBe(false);
  });

  it("rejects duplicate proposal ids and the same task twice", () => {
    expect(
      ApplyPayloadSchema.safeParse(basePayload({ approved: [createAction(), createAction({ title: "Other" })] })).success,
    ).toBe(false);
    const result = ApplyPayloadSchema.safeParse(
      basePayload({
        approved: [{ kind: "MISSING_FROM_DOC", proposal_id: "p", task_id: TASK_1, expected_status: "todo", choice: "keep_detached" }],
        baseline_updates: [{ task_id: TASK_1, last_synced_status: "todo", source_fingerprint: HASH_A, source_excerpt: null, source_location: null }],
      }),
    );
    expect(result.success).toBe(false);
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path.join("."))).toContain("baseline_updates.0.task_id");
  });

  it("refuses status changes on a task the client says is archived (§6 T1)", () => {
    const complete = { kind: "COMPLETE", proposal_id: "p", task_id: TASK_1, expected_status: "archived", source_fingerprint: HASH_A, source_excerpt: null, source_location: null };
    expect(ApplyPayloadSchema.safeParse(basePayload({ approved: [complete] })).success).toBe(false);
    const keepApp = { ...complete, kind: "CONFLICT", choice: "keep_app", doc_status: "done" };
    expect(ApplyPayloadSchema.safeParse(basePayload({ approved: [keepApp] })).success).toBe(true);
    expect(ApplyPayloadSchema.safeParse(basePayload({ approved: [{ ...keepApp, choice: "use_doc" }] })).success).toBe(false);
  });

  it("caps the number of approved actions", () => {
    const many = Array.from({ length: MAX_APPROVED_ACTIONS + 1 }, (_, index) => createAction({ proposal_id: `c${index}` }));
    expect(ApplyPayloadSchema.safeParse(basePayload({ approved: many })).success).toBe(false);
  });
});

describe("readUploadedFile", () => {
  async function read(file: File | string | null) {
    const form = new FormData();
    if (file !== null) form.set("file", file);
    return readUploadedFile(form);
  }
  const codeOf = async (result: Awaited<ReturnType<typeof read>>) =>
    result.ok ? null : ((await result.response.json()) as { error: { code: string } }).error.code;

  it("accepts .md / .TXT / .pdf and lower-cases the type", async () => {
    const result = await read(new File(["hello"], "Notes.TXT"));
    expect(result.ok && result.file.fileType).toBe("txt");
    expect(result.ok && result.file.filename).toBe("Notes.TXT");
  });

  it.each([
    ["missing file", null, "invalid_request"],
    ["string instead of file", "plain", "invalid_request"],
    ["docx", new File(["x"], "plan.docx"), "unsupported_file_type"],
    ["no extension", new File(["x"], "README"), "unsupported_file_type"],
    ["empty", new File([], "plan.md"), "invalid_request"],
    ["path separator", new File(["x"], "a/b.md"), "invalid_request"],
    ["control character", new File(["x"], "plan\r\n.md"), "invalid_request"],
    ["name too long", new File(["x"], `${"n".repeat(253)}.md`), "invalid_request"],
  ])("rejects %s", async (_label, file, code) => {
    const result = await read(file as File | string | null);
    expect(result.ok).toBe(false);
    expect(await codeOf(result)).toBe(code);
    if (!result.ok) expect(result.response.status).toBe(400);
  });

  it("rejects a file one byte over 10 MB", async () => {
    const result = await read(new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "big.md"));
    expect(await codeOf(result)).toBe("file_too_large");
  });

  it("accepts exactly 10 MB", async () => {
    const result = await read(new File([new Uint8Array(MAX_UPLOAD_BYTES).fill(0x61)], "big.md"));
    expect(result.ok).toBe(true);
  });
});

describe("download headers", () => {
  it("derives the stem", () => {
    expect(filenameStem("plan.md")).toBe("plan");
    expect(filenameStem("archive.tar.pdf")).toBe("archive.tar");
    expect(filenameStem(".md")).toBe(".md");
    expect(filenameStem("noext")).toBe("noext");
  });

  it("builds a safe ASCII fallback plus a UTF-8 filename*", () => {
    const header = attachmentDisposition('Terv "v2"; ünnep\'s (draft).updated.md');
    expect(header).toMatch(/^attachment; filename="[A-Za-z0-9._ -]+"; filename\*=UTF-8''[A-Za-z0-9%._~!-]+$/);
    expect(header).not.toContain('"v2"');
    expect(decodeURIComponent(header.split("UTF-8''")[1]!)).toBe('Terv "v2"; ünnep\'s (draft).updated.md');
  });
});
