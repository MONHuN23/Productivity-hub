import { describe, expect, it } from "vitest";

import {
  DocumentParseError,
  MAX_ITEMS_PER_DOC,
  SYNC_END,
  SYNC_START,
  contentHash,
  fingerprint,
  normalizeTitle,
  parseMarkdown,
  toDisplayTitle,
} from "@/lib/domain/markdown-parser";
import {
  MANAGED_BLOCK_EMPTY,
  ManagedBlockMalformedError,
  PatchIntegrityError,
  applyEdits,
  buildProgressSummary,
  exportMarkdown,
} from "@/lib/domain/markdown-patcher";
import { matchItems } from "@/lib/domain/reconciler";
import {
  LOW_TEXT_MESSAGE,
  MAX_FILE_BYTES,
  MAX_PDF_PAGES,
  MIN_AI_TEXT_CHARS,
  decodeUtf8,
  extractPdf,
  parseText,
} from "@/lib/domain/text-pdf-parser";
import type { SyncTask, TaskStatus } from "@/types/sync";

import { buildPdf } from "../helpers/pdf";

const DOC_ID = "doc-unit-1";

function makeTask(id: string, title: string, status: TaskStatus, overrides: Partial<SyncTask> = {}): SyncTask {
  return {
    id,
    title,
    status,
    sourceDocumentId: DOC_ID,
    sourceFingerprint: fingerprint(title),
    milestoneLabel: null,
    createdAt: `2026-11-30T12:00:0${id.charCodeAt(id.length - 1) % 10}.000Z`,
    ...overrides,
  };
}

/** End-to-end export using the real parser and reconciler `matchItems`. */
function exportDoc(raw: string, tasks: readonly SyncTask[]): string {
  const { items } = parseMarkdown(raw);
  const { matches } = matchItems(items, tasks, DOC_ID);
  return exportMarkdown({ raw, documentId: DOC_ID, items, tasks, matches });
}

function countCrlf(text: string): number {
  return (text.match(/\r\n/g) ?? []).length;
}

function countLoneLf(text: string): number {
  return (text.match(/(?<!\r)\n/g) ?? []).length;
}

async function expectParseErrorCode(promise: Promise<unknown>, expectedCode: string): Promise<void> {
  try {
    await promise;
    throw new Error(`Expected DocumentParseError(${expectedCode}), but resolved`);
  } catch (error) {
    expect(error).toBeInstanceOf(DocumentParseError);
    expect((error as DocumentParseError).code).toBe(expectedCode);
  }
}

const RICH_MD_LF = [
  "# Project Roadmap",
  "",
  "Prose paragraph with **bold**, `code`, and emoji 🚀 that must stay untouched.",
  "",
  "- [ ] Dash unchecked",
  "* [x] Star checked",
  "+ [X] Plus uppercase checked",
  "1. [ ] Ordered dot item",
  "2) [x] Ordered paren item",
  "  - [ ] Nested level 1",
  "    - [x] Nested level 2",
  "> - [ ] Blockquote checkbox",
  "> > * [X] Nested blockquote checkbox",
  "",
  "## Code Fence Protection",
  "",
  "```markdown",
  "- [ ] Fake task inside fenced code",
  `${SYNC_START}`,
  "- [x] Also fake",
  `${SYNC_END}`,
  "```",
  "",
  "Final paragraph with trailing note.",
  "",
].join("\n");

const RICH_MD_CRLF = RICH_MD_LF.replace(/\n/g, "\r\n");

