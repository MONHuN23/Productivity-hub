import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

import { AI_WARNING_MESSAGE, analyzeDocument, type AnalyzeDocumentInput } from "@/lib/ai/analyze-document";
import { AiProviderUnavailableError } from "@/lib/ai/provider";
import { handleAnalyze } from "@/lib/documents/analyze-handler";
import { handleApply } from "@/lib/documents/apply-handler";
import { TASK_PAGE_SIZE } from "@/lib/documents/data";
import { handleExport } from "@/lib/documents/export-handler";
import {
  AnalyzeResponseSchema,
  ApiErrorSchema,
  ApplyResponseSchema,
  MAX_REQUEST_BYTES,
  MAX_UPLOAD_BYTES,
} from "@/lib/documents/schemas";
import { contentHash, fingerprint } from "@/lib/domain/markdown-parser";

import { createFakeSupabase, type FakeSupabaseOptions, type Row } from "../helpers/fake-supabase";
import { buildPdf } from "../helpers/pdf";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROJECT = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT = "11111111-1111-4111-8111-222222222222";
const DOC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OTHER_DOC = "dddddddd-dddd-4ddd-8ddd-eeeeeeeeeeee";
const NOW = new Date("2026-12-01T10:00:00.000Z");
const URL_BASE = "http://localhost/api/documents";

const SAMPLE_MD = ["# Release Plan", "", "- [ ] Prepare release notes", "- [x] Run database backup", "", "Remember to notify the beta testers once deployment finishes.", ""].join("\n");

const USAGE = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 14, text: 14, reasoning: 0 },
};

const encode = (text: string) => new TextEncoder().encode(text);
const now = () => NOW;

function projectRow(id = PROJECT, userId = USER): Row {
  return { id, user_id: userId, title: "Release" };
}

function taskRow(id: string, title: string, overrides: Row = {}): Row {
  return {
    id,
    user_id: USER,
    project_id: PROJECT,
    title,
    status: "todo",
    priority: "medium",
    due_date: null,
    completed_at: null,
    milestone_label: null,
    created_at: `2026-11-01T00:00:${id.slice(-2).replace(/[^0-9]/g, "0").padStart(2, "0")}.000Z`,
    source_document_id: null,
    source_fingerprint: null,
    source_excerpt: null,
    source_location: null,
    last_synced_status: null,
    ...overrides,
  };
}

function docRow(overrides: Row = {}): Row {
  return {
    id: DOC,
    user_id: USER,
    project_id: PROJECT,
    filename: "plan.md",
    file_type: "md",
    content_hash: "0".repeat(64),
    raw_text: SAMPLE_MD,
    last_summary: "Stored summary.",
    last_synced_at: "2026-11-30T08:00:00.123456+00:00",
    ...overrides,
  };
}

function fake(options: Partial<FakeSupabaseOptions> = {}) {
  return createFakeSupabase({
    userId: USER,
    ...options,
    tables: { projects: [projectRow(), projectRow(OTHER_PROJECT, OTHER_USER)], user_settings: [{ user_id: USER, timezone: "Europe/Budapest", ai_provider: "gemini" }], ...options.tables },
  });
}

function analyzeRequest(fields: { file?: File | null; project_id?: string; ack?: string | null; force?: string }): Request {
  const form = new FormData();
  if (fields.file !== null) form.set("file", fields.file ?? new File([SAMPLE_MD], "plan.md"));
  form.set("project_id", fields.project_id ?? PROJECT);
  if (fields.ack !== null) form.set("ai_disclosure_ack", fields.ack ?? "true");
  if (fields.force !== undefined) form.set("force", fields.force);
  return new Request(`${URL_BASE}/analyze`, { method: "POST", body: form });
}

function applyRequest(payload: unknown, file: File = new File([SAMPLE_MD], "plan.md")): Request {
  const form = new FormData();
  form.set("file", file);
  form.set("payload", typeof payload === "string" ? payload : JSON.stringify(payload));
  return new Request(`${URL_BASE}/apply`, { method: "POST", body: form });
}

