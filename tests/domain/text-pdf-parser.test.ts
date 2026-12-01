import { describe, expect, it } from "vitest";

import { DocumentParseError, fingerprint } from "@/lib/domain/markdown-parser";
import {
  LOW_TEXT_MESSAGE,
  MAX_FILE_BYTES,
  decodeUtf8,
  extractPdf,
  parseText,
} from "@/lib/domain/text-pdf-parser";

import { buildPdf } from "../helpers/pdf";

async function parseError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DocumentParseError) return error.code;
    throw error;
  }
  throw new Error("expected a DocumentParseError");
}

const LONG_LINE = "This page has a sentence that is clearly long enough to count as real text content.";

describe("decodeUtf8 (§2)", () => {
  it("keeps a BOM and line endings exactly", () => {
    const text = "﻿a\r\nb\n";
    expect(decodeUtf8(new TextEncoder().encode(text))).toBe(text);
  });

  it("rejects invalid UTF-8 with invalid_encoding", () => {
    expect(() => decodeUtf8(new Uint8Array([0x61, 0xff, 0x62]))).toThrowError(
      expect.objectContaining({ code: "invalid_encoding" }),
    );
  });
});

describe("parseText (§4.3)", () => {
  it("finds checkbox, TODO and DONE lines with sections, bullets and 1-indexed lines", () => {
    const raw = [
      "﻿# Setup",
      "[ ] Install tools",
      "  - [x] Clone repo",
      "• todo : write docs",
      "Done: ship v1",
      "## Later",
      "* TODO: Refactor",
      "not a task [ ] here",
      "[x]no space",
      "TODO:   ",
    ].join("\r\n");
    const { items, warnings } = parseText(raw);
    expect(items.map((item) => [item.title, item.status, item.section, item.line, item.origin])).toEqual([
      ["Install tools", "todo", "Setup", 2, "text_marker"],
      ["Clone repo", "done", "Setup", 3, "text_marker"],
      ["write docs", "todo", "Setup", 4, "text_marker"],
      ["ship v1", "done", "Setup", 5, "text_marker"],
      ["Refactor", "todo", "Later", 7, "text_marker"],
    ]);
    expect(items[1]?.evidence).toBe("- [x] Clone repo");
    expect(items.every((item) => item.stateOffset === null && item.page === null && !item.inManagedBlock)).toBe(true);
    expect(items[0]?.fingerprint).toBe(fingerprint("Install tools"));
    expect(warnings.map((warning) => warning.code)).toEqual(["skipped_empty_items"]);
  });

  it("splits on LF, CRLF and lone CR", () => {
    expect(parseText("TODO: a\rTODO: b\nTODO: c\r\nTODO: d").items.map((item) => item.line)).toEqual([1, 2, 3, 4]);
  });

  it("numbers duplicates by occurrence", () => {
    expect(parseText("TODO: Same\nDONE: same").items.map((item) => item.refId.split(":")[1])).toEqual(["0", "1"]);
  });
});

describe("extractPdf (§4.3)", () => {
  it("extracts page-headed text without warnings and leaves the input bytes untouched", async () => {
    const bytes = buildPdf([LONG_LINE, `${LONG_LINE} Page two.`]);
    const copy = bytes.slice();
    const result = await extractPdf(bytes);
    expect(result.pageCount).toBe(2);
    expect(result.rawText).toMatch(/^--- page 1 ---\nThis page has a sentence[^\n]*\n\n--- page 2 ---\n/);
    expect(result.warnings).toEqual([]);
    expect(result.skipAi).toBe(false);
    expect(bytes).toEqual(copy);
  });

  it("warns low_text for scanned-looking PDFs and skips AI below 20 chars", async () => {
    const result = await extractPdf(buildPdf(["tiny", ""]));
    expect(result.warnings).toEqual([{ code: "low_text", message: LOW_TEXT_MESSAGE }]);
    expect(result.nonWhitespaceChars).toBe(4);
    expect(result.skipAi).toBe(true);
  });

  it("rejects more than 50 pages before extracting text", async () => {
    const pages = Array.from({ length: 51 }, (_, i) => `Page ${i}`);
    expect(await parseError(extractPdf(buildPdf(pages)))).toBe("pdf_too_many_pages");
  });

  it("rejects unreadable bytes with pdf_unreadable", async () => {
    expect(await parseError(extractPdf(new TextEncoder().encode("not a pdf at all")))).toBe("pdf_unreadable");
  });

  it("rejects files over 10 MB with file_too_large", async () => {
    expect(await parseError(extractPdf(new Uint8Array(MAX_FILE_BYTES + 1)))).toBe("file_too_large");
  });
});
