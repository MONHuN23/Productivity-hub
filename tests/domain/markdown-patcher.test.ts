import { describe, expect, it } from "vitest";

import { SYNC_END, SYNC_START, fingerprint, parseMarkdown } from "@/lib/domain/markdown-parser";
import {
  MANAGED_BLOCK_EMPTY,
  ManagedBlockMalformedError,
  PatchIntegrityError,
  applyEdits,
  buildProgressSummary,
  detectEol,
  exportMarkdown,
} from "@/lib/domain/markdown-patcher";
import type { ItemMatch, ParsedItem, SyncTask, TaskStatus } from "@/types/sync";

const DOC = "doc-1";

function task(id: string, title: string, status: TaskStatus, extra: Partial<SyncTask> = {}): SyncTask {
  return {
    id,
    title,
    status,
    sourceDocumentId: DOC,
    sourceFingerprint: fingerprint(title),
    milestoneLabel: null,
    createdAt: `2026-11-30T10:00:0${id.length % 10}Z`,
    ...extra,
  };
}

/** Test stand-in for M3.3 `matchItems`: hint first, then exact fingerprint (one task per item). */
function naiveMatches(items: readonly ParsedItem[], tasks: readonly SyncTask[]): ItemMatch[] {
  const used = new Set<string>();
  const matches: ItemMatch[] = [];
  for (const item of items) {
    const found = tasks.find(
      (t) =>
        !used.has(t.id) &&
        (item.refHint ? t.sourceFingerprint?.startsWith(item.refHint) : t.sourceFingerprint === item.fingerprint),
    );
    if (found) {
      used.add(found.id);
      matches.push({ refId: item.refId, taskId: found.id });
    }
  }
  return matches;
}

function exportWith(raw: string, tasks: SyncTask[]): string {
  const { items } = parseMarkdown(raw);
  return exportMarkdown({ raw, documentId: DOC, items, tasks, matches: naiveMatches(items, tasks) });
}

function diffPositions(a: string, b: string): number[] {
  expect(b.length).toBe(a.length);
  return [...a].flatMap((char, i) => (char === b[i] ? [] : [i]));
}

const LF = "# Plan\n\nSome *prose* stays.\n\n- [ ] Buy milk\n- [X] Write report\n1. [x] Call bank\n";
const CRLF = LF.replace(/\n/g, "\r\n");

describe("exportMarkdown — checkbox edits (§4.2 A)", () => {
  it.each([
    ["LF", LF],
    ["CRLF", CRLF],
  ])("changes only the state chars and preserves every line ending (%s)", (_label, raw) => {
    const tasks = [
      task("t1", "Buy milk", "done"),
      task("t2", "Write report", "done"), // already X → no edit
      task("t3", "Call bank", "todo"),
    ];
    const out = exportWith(raw, tasks);
    const { items } = parseMarkdown(raw);
    expect(diffPositions(raw, out)).toEqual([items[0]!.stateOffset, items[2]!.stateOffset]);
    expect(out.split("\r\n").length).toBe(raw.split("\r\n").length);
    expect(out.match(/(?<!\r)\n/g)?.length ?? 0).toBe(raw.match(/(?<!\r)\n/g)?.length ?? 0);
    expect(out).toContain("- [X] Write report");
  });

  it("leaves archived tasks' checkboxes alone and keeps them out of the block", () => {
    const out = exportWith(LF, [task("t1", "Buy milk", "archived"), task("t9", "Old idea", "archived")]);
    expect(out).toBe(LF);
  });

  it("throws PatchIntegrityError when the state char is not at its offset", () => {
    const { items } = parseMarkdown(LF);
    const tasks = [task("t1", "Buy milk", "done")];
    const shifted = `#${LF}`;
    expect(() =>
      exportMarkdown({ raw: shifted, documentId: DOC, items, tasks, matches: naiveMatches(items, tasks) }),
    ).toThrowError(PatchIntegrityError);
  });

  it("rejects matches to unknown items or tasks", () => {
    const { items } = parseMarkdown(LF);
    expect(() =>
      exportMarkdown({ raw: LF, documentId: DOC, items, tasks: [], matches: [{ refId: items[0]!.refId, taskId: "nope" }] }),
    ).toThrowError(PatchIntegrityError);
  });
});

