/**
 * UTF-8 decoding, the `.txt` marker scanner and the read-only `unpdf` text
 * extractor with the PDF safety limits
 * (design doc `docs/design/document-sync-design.md` §1, §2, §4.3).
 *
 * Pure: no DB, React or Next.js imports. PDF bytes are copied before parsing and
 * never written anywhere; PDFs yield no deterministic items (all PDF tasks come
 * from the AI stage, M3.4).
 */
import { extractText, getDocumentProxy } from "unpdf";

import {
  DocumentParseError,
  MAX_EVIDENCE_CODE_POINTS,
  MAX_ITEMS_PER_DOC,
  MAX_SECTION_CODE_POINTS,
  finalizeItems,
  fingerprint,
  itemCountWarnings,
  normalizeTitle,
  toDisplayTitle,
  tooManyItemsError,
  truncateCodePoints,
} from "@/lib/domain/markdown-parser";
import type { ParsedItem, ParseResult, SyncStatus, SyncWarning } from "@/types/sync";

export const MAX_FILE_BYTES = 10_485_760;
export const MAX_PDF_PAGES = 50;
/** Non-whitespace chars per page below which a PDF looks scanned / image-only. */
export const LOW_TEXT_CHARS_PER_PAGE = 50;
/** Below this many non-whitespace chars in total the AI call is skipped. */
export const MIN_AI_TEXT_CHARS = 20;

export const LOW_TEXT_MESSAGE = "This PDF looks scanned or image-only. OCR is not supported in Phase 1.";

function fileTooLargeError(): DocumentParseError {
  return new DocumentParseError("file_too_large", "This file is larger than 10 MB.");
}

/**
 * §2 decoding for `.md` / `.txt`: strict UTF-8, BOM kept as `U+FEFF`, no EOL or
 * whitespace normalisation. Throws `DocumentParseError('invalid_encoding')`.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new DocumentParseError("invalid_encoding", "This file is not valid UTF-8 text.");
  }
}

// ---------------------------------------------------------------------------
// §4.3 .txt scanner
// ---------------------------------------------------------------------------

const TXT_HEADING = /^#{1,6}\s+(.+)$/s;
const TXT_BULLET = /^[-*•]\s*/;
const TXT_PATTERNS: readonly { pattern: RegExp; status: (match: RegExpExecArray) => SyncStatus }[] = [
  { pattern: /^\[( |x|X)\]\s+(.+)$/s, status: (match) => (match[1] === " " ? "todo" : "done") },
  { pattern: /^TODO\s*:\s*(.+)$/is, status: () => "todo" },
  { pattern: /^DONE\s*:\s*(.+)$/is, status: () => "done" },
];

/** Scans a decoded `.txt` document for `[ ]` / `[x]` / `TODO:` / `DONE:` lines (§4.3). Never patched. */
export function parseText(raw: string): ParseResult {
  const drafts: Omit<ParsedItem, "occurrence" | "refId">[] = [];
  let section: string | null = null;
  let skippedEmpty = 0;

  raw.split(/\r\n|\n|\r/).forEach((physical, index) => {
    const line = physical.replace(/^\s+/, "");
    const heading = TXT_HEADING.exec(line);
    if (heading) {
      section = toDisplayTitle(heading[1] ?? "", MAX_SECTION_CODE_POINTS) || null;
      return;
    }

    const body = line.replace(TXT_BULLET, "");
    for (const { pattern, status } of TXT_PATTERNS) {
      const match = pattern.exec(body);
      if (!match) continue;
      const title = toDisplayTitle(match[match.length - 1] ?? "");
      if (normalizeTitle(title) === "") {
        skippedEmpty += 1;
        return;
      }
      if (drafts.length >= MAX_ITEMS_PER_DOC) throw tooManyItemsError();
      drafts.push({
        origin: "text_marker",
        title,
        status: status(match),
        section,
        line: index + 1,
        page: null,
        evidence: truncateCodePoints(physical.trim(), MAX_EVIDENCE_CODE_POINTS),
        stateOffset: null,
        fingerprint: fingerprint(title),
        refHint: null,
        inManagedBlock: false,
      });
      return;
    }
  });

  return { items: finalizeItems(drafts), warnings: itemCountWarnings(skippedEmpty) };
}

// ---------------------------------------------------------------------------
// §4.3 .pdf extractor (strictly read-only)
// ---------------------------------------------------------------------------

export interface PdfExtraction {
  /** `--- page N ---` headed text, the value stored as `raw_text`. */
  rawText: string;
  pageCount: number;
  nonWhitespaceChars: number;
  /** `low_text` when the PDF looks scanned / image-only. */
  warnings: SyncWarning[];
  /** `true` when there is too little text to send to the AI (return `proposals: []`). */
  skipAi: boolean;
}

/** Throws `DocumentParseError` with `file_too_large`, `pdf_unreadable` or `pdf_too_many_pages`. */
export async function extractPdf(bytes: Uint8Array): Promise<PdfExtraction> {
  if (bytes.length > MAX_FILE_BYTES) throw fileTooLargeError();

  type PdfProxy = Awaited<ReturnType<typeof getDocumentProxy>>;
  let pdf: PdfProxy;
  try {
    // Copy: PDF.js may transfer/detach the buffer it is given; the caller's bytes stay untouched.
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch {
    throw new DocumentParseError("pdf_unreadable", "This PDF could not be read (it may be damaged or password-protected).");
  }

  try {
    const pageCount = pdf.numPages;
    if (pageCount > MAX_PDF_PAGES) {
      throw new DocumentParseError("pdf_too_many_pages", `This PDF has more than ${MAX_PDF_PAGES} pages.`);
    }

    let pages: string[];
    try {
      pages = (await extractText(pdf, { mergePages: false })).text;
    } catch {
      throw new DocumentParseError("pdf_unreadable", "The text of this PDF could not be extracted.");
    }

    const rawText = pages.map((text, index) => `--- page ${index + 1} ---\n${text.trim()}`).join("\n\n");
    if (new TextEncoder().encode(rawText).length > MAX_FILE_BYTES) throw fileTooLargeError();

    const nonWhitespaceChars = pages.reduce((sum, text) => sum + Array.from(text.replace(/\s+/g, "")).length, 0);
    const lowText = nonWhitespaceChars / Math.max(pageCount, 1) < LOW_TEXT_CHARS_PER_PAGE;
    return {
      rawText,
      pageCount,
      nonWhitespaceChars,
      warnings: lowText ? [{ code: "low_text", message: LOW_TEXT_MESSAGE }] : [],
      skipAi: nonWhitespaceChars < MIN_AI_TEXT_CHARS,
    };
  } finally {
    // Frees the PDF.js document and its worker-side resources.
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}