describe("M3.5 — Markdown checkbox extraction (§4.1)", () => {
  it("extracts -, *, +, 1., 1), nested, and blockquote checkboxes while ignoring code fences", () => {
    const { items, warnings } = parseMarkdown(RICH_MD_LF);
    expect(warnings).toEqual([]);
    expect(items.map((item) => [item.title, item.status, item.section])).toEqual([
      ["Dash unchecked", "todo", "Project Roadmap"],
      ["Star checked", "done", "Project Roadmap"],
      ["Plus uppercase checked", "done", "Project Roadmap"],
      ["Ordered dot item", "todo", "Project Roadmap"],
      ["Ordered paren item", "done", "Project Roadmap"],
      ["Nested level 1", "todo", "Project Roadmap"],
      ["Nested level 2", "done", "Project Roadmap"],
      ["Blockquote checkbox", "todo", "Project Roadmap"],
      ["Nested blockquote checkbox", "done", "Project Roadmap"],
    ]);
    expect(items.every((item) => item.origin === "checkbox" && !item.inManagedBlock)).toBe(true);
  });

  it.each([
    ["LF", RICH_MD_LF],
    ["CRLF", RICH_MD_CRLF],
    ["BOM + LF", `\uFEFF${RICH_MD_LF}`],
    ["BOM + CRLF", `\uFEFF${RICH_MD_CRLF}`],
  ])("computes exact stateOffset indices for %s", (_label, raw) => {
    const { items } = parseMarkdown(raw);
    expect(items).toHaveLength(9);
    for (const item of items) {
      expect(item.stateOffset).not.toBeNull();
      const pos = item.stateOffset!;
      expect(raw[pos - 1]).toBe("[");
      expect(raw[pos + 1]).toBe("]");
      if (item.status === "todo") {
        expect(raw[pos]).toBe(" ");
      } else {
        expect(["x", "X"]).toContain(raw[pos]);
      }
    }
  });

  it("handles leading BOM on line 1 without shifting physical line numbers", () => {
    const raw = "\uFEFF- [ ] First task\r\n- [x] Second task\r\n";
    const { items } = parseMarkdown(raw);
    expect(items.map((item) => [item.title, item.line, item.stateOffset])).toEqual([
      ["First task", 1, 4],
      ["Second task", 2, 22],
    ]);
    expect(raw[4]).toBe(" ");
    expect(raw[22]).toBe("x");
  });

  it("caps section headings at 80 code points, titles at 300 code points, and evidence lines at 500 code points", () => {
    const longHeading = "H".repeat(95);
    const longTitle = `Task ${"a".repeat(520)}`;
    const raw = `# ${longHeading}\n- [ ] ${longTitle}\n`;
    const { items } = parseMarkdown(raw);
    expect(items).toHaveLength(1);
    expect(Array.from(items[0]!.section ?? "")).toHaveLength(80);
    expect(Array.from(items[0]!.title)).toHaveLength(300);
    expect(Array.from(items[0]!.evidence)).toHaveLength(500);
  });

  it("excludes section from fingerprint so moving a task between headings preserves identity", () => {
    const a = parseMarkdown("# Section A\n- [ ] Ship release\n").items[0]!;
    const b = parseMarkdown("## Section B\n- [ ] Ship release\n").items[0]!;
    expect(a.section).toBe("Section A");
    expect(b.section).toBe("Section B");
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("normalizes unicode/NFKC and strips control/bidi characters consistently", () => {
    expect(normalizeTitle("  Ｒｅｌｅａｓｅ\u202E v1.0!\u0007 ")).toBe("release v1 0");
    expect(toDisplayTitle("  Alpha\u202E\t\nBeta  ")).toBe("Alpha Beta");
  });
});

describe("M3.5 — Safe offset patching & byte preservation (§4.2 A, C)", () => {
  it.each([
    ["LF", RICH_MD_LF],
    ["CRLF", RICH_MD_CRLF],
    ["BOM + CRLF", `\uFEFF${RICH_MD_CRLF}`],
  ])("preserves every byte and line ending outside edited checkbox offsets (%s)", (_label, raw) => {
    const tasks = [
      makeTask("t1", "Dash unchecked", "done"),
      makeTask("t2", "Star checked", "todo"),
      makeTask("t3", "Plus uppercase checked", "done"), // already X -> untouched
      makeTask("t4", "Ordered dot item", "done"),
      makeTask("t5", "Ordered paren item", "in_progress"), // non-done -> ' '
      makeTask("t6", "Nested level 1", "done"),
      makeTask("t7", "Nested level 2", "archived"), // archived -> untouched
      makeTask("t8", "Blockquote checkbox", "done"),
      makeTask("t9", "Nested blockquote checkbox", "todo"),
    ];

    const parsedBefore = parseMarkdown(raw);
    const patched = exportDoc(raw, tasks);

    expect(patched.length).toBe(raw.length);
    expect(countCrlf(patched)).toBe(countCrlf(raw));
    expect(countLoneLf(patched)).toBe(countLoneLf(raw));

    const expectedChangedOffsets = [
      parsedBefore.items[0]!.stateOffset!, // ' ' -> 'x'
      parsedBefore.items[1]!.stateOffset!, // 'x' -> ' '
      // index 2: 'X' stays 'X'
      parsedBefore.items[3]!.stateOffset!, // ' ' -> 'x'
      parsedBefore.items[4]!.stateOffset!, // 'x' -> ' '
      parsedBefore.items[5]!.stateOffset!, // ' ' -> 'x'
      // index 6: archived stays 'x'
      parsedBefore.items[7]!.stateOffset!, // ' ' -> 'x'
      parsedBefore.items[8]!.stateOffset!, // 'X' -> ' '
    ];

    const actualChangedOffsets: number[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] !== patched[i]) actualChangedOffsets.push(i);
    }
    expect(actualChangedOffsets).toEqual(expectedChangedOffsets);

    // Code fence fake task and prose remain completely untouched.
    expect(patched).toContain("- [ ] Fake task inside fenced code");
    expect(patched).toContain("+ [X] Plus uppercase checked");
    expect(patched).toContain("    - [x] Nested level 2");
  });

  it("rejects overlapping edits in applyEdits", () => {
    expect(() =>
      applyEdits("0123456789", [
        { start: 2, end: 5, text: "abc" },
        { start: 4, end: 7, text: "def" },
      ]),
    ).toThrowError(PatchIntegrityError);
  });
});