async function errorCode(response: Response): Promise<string> {
  const body = ApiErrorSchema.parse(await response.json());
  return body.error.code;
}

/** Real orchestrator with an offline model seam. */
function orchestrator(resolveModel: () => never | MockLanguageModelV4) {
  const spy = vi.fn((input: AnalyzeDocumentInput) => analyzeDocument(input, { resolveModel }));
  return spy;
}

const noKey = () => {
  throw new AiProviderUnavailableError("missing_key");
};

function aiModel(output: unknown) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(output) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: USAGE,
      warnings: [],
    }),
  });
}

// ---------------------------------------------------------------------------
// POST /api/documents/analyze
// ---------------------------------------------------------------------------

describe("POST /api/documents/analyze", () => {
  it("returns 401 for a logged-out request and touches nothing else", async () => {
    const db = fake({ userId: null });
    const analyze = orchestrator(noKey);
    const response = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client, analyzeDocument: analyze });
    expect(response.status).toBe(401);
    expect(await errorCode(response)).toBe("unauthorized");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(db.calls).toHaveLength(0);
    expect(analyze).not.toHaveBeenCalled();
  });

  it("fails closed (401) when the auth call throws", async () => {
    const db = fake({ authThrows: true });
    const response = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client });
    expect(response.status).toBe(401);
  });

  it("requires the AI disclosure acknowledgement", async () => {
    const db = fake();
    for (const ack of [null, "false", "TRUE"]) {
      const response = await handleAnalyze(analyzeRequest({ ack }), { getSupabase: async () => db.client });
      expect(response.status).toBe(400);
      expect(await errorCode(response)).toBe("disclosure_required");
    }
  });

  it("rejects an invalid project id, a non-multipart body and an unsupported file", async () => {
    const db = fake();
    const deps = { getSupabase: async () => db.client };
    const badProject = await handleAnalyze(analyzeRequest({ project_id: "1 OR 1=1" }), deps);
    expect(badProject.status).toBe(400);
    const body = ApiErrorSchema.parse(await badProject.json());
    expect(body.error.code).toBe("invalid_request");
    expect(JSON.stringify(body.error.details)).toContain("project_id");

    const json = await handleAnalyze(
      new Request(`${URL_BASE}/analyze`, { method: "POST", body: "{}", headers: { "content-type": "application/json" } }),
      deps,
    );
    expect(await errorCode(json)).toBe("invalid_request");

    const docx = await handleAnalyze(analyzeRequest({ file: new File(["x"], "plan.docx") }), deps);
    expect(docx.status).toBe(400);
    expect(await errorCode(docx)).toBe("unsupported_file_type");

    const missing = await handleAnalyze(analyzeRequest({ file: null }), deps);
    expect(await errorCode(missing)).toBe("invalid_request");
  });

  it("rejects a file over 10 MB with 400 file_too_large", async () => {
    const db = fake();
    const analyze = orchestrator(noKey);
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1).fill(0x61)], "plan.md");
    const response = await handleAnalyze(analyzeRequest({ file: big }), { getSupabase: async () => db.client, analyzeDocument: analyze });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("file_too_large");
    expect(analyze).not.toHaveBeenCalled();
  });

  it("rejects an oversized declared Content-Length before reading the body", async () => {
    const db = fake();
    const request = new Request(`${URL_BASE}/analyze`, {
      method: "POST",
      body: "x",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(MAX_REQUEST_BYTES + 1) },
    });
    const formData = vi.spyOn(request, "formData");
    const response = await handleAnalyze(request, { getSupabase: async () => db.client });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("file_too_large");
    expect(formData).not.toHaveBeenCalled();
  });

  it("returns 404 for a project the caller cannot see (RLS)", async () => {
    const db = fake();
    const response = await handleAnalyze(analyzeRequest({ project_id: OTHER_PROJECT }), { getSupabase: async () => db.client });
    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe("project_not_found");
  });

  it("maps parser errors to 400 (invalid UTF-8)", async () => {
    const db = fake();
    const file = new File([new Uint8Array([0x2d, 0x20, 0xff, 0xfe])], "plan.md");
    const response = await handleAnalyze(analyzeRequest({ file }), { getSupabase: async () => db.client, analyzeDocument: orchestrator(noKey) });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("invalid_encoding");
  });

  it("returns a contract-valid ready response with AI proposals and never writes", async () => {
    const db = fake();
    const model = aiModel({
      summary: "A release plan.",
      tasks: [
        { title: "Notify beta testers", status: "todo", priority: "high", due_date: null, section: "Release Plan", evidence_quote: "notify the beta testers", source_location: "line 6", confidence: 0.9 },
      ],
    });
    const response = await handleAnalyze(analyzeRequest({}), {
      getSupabase: async () => db.client,
      analyzeDocument: orchestrator(() => model),
      now,
    });
    expect(response.status).toBe(200);
    const body = AnalyzeResponseSchema.parse(await response.json());
    expect(body.status).toBe("ready");
    expect(body.document).toMatchObject({ id: null, filename: "plan.md", file_type: "md", base_content_hash: null, last_synced_at: null });
    expect(body.document.content_hash).toBe(contentHash(encode(SAMPLE_MD)));
    expect(body.summary).toBe("A release plan.");
    expect(body.ai_warning).toBeNull();
    expect(body.stats.ai_calls).toBe(1);
    expect(body.proposals.map((proposal) => [proposal.kind, proposal.origin])).toEqual([
      ["CREATE", "deterministic"],
      ["CREATE", "deterministic"],
      ["CREATE", "ai"],
    ]);
    expect(db.writes()).toEqual([]);
  });

  it("degrades .md to deterministic proposals with ai_warning when the AI is unavailable", async () => {
    const db = fake();
    const response = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client, analyzeDocument: orchestrator(noKey), now });
    const body = AnalyzeResponseSchema.parse(await response.json());
    expect(body.status).toBe("ready");
    expect(body.ai_warning).toBe(AI_WARNING_MESSAGE);
    expect(body.proposals).toHaveLength(2);
    expect(db.writes()).toEqual([]);
  });

  it("short-circuits an unchanged file with 0 AI calls and returns the stored summary", async () => {
    const hash = contentHash(encode(SAMPLE_MD));
    const db = fake({ tables: { project_documents: [docRow({ content_hash: hash })] } });
    const resolveModel = vi.fn(noKey);
    const response = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client, analyzeDocument: orchestrator(resolveModel) });
    const body = AnalyzeResponseSchema.parse(await response.json());
    expect(body.status).toBe("unchanged");
    expect(body.stats.ai_calls).toBe(0);
    expect(resolveModel).not.toHaveBeenCalled();
    expect(body.proposals).toEqual([]);
    expect(body.summary).toBe("Stored summary.");
    expect(body.document).toMatchObject({ id: DOC, base_content_hash: hash, last_synced_at: "2026-11-30T08:00:00.123Z" });
    expect(db.writes()).toEqual([]);
  });

  it("re-analyzes an unchanged file when force=true", async () => {
    const hash = contentHash(encode(SAMPLE_MD));
    const db = fake({ tables: { project_documents: [docRow({ content_hash: hash })] } });
    const response = await handleAnalyze(analyzeRequest({ force: "true" }), { getSupabase: async () => db.client, analyzeDocument: orchestrator(noKey) });
    const body = AnalyzeResponseSchema.parse(await response.json());
    expect(body.status).toBe("ready");
  });

  it("treats a never-finished document row as having no baseline", async () => {
    const hash = contentHash(encode(SAMPLE_MD));
    const db = fake({ tables: { project_documents: [docRow({ content_hash: hash, last_synced_at: null })] } });
    const response = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client, analyzeDocument: orchestrator(noKey) });
    const body = AnalyzeResponseSchema.parse(await response.json());
    expect(body.status).toBe("ready");
    expect(body.document.id).toBe(DOC);
    expect(body.document.base_content_hash).toBeNull();
  });

  it("returns 503 ai_unavailable for a PDF when the AI fails, without leaking details", async () => {
    const db = fake();
    const pdf = new File([new Uint8Array(buildPdf(["Plan the launch event with the marketing team next week."]))], "brief.pdf");
    const response = await handleAnalyze(analyzeRequest({ file: pdf }), { getSupabase: async () => db.client, analyzeDocument: orchestrator(noKey) });
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(JSON.parse(text).error.code).toBe("ai_unavailable");
    expect(text).not.toMatch(/key|launch/i);
  });

  it("returns a generic 500 for unexpected errors (no message leak)", async () => {
    const db = fake();
    const analyze = vi.fn(async () => {
      throw new Error("secret document text and GEMINI_API_KEY=xyz");
    });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client, analyzeDocument: analyze });
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toMatch(/secret|GEMINI/);
    expect(errorLog.mock.calls.flat().join(" ")).not.toMatch(/secret|GEMINI/);
    errorLog.mockRestore();
  });

  it("pages through more than 1000 project tasks", async () => {
    const tasks = Array.from({ length: TASK_PAGE_SIZE + 5 }, (_, index) =>
      taskRow(`99999999-9999-4999-8999-${String(index).padStart(12, "0")}`, `Task ${index}`),
    );
    const db = fake({ tables: { tasks } });
    const analyze = orchestrator(noKey);
    await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client, analyzeDocument: analyze });
    expect(analyze.mock.calls[0]![0].tasks).toHaveLength(TASK_PAGE_SIZE + 5);
    expect(db.calls.filter((call) => call.table === "tasks")).toHaveLength(2);
  });

  it("keeps emoji-heavy evidence (500 code points) inside the response contract", async () => {
    // A title of only emoji normalises to empty (§3.1) and is skipped, so lead with a word.
    const line = `- [ ] Ship ${"🚀".repeat(600)}`;
    const db = fake();
    const response = await handleAnalyze(analyzeRequest({ file: new File([`# Emoji\n\n${line}\n`], "emoji.md") }), {
      getSupabase: async () => db.client,
      analyzeDocument: orchestrator(noKey),
    });
    const body = AnalyzeResponseSchema.parse(await response.json());
    const evidence = body.proposals[0]!.evidence_quote!;
    expect(Array.from(evidence)).toHaveLength(500);
    expect(evidence.length).toBeGreaterThan(500);
  });
});