describe("exportMarkdown — managed block (§4.2 B)", () => {
  const extra = [
    task("b2", "Second extra", "done", { milestoneLabel: "Beta", createdAt: "2026-11-30T09:00:00Z" }),
    task("b1", "First extra", "todo", { milestoneLabel: "Alpha", createdAt: "2026-11-30T11:00:00Z" }),
    task("b3", "Ungrouped extra", "in_progress", { createdAt: "2026-11-30T08:00:00Z" }),
    task("other", "Other doc task", "todo", { sourceDocumentId: "doc-2" }),
  ];

  it("appends the block at EOF (adding a missing EOL) when no markers exist", () => {
    const raw = "- [ ] Buy milk";
    const out = exportWith(raw, [task("t1", "Buy milk", "todo"), ...extra]);
    expect(out.startsWith(`${raw}\n\n${SYNC_START}\n`)).toBe(true);
    expect(out.endsWith(`${SYNC_END}\n`)).toBe(true);
    const lines = out.split("\n");
    expect(lines.filter((line) => line.startsWith("- ["))).toEqual([
      "- [ ] Buy milk",
      `- [ ] First extra <!-- ph:${fingerprint("First extra").slice(0, 16)} -->`,
      `- [x] Second extra <!-- ph:${fingerprint("Second extra").slice(0, 16)} -->`,
      `- [ ] Ungrouped extra <!-- ph:${fingerprint("Ungrouped extra").slice(0, 16)} -->`,
    ]);
    expect(out).not.toContain("Other doc task");
  });

  it("uses CRLF for the block in a CRLF document and never adds lone LFs", () => {
    const out = exportWith(CRLF, extra);
    expect(out.startsWith(CRLF)).toBe(true);
    expect(out).not.toMatch(/(?<!\r)\n/);
    expect(out.endsWith(`${SYNC_END}\r\n`)).toBe(true);
  });

  it("makes no edit with no markers and no extra tasks", () => {
    expect(exportWith(LF, [task("t1", "Buy milk", "todo")])).toBe(LF);
  });

  it.each([
    ["LF", LF],
    ["CRLF", CRLF],
  ])("is idempotent: exporting the export again changes nothing (%s)", (_label, raw) => {
    const tasks = [task("t1", "Buy milk", "done"), ...extra];
    const once = exportWith(raw, tasks);
    expect(exportWith(once, tasks)).toBe(once);
  });

  it("replaces an existing block in place and touches nothing around it", () => {
    const tasks = [task("b1", "First extra", "todo")];
    const once = exportWith(`${LF}\nTrailing prose after block.\n`, tasks);
    const withTail = once.replace(`${SYNC_END}\n`, `${SYNC_END}\n\nAfter.\n`);
    const ticked = exportWith(withTail, [{ ...tasks[0]!, status: "done" }]);
    expect(ticked).toBe(withTail.replace("- [ ] First extra", "- [x] First extra"));
  });

  it("re-matches a renamed task through its ph: hint", () => {
    const original = task("b1", "First extra", "todo");
    const once = exportWith(LF, [original]);
    const renamed = { ...original, title: "Renamed in app" };
    const again = exportWith(once, [renamed]);
    expect(again).toContain(`- [ ] Renamed in app <!-- ph:${fingerprint("First extra").slice(0, 16)} -->`);
    expect(again.match(/<!-- ph:/g)).toHaveLength(1);
  });

  it("never writes a non-hex stored fingerprint into the ph: comment", () => {
    const tampered = task("b1", "First extra", "todo", { sourceFingerprint: "--> injected" });
    const out = exportWith("", [tampered]);
    expect(out).toContain(`<!-- ph:${fingerprint("First extra").slice(0, 16)} -->`);
    expect(out).not.toContain("injected");
  });

  it("writes the empty-list placeholder when the block exists but has no tasks", () => {
    const once = exportWith(LF, [task("b1", "First extra", "todo")]);
    const out = exportWith(once, []);
    expect(out).toContain(MANAGED_BLOCK_EMPTY);
    expect(out).not.toContain("First extra");
  });

  it("escapes Markdown in block titles so they re-parse to the same title", () => {
    const title = "Use *stars* _under_ `tick` <b>tag</b> [link] & ~strike~";
    const out = exportWith("", [task("b1", title, "todo")]);
    const parsed = parseMarkdown(out).items;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.title).toBe(title);
    expect(parsed[0]?.inManagedBlock).toBe(true);
  });

  it.each([
    ["start only", `${LF}\n${SYNC_START}\n`],
    ["end before start", `${SYNC_END}\n\n${SYNC_START}\n`],
    ["duplicate starts", `${SYNC_START}\n\n${SYNC_START}\n\n${SYNC_END}\n`],
  ])("throws ManagedBlockMalformedError for %s", (_label, raw) => {
    expect(() => exportWith(raw, [])).toThrowError(ManagedBlockMalformedError);
  });

  it("refuses to append a block that an unclosed code fence would swallow", () => {
    expect(() => exportWith("```\ncode never closed\n", [task("b1", "First extra", "todo")])).toThrowError(
      PatchIntegrityError,
    );
  });
});

