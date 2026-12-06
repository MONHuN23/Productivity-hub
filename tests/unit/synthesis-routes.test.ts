import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

import { AiUnavailableError } from "@/lib/ai/analyze-document";
import { synthesizeDocuments, type SynthesizeInput } from "@/lib/ai/synthesize-documents";
import { handleAnalyze } from "@/lib/documents/analyze-handler";
import { handleApply } from "@/lib/documents/apply-handler";
import { ApiErrorSchema, SynthesisApplyResponseSchema, SynthesisResponseSchema } from "@/lib/documents/schemas";
import { fingerprint } from "@/lib/domain/markdown-parser";

import { createFakeSupabase, type FakeSupabaseOptions, type Row } from "../helpers/fake-supabase";

/** M6.2 `mode=synthesis` branches of `/api/documents/analyze` and `/api/documents/apply`. */

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROJECT = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT = "11111111-1111-4111-8111-222222222222";
const DOC_A = "dddddddd-dddd-4ddd-8ddd-00000000000a";
const DOC_B = "dddddddd-dddd-4ddd-8ddd-00000000000b";
const FOREIGN_DOC = "dddddddd-dddd-4ddd-8ddd-00000000000f";
const URL_BASE = "http://localhost/api/documents";
const now = () => new Date("2026-12-06T10:00:00.000Z");

const SPEC = "# Relaunch\n\nWe still need to migrate the blog posts to the new CMS.\n";
const NOTES = "Notes\n\n- [ ] Set up analytics on the new site\n";

function docRow(id: string, filename: string, text: string, overrides: Row = {}): Row {
  return {
    id,
    user_id: USER,
    project_id: PROJECT,
    filename,
    file_type: "md",
    content_hash: "0".repeat(64),
    raw_text: text,
    last_summary: null,
    last_synced_at: "2026-12-01T08:00:00.000Z",
    ...overrides,
  };
}

function fake(options: Partial<FakeSupabaseOptions> = {}, description: string | null = null) {
  return createFakeSupabase({
    userId: USER,
    ...options,
    tables: {
      projects: [
        { id: PROJECT, user_id: USER, title: "Relaunch", description },
        { id: OTHER_PROJECT, user_id: OTHER_USER, title: "Theirs", description: null },
      ],
      project_documents: [
        docRow(DOC_A, "spec.md", SPEC),
        docRow(DOC_B, "notes.md", NOTES),
        docRow(FOREIGN_DOC, "secret.md", "Their private plan", { user_id: OTHER_USER, project_id: OTHER_PROJECT }),
      ],
      user_settings: [{ user_id: USER, timezone: "Europe/Budapest", ai_provider: "gemini" }],
      ...options.tables,
    },
  });
}

function analyzeRequest(fields: { ids?: string[]; files?: File[]; ack?: string | null; project?: string }): Request {
  const form = new FormData();
  form.set("mode", "synthesis");
  form.set("project_id", fields.project ?? PROJECT);
  if (fields.ack !== null) form.set("ai_disclosure_ack", fields.ack ?? "true");
  for (const id of fields.ids ?? []) form.append("document_ids", id);
  for (const file of fields.files ?? []) form.append("file", file);
  return new Request(`${URL_BASE}/analyze`, { method: "POST", body: form });
}

function applyRequest(payload: unknown): Request {
  const form = new FormData();
  form.set("payload", JSON.stringify(payload));
  return new Request(`${URL_BASE}/apply`, { method: "POST", body: form });
}

async function errorCode(response: Response): Promise<string> {
  return ApiErrorSchema.parse(await response.json()).error.code;
}

function aiModel(output: unknown) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(output) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
      warnings: [],
    }),
  });
}

const AI_OUTPUT = {
  description: "Relaunch of the website on a new CMS.",
  tasks: [
    {
      title: "Migrate blog posts to the new CMS",
      status: "todo",
      priority: "high",
      due_date: null,
      section: null,
      evidence_quote: "migrate the blog posts to the new CMS",
      source_location: "spec.md, line 3",
      confidence: 0.9,
    },
  ],
};