describe("M3.5 — Idempotent managed block & ph: hint re-matching (§4.2 B)", () => {
  it.each([
    ["LF", "# Notes\n\n- [ ] Existing checkbox\n"],
    ["LF without trailing newline", "# Notes\n\n- [ ] Existing checkbox"],
    ["CRLF", "# Notes\r\n\r\n- [ ] Existing checkbox\r\n"],
    ["CRLF without trailing newline", "# Notes\r\n\r\n- [ ] Existing checkbox"],
  ])("absent block -> appended with matching EOL and export-twice is byte-identical (%s)", (_label, raw) => {
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    const tasks = [
      makeTask("t1", "Existing checkbox", "done"),
      makeTask("t2", "Prose task B", "todo", { milestoneLabel: "Phase 2", createdAt: "2026-11-30T10:00:02Z" }),
      makeTask("t3", "Prose task A", "done", { milestoneLabel: "Phase 1", createdAt: "2026-11-30T10:00:01Z" }),
      makeTask("t4", "Ungrouped prose", "in_progress", { milestoneLabel: null, createdAt: "2026-11-30T10:00:00Z" }),
      makeTask("t5", "Archived prose", "archived"),
      makeTask("t6", "Other doc task", "todo", { sourceDocumentId: "other-doc" }),
    ];

    const once = exportDoc(raw, tasks);
    expect(once).toContain(SYNC_START);
    expect(once).toContain(SYNC_END);
    expect(once.endsWith(`${SYNC_END}${eol}`)).toBe(true);
    if (eol === "\r\n") {
      expect(countLoneLf(once)).toBe(0);
    } else {
      expect(countCrlf(once)).toBe(0);
    }

    // Ordering: Phase 1 -> Phase 2 -> Ungrouped (NULLS LAST); archived and other-doc excluded.
    const blockStart = once.indexOf(SYNC_START);
    const blockBody = once.slice(blockStart);
    expect(blockBody.indexOf("Prose task A")).toBeLessThan(blockBody.indexOf("Prose task B"));
    expect(blockBody.indexOf("Prose task B")).toBeLessThan(blockBody.indexOf("Ungrouped prose"));
    expect(blockBody).not.toContain("Archived prose");
    expect(blockBody).not.toContain("Other doc task");
    expect(blockBody).not.toContain("Existing checkbox");

    // Idempotency: exporting the exported output again yields the exact same bytes.
    const twice = exportDoc(once, tasks);
    expect(twice).toBe(once);
  });

  it("present block -> replaced in place without touching surrounding prose (LF & CRLF)", () => {
    for (const eol of ["\n", "\r\n"] as const) {
      const prefix = `# Header${eol}${eol}Before block.${eol}${eol}`;
      const suffix = `${eol}${eol}After block stays intact.${eol}`;
      const oldBlock = [
        SYNC_START,
        "## ProductivityHub Synced Tasks",
        "<!-- Managed by ProductivityHub. Edits inside this block are overwritten on export. -->",
        "",
        `- [ ] Old item <!-- ph:${fingerprint("Old item").slice(0, 16)} -->`,
        SYNC_END,
      ].join(eol);

      const raw = `${prefix}${oldBlock}${suffix}`;
      const tasks = [makeTask("t1", "Old item", "done"), makeTask("t2", "Added item", "todo")];
      const out = exportDoc(raw, tasks);

      expect(out.startsWith(prefix)).toBe(true);
      expect(out.endsWith(suffix)).toBe(true);
      expect(out).toContain("- [x] Old item");
      expect(out).toContain("- [ ] Added item");
      expect(exportDoc(out, tasks)).toBe(out);
    }
  });

  it("ph: hint re-matches a task after an in-app rename without duplicating it", () => {
    const raw = "# Plan\n\n- [ ] Outside task\n";
    const original = makeTask("t-prose", "Draft initial spec", "todo");
    const originalHint = fingerprint("Draft initial spec").slice(0, 16);

    const firstExport = exportDoc(raw, [makeTask("t-out", "Outside task", "todo"), original]);
    expect(firstExport).toContain(`- [ ] Draft initial spec <!-- ph:${originalHint} -->`);

    // User renames the task in-app (sourceFingerprint remains the original doc fingerprint) and marks it done.
    const renamedInApp: SyncTask = {
      ...original,
      title: "Finalize v2 architecture spec",
      status: "done",
    };

    // Real matchItems matches the block item via ph: hint -> exact match.
    const parsedFirst = parseMarkdown(firstExport).items;
    const matchResult = matchItems(parsedFirst, [makeTask("t-out", "Outside task", "todo"), renamedInApp], DOC_ID);
    const blockItem = parsedFirst.find((i) => i.inManagedBlock)!;
    expect(blockItem.refHint).toBe(originalHint);
    expect(matchResult.matches).toContainEqual({
      refId: blockItem.refId,
      taskId: "t-prose",
      type: "exact",
      score: 1,
    });

    const secondExport = exportDoc(firstExport, [makeTask("t-out", "Outside task", "todo"), renamedInApp]);
    expect(secondExport).toContain(`- [x] Finalize v2 architecture spec <!-- ph:${originalHint} -->`);
    expect(secondExport.match(/<!-- ph:/g)).toHaveLength(1);
    expect(exportDoc(secondExport, [makeTask("t-out", "Outside task", "todo"), renamedInApp])).toBe(secondExport);
  });

  it("writes empty placeholder when an existing block has no remaining tasks", () => {
    const first = exportDoc("# Plan\n", [makeTask("t1", "Only prose", "todo")]);
    const emptied = exportDoc(first, []);
    expect(emptied).toContain(MANAGED_BLOCK_EMPTY);
    expect(exportDoc(emptied, [])).toBe(emptied);
  });

  it.each([
    ["start without end", `# Doc\n\n${SYNC_START}\n- [ ] Task\n`],
    ["end without start", `# Doc\n\n- [ ] Task\n${SYNC_END}\n`],
    ["end before start", `${SYNC_END}\n\n${SYNC_START}\n`],
    ["duplicate starts", `${SYNC_START}\n\n${SYNC_START}\n\n${SYNC_END}\n`],
    ["duplicate ends", `${SYNC_START}\n\n${SYNC_END}\n\n${SYNC_END}\n`],
  ])("throws ManagedBlockMalformedError for %s", (_label, raw) => {
    expect(() => exportDoc(raw, [])).toThrowError(ManagedBlockMalformedError);
  });
});