describe("applyEdits integrity guards (§4.2 C)", () => {
  it("applies non-overlapping edits against original offsets", () => {
    expect(applyEdits("abcdef", [{ start: 1, end: 2, text: "X" }, { start: 4, end: 4, text: "++" }])).toBe("aXcd++ef");
  });

  it.each([
    [[{ start: 1, end: 3, text: "" }, { start: 2, end: 4, text: "" }]],
    [[{ start: 2, end: 2, text: "a" }, { start: 2, end: 2, text: "b" }]],
    [[{ start: 0, end: 99, text: "" }]],
  ])("throws on overlapping or out-of-range edits", (edits) => {
    expect(() => applyEdits("abcdef", edits)).toThrowError(PatchIntegrityError);
  });

  it("detects the document EOL from the first line break", () => {
    expect(detectEol("a\r\nb\n")).toBe("\r\n");
    expect(detectEol("a\nb\r\n")).toBe("\n");
    expect(detectEol("single line")).toBe("\n");
  });
});

describe("buildProgressSummary (§8.3)", () => {
  it("renders counts, groups (NULLS last) and an archived section", () => {
    const tasks = [
      task("a1", "Ship it", "done", { milestoneLabel: "Launch", createdAt: "2026-11-02T00:00:00Z" }),
      task("a2", "Draft *notes*", "todo", { milestoneLabel: "Launch", createdAt: "2026-11-01T00:00:00Z" }),
      task("a3", "Loose end", "in_progress"),
      task("a4", "Dropped", "archived", { milestoneLabel: "Launch" }),
      task("x1", "Not mine", "done", { sourceDocumentId: "doc-2" }),
    ];
    const out = buildProgressSummary({
      filename: "plan.pdf",
      documentId: DOC,
      tasks,
      timeZone: "Europe/Budapest",
      generatedAt: new Date("2026-11-30T23:30:00Z"),
      lastSyncedAt: new Date("2026-11-29T12:00:00Z"),
    });
    expect(out).toBe(
      [
        "# Progress Summary — plan.pdf",
        "Generated on 2026-12-01 (Europe/Budapest) · Last synced 2026-11-29",
        "",
        "**Done 1 / 3** · In progress 1 · To do 1 · Archived 1",
        "",
        "## Launch",
        "- [ ] Draft \\*notes\\*",
        "- [x] Ship it",
        "",
        "## Ungrouped",
        "- [ ] Loose end",
        "",
        "## Archived",
        "- ~~Dropped~~",
        "",
      ].join("\n"),
    );
  });

  it("handles a document with no synced tasks", () => {
    const out = buildProgressSummary({
      filename: "notes.txt",
      documentId: DOC,
      tasks: [],
      timeZone: "UTC",
      generatedAt: new Date("2026-11-30T00:00:00Z"),
      lastSyncedAt: null,
    });
    expect(out).toContain("Last synced never");
    expect(out).toContain("**Done 0 / 0**");
    expect(out).toContain("_No tasks are synced from this document yet._");
  });
});