function realSynthesis(output: unknown = AI_OUTPUT) {
  return vi.fn((input: SynthesizeInput) => synthesizeDocuments(input, { resolveModel: () => aiModel(output) }));
}

function createAction(title: string, overrides: Record<string, unknown> = {}) {
  return {
    kind: "CREATE",
    proposal_id: `synth:${title}`,
    title,
    status: "todo",
    priority: "medium",
    due_date: null,
    milestone_label: null,
    source_fingerprint: fingerprint(title),
    source_excerpt: title.toLowerCase(),
    source_location: "spec.md, line 3",
    ...overrides,
  };
}

function applyPayload(overrides: Record<string, unknown> = {}) {
  return { mode: "synthesis", project_id: PROJECT, approved: [createAction("Migrate blog posts")], description: null, ...overrides };
}

describe("POST /api/documents/analyze (mode=synthesis)", () => {
  it("returns 401 for a logged-out request", async () => {
    const db = fake({ userId: null });
    const response = await handleAnalyze(analyzeRequest({ ids: [DOC_A] }), { getSupabase: async () => db.client });
    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it("requires the AI disclosure acknowledgement", async () => {
    const db = fake();
    const response = await handleAnalyze(analyzeRequest({ ids: [DOC_A], ack: null }), { getSupabase: async () => db.client });
    expect(await errorCode(response)).toBe("disclosure_required");
  });

  it("rejects zero or more than five documents", async () => {
    const db = fake();
    const empty = await handleAnalyze(analyzeRequest({}), { getSupabase: async () => db.client });
    expect(await errorCode(empty)).toBe("invalid_request");
    const files = Array.from({ length: 5 }, (_, index) => new File([SPEC], `extra-${index}.md`));
    const tooMany = await handleAnalyze(analyzeRequest({ ids: [DOC_A], files }), { getSupabase: async () => db.client });
    expect(await errorCode(tooMany)).toBe("invalid_request");
  });

  it("returns 404 for another user's project or document (RLS) and never reads its text", async () => {
    const synthesize = realSynthesis();
    const db = fake();
    const project = await handleAnalyze(analyzeRequest({ ids: [FOREIGN_DOC], project: OTHER_PROJECT }), {
      getSupabase: async () => db.client,
      synthesizeDocuments: synthesize,
    });
    expect(await errorCode(project)).toBe("project_not_found");
    const document = await handleAnalyze(analyzeRequest({ ids: [DOC_A, FOREIGN_DOC] }), {
      getSupabase: async () => db.client,
      synthesizeDocuments: synthesize,
    });
    expect(await errorCode(document)).toBe("document_not_found");
    expect(synthesize).not.toHaveBeenCalled();
  });

  it("combines stored snapshots and new uploads in one pass, returns a valid response and writes nothing", async () => {
    const synthesize = realSynthesis();
    const db = fake({}, "Old description");
    const response = await handleAnalyze(analyzeRequest({ ids: [DOC_A, DOC_B], files: [new File([NOTES], "extra.txt")] }), {
      getSupabase: async () => db.client,
      synthesizeDocuments: synthesize,
      now,
    });
    expect(response.status).toBe(200);
    const body = SynthesisResponseSchema.parse(await response.json());
    expect(body.documents.map((doc) => [doc.filename, doc.id])).toEqual([
      ["spec.md", DOC_A],
      ["notes.md", DOC_B],
      ["extra.txt", null],
    ]);
    expect(body.proposals.map((proposal) => proposal.title)).toEqual(["Migrate blog posts to the new CMS"]);
    expect(body.description).toEqual({ current: "Old description", proposed: "Relaunch of the website on a new CMS." });
    const input = synthesize.mock.calls[0]![0];
    expect(input.sources.map((source) => source.filename)).toEqual(["spec.md", "notes.md", "extra.txt"]);
    expect(input.today).toBe("2026-12-06");
    expect(db.writes()).toHaveLength(0);
  });

  it("returns 503 ai_unavailable when the AI fails", async () => {
    const db = fake();
    const response = await handleAnalyze(analyzeRequest({ ids: [DOC_A] }), {
      getSupabase: async () => db.client,
      synthesizeDocuments: async () => {
        throw new AiUnavailableError("timeout");
      },
    });
    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe("ai_unavailable");
  });
});

describe("POST /api/documents/apply (mode=synthesis)", () => {
  it("creates approved tasks unlinked from any document and leaves the description alone", async () => {
    const db = fake();
    const response = await handleApply(applyRequest(applyPayload()), { getSupabase: async () => db.client });
    const body = SynthesisApplyResponseSchema.parse(await response.json());
    expect(body).toMatchObject({ ok: true, applied: { created: 1, description_updated: false } });
    const created = db.tables.tasks[0]!;
    expect(created).toMatchObject({
      project_id: PROJECT,
      title: "Migrate blog posts",
      source_document_id: null,
      last_synced_status: null,
      source_fingerprint: fingerprint("Migrate blog posts"),
    });
    expect(db.tables.projects[0]!.description).toBeNull();
  });

  it("updates the description only while it still holds the value the AI saw", async () => {
    const db = fake({}, "Old");
    const ok = await handleApply(
      applyRequest(applyPayload({ approved: [], description: { expected: "Old", next: "  New context\r\nline two " } })),
      { getSupabase: async () => db.client },
    );
    expect(SynthesisApplyResponseSchema.parse(await ok.json()).applied.description_updated).toBe(true);
    expect(db.tables.projects[0]!.description).toBe("New context\nline two");

    // Now stale: the description is "New context…", not "Old". Nothing may be written.
    const stale = await handleApply(applyRequest(applyPayload({ description: { expected: "Old", next: "Other" } })), {
      getSupabase: async () => db.client,
    });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe("stale_proposal");
    expect(db.tables.tasks).toHaveLength(0);
    expect(db.tables.projects[0]!.description).toBe("New context\nline two");
  });

  it("guards a first description with IS NULL", async () => {
    const db = fake();
    await handleApply(applyRequest(applyPayload({ approved: [], description: { expected: null, next: "First" } })), {
      getSupabase: async () => db.client,
    });
    const update = db.writes().find((call) => call.table === "projects")!;
    expect(update.filters).toContainEqual(["is", "description", null]);
    expect(db.tables.projects[0]!.description).toBe("First");
  });

  it("rejects an empty approval, a finished task and duplicate proposal ids", async () => {
    const db = fake();
    for (const payload of [
      applyPayload({ approved: [] }),
      applyPayload({ approved: [createAction("Done thing", { status: "done" })] }),
      applyPayload({ approved: [createAction("A"), createAction("A")] }),
    ]) {
      const response = await handleApply(applyRequest(payload), { getSupabase: async () => db.client });
      expect(await errorCode(response)).toBe("invalid_request");
    }
    expect(db.writes()).toHaveLength(0);
  });

  it("returns 404 for another user's project and writes nothing", async () => {
    const db = fake();
    const response = await handleApply(applyRequest(applyPayload({ project_id: OTHER_PROJECT })), {
      getSupabase: async () => db.client,
    });
    expect(await errorCode(response)).toBe("project_not_found");
    expect(db.writes()).toHaveLength(0);
  });

  it("reports ok:false per task when the insert fails", async () => {
    const db = fake({ failures: [{ table: "tasks", op: "insert" }] });
    const response = await handleApply(applyRequest(applyPayload()), { getSupabase: async () => db.client });
    const body = SynthesisApplyResponseSchema.parse(await response.json());
    expect(body.ok).toBe(false);
    expect(body.results).toEqual([{ proposal_id: "synth:Migrate blog posts", ok: false, error_code: "db_error" }]);
  });
});