describe("M3.5 — .txt patterns & UTF-8 decoding (§2, §4.3)", () => {
  it("parses checkbox, TODO, and DONE patterns with optional bullets, headings, and mixed line endings", () => {
    const raw = [
      "# Backend",
      "[ ] Plain checkbox",
      "  - [x] Dash checkbox",
      "  * [X] Star uppercase checkbox",
      "  • [ ] Bullet checkbox",
      "TODO: Set up migrations",
      "  - todo : Add indexes",
      "DONE: Configure env",
      "  • Done : Verify RLS",
      "## Frontend",
      "Regular prose mentioning TODO: inline is not a marker",
      "[ ]missing space after bracket",
      "TODO:    ",
      "###### Deep Heading",
      "* done: Ship UI",
    ].join("\r\n");

    const { items, warnings } = parseText(raw);
    expect(items.map((item) => [item.title, item.status, item.section, item.line, item.origin, item.stateOffset])).toEqual([
      ["Plain checkbox", "todo", "Backend", 2, "text_marker", null],
      ["Dash checkbox", "done", "Backend", 3, "text_marker", null],
      ["Star uppercase checkbox", "done", "Backend", 4, "text_marker", null],
      ["Bullet checkbox", "todo", "Backend", 5, "text_marker", null],
      ["Set up migrations", "todo", "Backend", 6, "text_marker", null],
      ["Add indexes", "todo", "Backend", 7, "text_marker", null],
      ["Configure env", "done", "Backend", 8, "text_marker", null],
      ["Verify RLS", "done", "Backend", 9, "text_marker", null],
      ["Ship UI", "done", "Deep Heading", 15, "text_marker", null],
    ]);
    expect(warnings.map((w) => w.code)).toEqual(["skipped_empty_items"]);
  });

  it("enforces MAX_ITEMS_PER_DOC on .txt files", () => {
    const raw = Array.from({ length: MAX_ITEMS_PER_DOC + 1 }, (_, i) => `TODO: Item ${i}`).join("\n");
    expect(() => parseText(raw)).toThrowError(DocumentParseError);
    try {
      parseText(raw);
    } catch (error) {
      expect((error as DocumentParseError).code).toBe("too_many_items");
    }
  });

  it("decodes valid UTF-8 verbatim (including BOM) and rejects invalid byte sequences", () => {
    const original = "\uFEFFLine 1\r\nLine 2\n";
    const bytes = new TextEncoder().encode(original);
    expect(decodeUtf8(bytes)).toBe(original);
    expect(contentHash(bytes)).toMatch(/^[0-9a-f]{64}$/);

    // Invalid continuation byte & truncated 2-byte sequence
    expect(() => decodeUtf8(new Uint8Array([0x41, 0x80, 0x42]))).toThrowError(DocumentParseError);
    expect(() => decodeUtf8(new Uint8Array([0xc3]))).toThrowError(DocumentParseError);
  });
});

