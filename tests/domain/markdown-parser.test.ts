import { describe, expect, it } from "vitest";

import {
  DocumentParseError,
  MAX_ITEMS_PER_DOC,
  SYNC_END,
  SYNC_START,
  deterministicRefId,
  findSyncMarkers,
  fingerprint,
  normalizeTitle,
  parseMarkdown,
  sha256Hex,
  toDisplayTitle,
} from "@/lib/domain/markdown-parser";

const LF = [
  "# Plan",
  "",
  "Intro prose.",
  "",
  "- [ ] Buy milk",
  "- [x] Write report",
  "  - [ ] Nested item",
  "",
  "## Phase 2",
  "",
  "* [X] Star bullet",
  "1. [ ] Ordered dot",
  "2) [x] Ordered paren",
  "-   [ ] Wide gap",
  "> - [ ] Quoted",
  "",
  "```",
  "- [ ] Inside code",
  "```",
  "",
].join("\n");
const CRLF = LF.replace(/\n/g, "\r\n");

describe("normalizeTitle / toDisplayTitle / fingerprint (§3.1–§3.2)", () => {
  it("applies NFKC, lowercases and collapses non-letters", () => {
    expect(normalizeTitle("  Ｆｉｘ — the BUG!!  ")).toBe("fix the bug");
    expect(normalizeTitle("Café‮evil\u0007 2")).toBe("café evil 2");
    expect(normalizeTitle("!!! ---")).toBe("");
  });

  it("display title strips control/bidi chars, collapses whitespace, caps 300 code points", () => {
    expect(toDisplayTitle("  a‮\tb\n c ")).toBe("a b c");
    const long = "😀".repeat(400);
    expect(Array.from(toDisplayTitle(long))).toHaveLength(300);
  });

  it("fingerprint is the SHA-256 hex of the normalised title", () => {
    expect(fingerprint("Fix the bug")).toBe(sha256Hex("fix the bug"));
    expect(fingerprint("fix   THE bug!")).toBe(fingerprint("Fix the bug"));
    expect(fingerprint("x")).toMatch(/^[0-9a-f]{64}$/);
    expect(deterministicRefId(fingerprint("x"), 2)).toBe(`${fingerprint("x").slice(0, 16)}:2`);
  });
});

describe("parseMarkdown (§4.1)", () => {
  it("extracts every checkbox outside code with titles, status, sections and lines", () => {
    const { items, warnings } = parseMarkdown(LF);
    expect(warnings).toEqual([]);
    expect(items.map((item) => [item.title, item.status, item.section, item.line])).toEqual([
      ["Buy milk", "todo", "Plan", 5],
      ["Write report", "done", "Plan", 6],
      ["Nested item", "todo", "Plan", 7],
      ["Star bullet", "done", "Phase 2", 11],
      ["Ordered dot", "todo", "Phase 2", 12],
      ["Ordered paren", "done", "Phase 2", 13],
      ["Wide gap", "todo", "Phase 2", 14],
      ["Quoted", "todo", "Phase 2", 15],
    ]);
    expect(items.every((item) => item.origin === "checkbox" && !item.inManagedBlock && item.refHint === null)).toBe(true);
  });

  it.each([
    ["LF", LF],
    ["CRLF", CRLF],
  ])("stateOffset points at the state char in the raw string (%s)", (_label, raw) => {
    const { items } = parseMarkdown(raw);
    for (const item of items) {
      expect(item.stateOffset).not.toBeNull();
      const offset = item.stateOffset!;
      expect(raw[offset - 1]).toBe("[");
      expect(raw[offset + 1]).toBe("]");
      expect(raw[offset] === " ").toBe(item.status === "todo");
    }
  });

  it("evidence is the whole trimmed physical line (no CR)", () => {
    const { items } = parseMarkdown(CRLF);
    expect(items[2]?.evidence).toBe("- [ ] Nested item");
    expect(items[7]?.evidence).toBe("> - [ ] Quoted");
  });

  it("offsets include a leading BOM", () => {
    const raw = "﻿- [ ] One\n- [x] Two\n";
    const { items } = parseMarkdown(raw);
    expect(items.map((item) => item.stateOffset)).toEqual([4, 14]);
    expect(raw[4]).toBe(" ");
    expect(raw[14]).toBe("x");
    expect(items[0]?.line).toBe(1);
  });

  it("builds titles from text, code, emphasis and link text only", () => {
    const raw = "- [ ] Fix **the** `bug` in [docs](http://x)  ![img](y.png) <!-- note -->\n  and more\n";
    expect(parseMarkdown(raw).items[0]?.title).toBe("Fix the bug in docs and more");
  });

  it("numbers duplicate titles by occurrence", () => {
    const { items } = parseMarkdown("- [ ] Same\n- [x] same!\n- [ ] Other\n");
    expect(items.map((item) => item.occurrence)).toEqual([0, 1, 0]);
    expect(items[0]?.fingerprint).toBe(items[1]?.fingerprint);
    expect(items[1]?.refId).toBe(`${items[1]?.fingerprint.slice(0, 16)}:1`);
  });

  it("skips items without a readable title and warns", () => {
    const { items, warnings } = parseMarkdown("- [ ] !!!\n- [ ] <!-- only html -->\n- [ ] Real\n");
    expect(items.map((item) => item.title)).toEqual(["Real"]);
    expect(warnings.map((warning) => warning.code)).toEqual(["skipped_empty_items"]);
  });

  it("marks managed-block items and reads their ph: hints", () => {
    const raw = [
      "- [ ] Outside",
      "",
      SYNC_START,
      "## ProductivityHub Synced Tasks",
      "",
      "- [x] Inside <!-- ph:0123456789abcdef -->",
      "- [ ] No hint",
      SYNC_END,
      "",
    ].join("\n");
    const { items } = parseMarkdown(raw);
    expect(items.map((item) => [item.title, item.inManagedBlock, item.refHint])).toEqual([
      ["Outside", false, null],
      ["Inside", true, "0123456789abcdef"],
      ["No hint", true, null],
    ]);
  });

  it("finds root-level markers only (not inside code fences or lists)", () => {
    const raw = ["```", SYNC_START, "```", `- ${SYNC_END}`, SYNC_START, "x", "", SYNC_END, ""].join("\n");
    const markers = findSyncMarkers(raw);
    expect(markers.starts).toEqual([raw.lastIndexOf(SYNC_START)]);
    expect(markers.ends).toEqual([raw.lastIndexOf(SYNC_END)]);
  });

  it(`rejects more than ${MAX_ITEMS_PER_DOC} items with too_many_items`, () => {
    const raw = Array.from({ length: MAX_ITEMS_PER_DOC + 1 }, (_, i) => `- [ ] Task ${i}`).join("\n");
    expect(() => parseMarkdown(raw)).toThrowError(DocumentParseError);
    try {
      parseMarkdown(raw);
    } catch (error) {
      expect((error as DocumentParseError).code).toBe("too_many_items");
    }
  });
});