// ---------------------------------------------------------------------------
// POST /api/documents/apply
// ---------------------------------------------------------------------------

const MD_HASH = contentHash(encode(SAMPLE_MD));
const OLD_HASH = "0".repeat(64);
const FP = (title: string) => fingerprint(title);
const T = (n: number) => `cccccccc-cccc-4ccc-8ccc-${String(n).padStart(12, "0")}`;

function payload(overrides: Record<string, unknown> = {}) {
  return {
    project_id: PROJECT,
    content_hash: MD_HASH,
    base_content_hash: null,
    summary: "A release plan.",
    approved: [],
    baseline_updates: [],
    ...overrides,
  };
}

function create(title: string, overrides: Record<string, unknown> = {}) {
  return {
    kind: "CREATE",
    proposal_id: `create:${title}`,
    title,
    status: "todo",
    priority: "medium",
    due_date: null,
    milestone_label: "Release Plan",
    source_fingerprint: FP(title),
    source_excerpt: `- [ ] ${title}`,
    source_location: "line 3",
    ...overrides,
  };
}

function onExisting(kind: string, task: string, expected: string, extra: Record<string, unknown> = {}) {
  return {
    kind,
    proposal_id: `${kind.toLowerCase()}:${task}`,
    task_id: task,
    expected_status: expected,
    source_fingerprint: FP("x"),
    source_excerpt: "- [x] x",
    source_location: "line 9",
    ...extra,
  };
}