describe("M3.5 — PDF limits & scanned/low-text warnings (§4.3, §8.3)", () => {
  const FULL_PAGE =
    "This page contains plenty of readable project text so it easily clears the fifty non-whitespace characters threshold.";

  it("rejects PDFs larger than 10 MB with file_too_large", async () => {
    const oversized = new Uint8Array(MAX_FILE_BYTES + 1);
    await expectParseErrorCode(extractPdf(oversized), "file_too_large");
  });

  it(`accepts exactly ${MAX_PDF_PAGES} pages and rejects ${MAX_PDF_PAGES + 1} pages with pdf_too_many_pages`, async () => {
    const fiftyPages = buildPdf(Array.from({ length: MAX_PDF_PAGES }, (_, i) => `Page ${i + 1}: ${FULL_PAGE}`));
    const ok = await extractPdf(fiftyPages);
    expect(ok.pageCount).toBe(MAX_PDF_PAGES);
    expect(ok.warnings).toEqual([]);
    expect(ok.skipAi).toBe(false);

    const fiftyOnePages = buildPdf(Array.from({ length: MAX_PDF_PAGES + 1 }, (_, i) => `Page ${i + 1}`));
    await expectParseErrorCode(extractPdf(fiftyOnePages), "pdf_too_many_pages");
  });

  it("warns low_text and sets skipAi=true when total non-whitespace chars < 20 (scanned PDF)", async () => {
    const scanned = buildPdf(["Scan", ""]);
    const result = await extractPdf(scanned);
    expect(result.pageCount).toBe(2);
    expect(result.nonWhitespaceChars).toBeLessThan(MIN_AI_TEXT_CHARS);
    expect(result.warnings).toEqual([{ code: "low_text", message: LOW_TEXT_MESSAGE }]);
    expect(result.skipAi).toBe(true);
  });

  it("warns low_text but keeps skipAi=false when chars/page < 50 yet total non-whitespace >= 20", async () => {
    // 25 non-whitespace chars on 1 page -> < 50/page (low_text) but >= 20 total (AI still runs).
    const sparse = buildPdf(["Review the budget draft ASAP now"]);
    const result = await extractPdf(sparse);
    expect(result.pageCount).toBe(1);
    expect(result.nonWhitespaceChars).toBeGreaterThanOrEqual(MIN_AI_TEXT_CHARS);
    expect(result.nonWhitespaceChars).toBeLessThan(50);
    expect(result.warnings).toEqual([{ code: "low_text", message: LOW_TEXT_MESSAGE }]);
    expect(result.skipAi).toBe(false);
  });

  it("rejects corrupt PDF bytes with pdf_unreadable and never mutates input bytes", async () => {
    const valid = buildPdf([FULL_PAGE]);
    const snapshot = valid.slice();
    await extractPdf(valid);
    expect(valid).toEqual(snapshot);

    await expectParseErrorCode(extractPdf(new TextEncoder().encode("%PDF-1.4\ncorrupt")), "pdf_unreadable");
  });

  it("builds a read-only Markdown Progress Summary for PDF/TXT exports", () => {
    const summary = buildProgressSummary({
      filename: "roadmap.pdf",
      documentId: DOC_ID,
      tasks: [
        makeTask("t1", "Kickoff meeting", "done", { milestoneLabel: "M1" }),
        makeTask("t2", "Draft budget", "todo", { milestoneLabel: null }),
      ],
      timeZone: "UTC",
      generatedAt: new Date("2026-12-01T12:00:00Z"),
      lastSyncedAt: new Date("2026-12-01T10:00:00Z"),
    });
    expect(summary).toContain("# Progress Summary — roadmap.pdf");
    expect(summary).toContain("**Done 1 / 2** · In progress 0 · To do 1 · Archived 0");
    expect(summary).toContain("## M1\n- [x] Kickoff meeting");
    expect(summary).toContain("## Ungrouped\n- [ ] Draft budget");
  });
});