describe("POST /api/documents/apply", () => {
  it("returns 401 for a logged-out request", async () => {
    const db = fake({ userId: null });
    const response = await handleApply(applyRequest(payload()), { getSupabase: async () => db.client });
    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["not JSON", "{oops"],
    ["missing approved list", JSON.stringify({ ...payload(), approved: undefined })],
    ["unknown action kind", JSON.stringify(payload({ approved: [{ ...create("A"), kind: "DELETE" }] }))],
    ["status outside the enum", JSON.stringify(payload({ approved: [create("A", { status: "archived" })] }))],
  ])("returns 400 invalid_request for %s", async (_label, raw) => {
    const db = fake();
    const response = await handleApply(applyRequest(raw), { getSupabase: async () => db.client });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("invalid_request");
    expect(db.writes()).toEqual([]);
  });

  it("returns Zod paths (not values) in details", async () => {
    const db = fake();
    const response = await handleApply(applyRequest(payload({ approved: [create("A", { priority: "urgent" })] })), {
      getSupabase: async () => db.client,
    });
    const body = ApiErrorSchema.parse(await response.json());
    expect(body.error.details).toEqual([expect.objectContaining({ path: "approved.0.priority" })]);
  });

  it("rejects a title made only of control/bidi characters before writing", async () => {
    const db = fake();
    const response = await handleApply(applyRequest(payload({ approved: [create("‮⁦")] })), { getSupabase: async () => db.client });
    expect(response.status).toBe(400);
    expect(db.writes()).toEqual([]);
  });

  it("rejects an oversized re-sent file with 400 file_too_large", async () => {
    const db = fake();
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "plan.md");
    const response = await handleApply(applyRequest(payload(), big), { getSupabase: async () => db.client });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("file_too_large");
  });

  it("returns 409 stale_proposal when the re-sent file hash differs", async () => {
    const db = fake();
    const response = await handleApply(applyRequest(payload({ content_hash: "f".repeat(64) })), { getSupabase: async () => db.client });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("stale_proposal");
    expect(db.writes()).toEqual([]);
  });

  it("returns 409 stale_proposal when someone synced the document meanwhile", async () => {
    const db = fake({ tables: { project_documents: [docRow({ content_hash: "e".repeat(64) })] } });
    const response = await handleApply(applyRequest(payload({ base_content_hash: OLD_HASH })), { getSupabase: async () => db.client });
    expect(response.status).toBe(409);
    expect(db.writes()).toEqual([]);
  });

  it("returns 404 for another user's project", async () => {
    const db = fake();
    const response = await handleApply(applyRequest(payload({ project_id: OTHER_PROJECT })), { getSupabase: async () => db.client });
    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe("project_not_found");
  });

  it("first apply: inserts the document unsynced, creates tasks, then stores the snapshot", async () => {
    const db = fake();
    const response = await handleApply(
      applyRequest(payload({ approved: [create("Prepare release notes"), create("Run database backup", { status: "done", title: "Run ‮database backup" })] })),
      { getSupabase: async () => db.client, now },
    );
    expect(response.status).toBe(200);
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(true);
    expect(body.applied.created).toBe(2);

    const [docInsert, taskInsert, docUpdate] = db.writes();
    expect(docInsert).toMatchObject({ table: "project_documents", op: "insert" });
    expect((docInsert!.values as Row[])[0]).toMatchObject({ last_synced_at: null, content_hash: MD_HASH, raw_text: SAMPLE_MD });
    expect(taskInsert).toMatchObject({ table: "tasks", op: "insert" });
    expect(docUpdate).toMatchObject({ table: "project_documents", op: "update" });

    const doc = db.tables.project_documents[0]!;
    expect(body.document).toEqual({ id: doc.id, last_synced_at: NOW.toISOString() });
    expect(doc).toMatchObject({ last_summary: "A release plan.", last_synced_at: NOW.toISOString() });

    const [first, second] = db.tables.tasks;
    expect(first).toMatchObject({
      project_id: PROJECT,
      user_id: USER,
      status: "todo",
      source_document_id: doc.id,
      last_synced_status: "todo",
      source_fingerprint: FP("Prepare release notes"),
      milestone_label: "Release Plan",
      completed_at: null,
    });
    expect(second).toMatchObject({ title: "Run database backup", status: "done", completed_at: NOW.toISOString(), last_synced_status: "done" });
  });

  it("applies every action kind with project and expected-status guards", async () => {
    const tasks = [
      taskRow(T(1), "Complete me", { source_document_id: DOC, last_synced_status: "todo" }),
      taskRow(T(2), "Reopen me", { status: "done", completed_at: "2026-11-02T00:00:00.000Z", source_document_id: DOC, last_synced_status: "done" }),
      taskRow(T(3), "Keep app", { status: "in_progress", source_document_id: DOC, last_synced_status: "todo" }),
      taskRow(T(4), "Use doc", { status: "in_progress", last_synced_status: null }),
      taskRow(T(5), "Detach me", { source_document_id: DOC, source_fingerprint: FP("Detach me"), source_excerpt: "e", source_location: "line 1", last_synced_status: "todo" }),
      taskRow(T(6), "Archive me", { source_document_id: DOC, last_synced_status: "todo" }),
      taskRow(T(7), "Baseline me", { status: "done", source_document_id: DOC, last_synced_status: "todo" }),
    ];
    const db = fake({ tables: { tasks, project_documents: [docRow({ content_hash: OLD_HASH })] } });
    const response = await handleApply(
      applyRequest(
        payload({
          base_content_hash: OLD_HASH,
          approved: [
            onExisting("COMPLETE", T(1), "todo"),
            onExisting("UPDATE", T(2), "done", { to_status: "todo" }),
            onExisting("CONFLICT", T(3), "in_progress", { choice: "keep_app", doc_status: "done" }),
            onExisting("CONFLICT", T(4), "in_progress", { choice: "use_doc", doc_status: "done" }),
            { kind: "MISSING_FROM_DOC", proposal_id: "m5", task_id: T(5), expected_status: "todo", choice: "keep_detached" },
            { kind: "MISSING_FROM_DOC", proposal_id: "m6", task_id: T(6), expected_status: "todo", choice: "archive" },
          ],
          baseline_updates: [{ task_id: T(7), last_synced_status: "done", source_fingerprint: FP("Baseline me"), source_excerpt: "- [x] Baseline me", source_location: "line 4" }],
        }),
      ),
      { getSupabase: async () => db.client, now },
    );
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(true);
    expect(body.applied).toEqual({ created: 0, completed: 1, updated: 1, conflicts_resolved: 2, detached: 1, archived: 1, baselines: 1 });

    const byId = new Map(db.tables.tasks.map((task) => [task.id, task]));
    expect(byId.get(T(1))).toMatchObject({ status: "done", completed_at: NOW.toISOString(), last_synced_status: "done" });
    expect(byId.get(T(2))).toMatchObject({ status: "todo", completed_at: null, last_synced_status: "todo" });
    expect(byId.get(T(3))).toMatchObject({ status: "in_progress", last_synced_status: "done" });
    expect(byId.get(T(4))).toMatchObject({ status: "done", last_synced_status: "done", source_document_id: DOC });
    expect(byId.get(T(5))).toMatchObject({ status: "todo", source_document_id: null, source_fingerprint: null, source_excerpt: null, source_location: null, last_synced_status: null });
    expect(byId.get(T(6))).toMatchObject({ status: "archived", source_document_id: DOC });
    expect(byId.get(T(7))).toMatchObject({ status: "done", title: "Baseline me", last_synced_status: "done", source_location: "line 4" });

    const taskUpdates = db.writes().filter((call) => call.table === "tasks");
    expect(taskUpdates).toHaveLength(7);
    for (const call of taskUpdates) expect(call.filters).toContainEqual(["eq", "project_id", PROJECT]);
    for (const call of taskUpdates.filter((c) => (c.filters.find((f) => f[1] === "id")?.[2] as string) !== T(7))) {
      expect(call.filters.some((f) => f[0] === "eq" && f[1] === "status")).toBe(true);
    }
    expect(db.tables.project_documents[0]).toMatchObject({ content_hash: MD_HASH, last_synced_at: NOW.toISOString() });
  });

  it("reports task_changed when the app moved on, and keeps the old snapshot", async () => {
    const db = fake({
      tables: {
        tasks: [taskRow(T(1), "Complete me", { status: "in_progress", source_document_id: DOC })],
        project_documents: [docRow({ content_hash: OLD_HASH })],
      },
    });
    const response = await handleApply(
      applyRequest(payload({ base_content_hash: OLD_HASH, approved: [onExisting("COMPLETE", T(1), "todo")] })),
      { getSupabase: async () => db.client, now },
    );
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(false);
    expect(body.results).toEqual([{ proposal_id: `complete:${T(1)}`, ok: false, error_code: "task_changed" }]);
    expect(db.tables.tasks[0]).toMatchObject({ status: "in_progress" });
    expect(db.writes()).toEqual([]);
    expect(db.tables.project_documents[0]).toMatchObject({ content_hash: OLD_HASH, last_synced_at: "2026-11-30T08:00:00.123456+00:00" });
  });

  it("reports task_not_found for tasks outside the project, of another document, or of another user", async () => {
    const db = fake({
      tables: {
        tasks: [
          taskRow(T(1), "Other project", { project_id: OTHER_PROJECT }),
          taskRow(T(2), "Other doc", { source_document_id: OTHER_DOC }),
          taskRow(T(3), "Other user", { user_id: OTHER_USER }),
          taskRow(T(4), "Unlinked", { source_document_id: null }),
        ],
        project_documents: [docRow({ content_hash: OLD_HASH })],
      },
    });
    const response = await handleApply(
      applyRequest(
        payload({
          base_content_hash: OLD_HASH,
          approved: [
            onExisting("COMPLETE", T(1), "todo"),
            onExisting("COMPLETE", T(2), "todo"),
            onExisting("COMPLETE", T(3), "todo"),
            // MISSING actions require the task to be linked to THIS document.
            { kind: "MISSING_FROM_DOC", proposal_id: "m4", task_id: T(4), expected_status: "todo", choice: "archive" },
          ],
        }),
      ),
      { getSupabase: async () => db.client },
    );
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(false);
    expect(body.results.map((result) => result.error_code)).toEqual(["task_not_found", "task_not_found", "task_not_found", "task_not_found"]);
    expect(db.writes()).toEqual([]);
    expect(db.tables.tasks.map((task) => task.status)).toEqual(["todo", "todo", "todo", "todo"]);
  });

  it("reports db_error per action and skips the snapshot when a write fails", async () => {
    const db = fake({
      tables: { tasks: [taskRow(T(1), "Complete me", { source_document_id: DOC })], project_documents: [docRow({ content_hash: OLD_HASH })] },
      failures: [{ table: "tasks", op: "update" }],
    });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await handleApply(
      applyRequest(payload({ base_content_hash: OLD_HASH, approved: [onExisting("COMPLETE", T(1), "todo")] })),
      { getSupabase: async () => db.client },
    );
    errorLog.mockRestore();
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(false);
    expect(body.results[0]).toMatchObject({ ok: false, error_code: "db_error" });
    expect(db.writes().filter((call) => call.table === "project_documents")).toEqual([]);
  });

  it("re-uses a never-finished document row instead of inserting a duplicate", async () => {
    const db = fake({ tables: { project_documents: [docRow({ content_hash: OLD_HASH, last_synced_at: null })] } });
    const response = await handleApply(applyRequest(payload({ approved: [create("Prepare release notes")] })), {
      getSupabase: async () => db.client,
      now,
    });
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(true);
    expect(db.tables.project_documents).toHaveLength(1);
    expect(db.tables.tasks[0]).toMatchObject({ source_document_id: DOC });
    expect(db.tables.project_documents[0]).toMatchObject({ content_hash: MD_HASH, last_synced_at: NOW.toISOString() });
  });

  it("stores extracted PDF text (never the bytes) as raw_text", async () => {
    const bytes = buildPdf(["Plan the launch event."]);
    const db = fake();
    const response = await handleApply(applyRequest(payload({ content_hash: contentHash(bytes) }), new File([new Uint8Array(bytes)], "brief.pdf")), {
      getSupabase: async () => db.client,
      now,
    });
    const body = ApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(true);
    const doc = db.tables.project_documents[0]!;
    expect(doc.file_type).toBe("pdf");
    expect(doc.raw_text).toBe("--- page 1 ---\nPlan the launch event.");
  });
});

// ---------------------------------------------------------------------------
// GET /api/documents/[id]/export
// ---------------------------------------------------------------------------

describe("GET /api/documents/[id]/export", () => {
  const exportDeps = (db: ReturnType<typeof fake>) => ({ getSupabase: async () => db.client, now });

  it("returns 401 for a logged-out request", async () => {
    const db = fake({ userId: null });
    const response = await handleExport({ id: DOC }, exportDeps(db));
    expect(response.status).toBe(401);
  });

  it("returns 400 for a non-uuid id and 404 for another user's document", async () => {
    const db = fake({ tables: { project_documents: [docRow({ user_id: OTHER_USER })] } });
    expect(await errorCode(await handleExport({ id: "../etc/passwd" }, exportDeps(db)))).toBe("invalid_request");
    const missing = await handleExport({ id: DOC }, exportDeps(db));
    expect(missing.status).toBe(404);
    expect(await errorCode(missing)).toBe("document_not_found");
  });

  it("exports the patched .md snapshot with download headers and writes nothing", async () => {
    const db = fake({
      tables: {
        project_documents: [docRow({ filename: "Kiadási terv.md" })],
        tasks: [
          taskRow(T(1), "Prepare release notes", { status: "done", source_document_id: DOC, source_fingerprint: FP("Prepare release notes") }),
          taskRow(T(2), "Run database backup", { status: "done", source_document_id: DOC, source_fingerprint: FP("Run database backup") }),
        ],
      },
    });
    const response = await handleExport({ id: DOC }, exportDeps(db));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Synced-At")).toBe("2026-11-30T08:00:00.123Z");
    const disposition = response.headers.get("Content-Disposition")!;
    expect(disposition).toContain('filename="Kiad_si terv.updated.md"');
    expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent("Kiadási terv.updated.md")}`);
    const text = await response.text();
    expect(text).toBe(SAMPLE_MD.replace("- [ ] Prepare release notes", "- [x] Prepare release notes"));
    expect(db.writes()).toEqual([]);
  });

  it("returns 409 for a damaged managed block", async () => {
    const raw = `${SAMPLE_MD}\n<!-- productivityhub:sync-start -->\n- [ ] dangling\n`;
    const db = fake({ tables: { project_documents: [docRow({ raw_text: raw })] } });
    const response = await handleExport({ id: DOC }, exportDeps(db));
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("managed_block_malformed");
  });

  it("exports a Markdown Progress Summary for .txt / .pdf without copying prose", async () => {
    const db = fake({
      tables: {
        project_documents: [docRow({ filename: "brief.pdf", file_type: "pdf", raw_text: "--- page 1 ---\nConfidential prose." })],
        tasks: [
          taskRow(T(1), "Plan launch", { status: "done", source_document_id: DOC, milestone_label: "Launch" }),
          taskRow(T(2), "Book venue", { source_document_id: DOC, milestone_label: "Launch" }),
          taskRow(T(3), "Unrelated", {}),
        ],
      },
    });
    const response = await handleExport({ id: DOC }, exportDeps(db));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain('filename="brief.progress.md"');
    const text = await response.text();
    expect(text).toContain("# Progress Summary — brief.pdf");
    expect(text).toContain("Generated on 2026-12-01 (Europe/Budapest)");
    expect(text).toContain("**Done 1 / 2**");
    expect(text).toContain("- [x] Plan launch");
    expect(text).not.toContain("Confidential");
    expect(text).not.toContain("Unrelated");
    expect(db.writes()).toEqual([]);
  });
});
