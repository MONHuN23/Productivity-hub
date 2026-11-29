/**
 * `.md` checkbox extraction plus the shared title / fingerprint helpers
 * (design doc `docs/design/document-sync-design.md` §2, §3.1–§3.2, §4.1).
 *
 * Pure: no DB, React or Next.js imports. `node:crypto` is used only for SHA-256.
 * Every offset returned here indexes the stored `raw_text` exactly as decoded
 * (a leading BOM is stripped before parsing and its length added back).
 */
import { createHash } from "node:crypto";

import type { Heading, Html, ListItem, Nodes, Paragraph, PhrasingContent, Root } from "mdast";
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import { visit } from "unist-util-visit";

import type { DocumentParseErrorCode, ParsedItem, ParseResult, SyncStatus, SyncWarning } from "@/types/sync";

export const SYNC_START = "<!-- productivityhub:sync-start -->";
export const SYNC_END = "<!-- productivityhub:sync-end -->";
export const MAX_ITEMS_PER_DOC = 2000;
export const MAX_TITLE_CODE_POINTS = 300;
export const MAX_SECTION_CODE_POINTS = 80;
export const MAX_EVIDENCE_CODE_POINTS = 500;

/** Thrown for input the route must reject with HTTP 400 and the matching §8 error code. */
export class DocumentParseError extends Error {
  readonly code: DocumentParseErrorCode;

  constructor(code: DocumentParseErrorCode, message: string) {
    super(message);
    this.name = "DocumentParseError";
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// §3.1 – §3.2 titles, fingerprints, hashes
// ---------------------------------------------------------------------------

const CONTROL_OR_BIDI = /[\u0000-\u001F\u007F‪-‮⁦-⁩]/g;
const NOT_LETTER_OR_NUMBER = /[^\p{L}\p{N}]+/gu;
const PH_HINT = /^<!-- ph:([0-9a-f]{16}) -->$/;
/** §4.1: list marker, gap, then the checkbox; group 1 is the state char. */
const CHECKBOX_PREFIX = /^(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\]/;

/** Cuts to `max` code points without splitting a surrogate pair. */
export function truncateCodePoints(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join("");
}

/** §3.1 normalised form used for fingerprints and matching. Locale-independent. */
export function normalizeTitle(value: string): string {
  return value
    .normalize("NFKC")
    .replace(CONTROL_OR_BIDI, " ")
    .toLowerCase()
    .replace(NOT_LETTER_OR_NUMBER, " ")
    .trim();
}

/** §3.1 display form: control/bidi chars removed, whitespace collapsed, trimmed, cut to `max` code points. */
export function toDisplayTitle(value: string, max: number = MAX_TITLE_CODE_POINTS): string {
  return truncateCodePoints(value.replace(CONTROL_OR_BIDI, " ").replace(/\s+/g, " ").trim(), max).trim();
}

/** Lowercase-hex SHA-256 of a UTF-8 string or raw bytes. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** `content_hash` (§2): SHA-256 of the uploaded bytes. */
export function contentHash(bytes: Uint8Array): string {
  return sha256Hex(bytes);
}

/** §3.2 `source_fingerprint` of a display title. */
export function fingerprint(displayTitle: string): string {
  return sha256Hex(normalizeTitle(displayTitle));
}

/** §3.2 deterministic `refId` (`"ai:"` prefix for AI items is added by M3.4). */
export function deterministicRefId(itemFingerprint: string, occurrence: number): string {
  return `${itemFingerprint.slice(0, 16)}:${occurrence}`;
}

/**
 * Assigns `occurrence` / `refId` in document order and returns finished items.
 * Shared by the `.md` and `.txt` parsers.
 */
export function finalizeItems(drafts: readonly Omit<ParsedItem, "occurrence" | "refId">[]): ParsedItem[] {
  const seen = new Map<string, number>();
  return drafts.map((draft) => {
    const occurrence = seen.get(draft.fingerprint) ?? 0;
    seen.set(draft.fingerprint, occurrence + 1);
    return { ...draft, occurrence, refId: deterministicRefId(draft.fingerprint, occurrence) };
  });
}

/** Builds the aggregated warnings for skipped / unpatchable items (one entry per code). */
export function itemCountWarnings(skippedEmpty: number, unpatchable = 0): SyncWarning[] {
  const warnings: SyncWarning[] = [];
  if (skippedEmpty > 0) {
    warnings.push({
      code: "skipped_empty_items",
      message: `Skipped ${skippedEmpty} task line${skippedEmpty === 1 ? "" : "s"} with no readable title.`,
    });
  }
  if (unpatchable > 0) {
    warnings.push({
      code: "unpatchable_checkbox",
      message: `${unpatchable} checkbox${unpatchable === 1 ? "" : "es"} could not be located exactly and will not be updated on export.`,
    });
  }
  return warnings;
}

export function tooManyItemsError(): DocumentParseError {
  return new DocumentParseError(
    "too_many_items",
    `This document has more than ${MAX_ITEMS_PER_DOC} tasks. Split it into smaller files.`,
  );
}

// ---------------------------------------------------------------------------
// §4.1 Markdown AST extraction
// ---------------------------------------------------------------------------

/** Raw-string offsets of root-level managed-block markers, in document order. */
export interface SyncMarkers {
  starts: number[];
  ends: number[];
}

/** The well-formed managed block range `[start, end)` (end includes `SYNC_END`), or `null`. */
export function wellFormedBlock(markers: SyncMarkers): { start: number; end: number } | null {
  const [start] = markers.starts;
  const [end] = markers.ends;
  if (markers.starts.length !== 1 || markers.ends.length !== 1 || start === undefined || end === undefined) return null;
  return start < end ? { start, end: end + SYNC_END.length } : null;
}

const SKIPPED_TEXT_NODES = new Set(["html", "image", "imageReference", "code", "list"]);

/** §4.1 `textOf`: text + inlineCode, descending into emphasis/strong/delete/links; skips html/images/code/lists. */
function textOf(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type === "break") return " ";
  if (SKIPPED_TEXT_NODES.has(node.type)) return "";
  if (
    node.type === "heading" ||
    node.type === "paragraph" ||
    node.type === "emphasis" ||
    node.type === "strong" ||
    node.type === "delete" ||
    node.type === "link" ||
    node.type === "linkReference"
  ) {
    return node.children.map((child: PhrasingContent) => textOf(child)).join("");
  }
  return "";
}

/** The whole physical line containing `offset`, without its line ending. */
function physicalLine(raw: string, offset: number): string {
  const lineStart = raw.lastIndexOf("\n", offset - 1) + 1;
  const newline = raw.indexOf("\n", offset);
  const lineEnd = newline === -1 ? raw.length : newline;
  return raw.slice(lineStart, lineEnd).replace(/\r$/, "");
}

function refHintOf(paragraph: Paragraph): string | null {
  for (let i = paragraph.children.length - 1; i >= 0; i -= 1) {
    const child = paragraph.children[i];
    if (!child) continue;
    if (child.type === "text" && child.value.trim() === "") continue;
    if (child.type !== "html") return null;
    return PH_HINT.exec(child.value.trim())?.[1] ?? null;
  }
  return null;
}

function findMarkers(tree: Root, raw: string, bomLen: number): SyncMarkers {
  const markers: SyncMarkers = { starts: [], ends: [] };
  for (const node of tree.children) {
    if (node.type !== "html" || node.position?.start.offset === undefined) continue;
    const value = (node as Html).value.trim();
    const target = value === SYNC_START ? markers.starts : value === SYNC_END ? markers.ends : null;
    if (!target) continue;
    const nodeStart = node.position.start.offset + bomLen;
    target.push(raw.indexOf(value, nodeStart));
  }
  return markers;
}

function parseTree(raw: string): { tree: Root; bomLen: number } {
  const bomLen = raw.startsWith("﻿") ? 1 : 0;
  return { tree: remark().use(remarkGfm).parse(raw.slice(bomLen)), bomLen };
}

/** Root-level managed-block markers in `raw` (markers inside code fences or lists are ignored). */
export function findSyncMarkers(raw: string): SyncMarkers {
  const { tree, bomLen } = parseTree(raw);
  return findMarkers(tree, raw, bomLen);
}

/**
 * Parses a decoded `.md` document into checkbox `ParsedItem`s (§4.1).
 * Throws `DocumentParseError('too_many_items')` above `MAX_ITEMS_PER_DOC`.
 */
export function parseMarkdown(raw: string): ParseResult {
  const { tree, bomLen } = parseTree(raw);
  const block = wellFormedBlock(findMarkers(tree, raw, bomLen));
  const drafts: Omit<ParsedItem, "occurrence" | "refId">[] = [];
  let currentSection: string | null = null;
  let skippedEmpty = 0;
  let unpatchable = 0;

  visit(tree, (node) => {
    if (node.type === "heading") {
      currentSection = toDisplayTitle(textOf(node as Heading), MAX_SECTION_CODE_POINTS) || null;
      return;
    }
    if (node.type !== "listItem") return;
    const item = node as ListItem;
    if (typeof item.checked !== "boolean" || item.position?.start.offset === undefined) return;

    const firstChild = item.children[0];
    const paragraph = firstChild?.type === "paragraph" ? firstChild : null;
    const title = paragraph ? toDisplayTitle(textOf(paragraph)) : "";
    if (normalizeTitle(title) === "") {
      skippedEmpty += 1;
      return;
    }
    if (drafts.length >= MAX_ITEMS_PER_DOC) throw tooManyItemsError();

    const start = item.position.start.offset + bomLen;
    const prefix = CHECKBOX_PREFIX.exec(raw.slice(start, start + 64));
    const stateOffset = prefix ? start + prefix[0].length - 2 : null;
    if (stateOffset === null) unpatchable += 1;
    const inManagedBlock = block !== null && start > block.start && start < block.end;
    const status: SyncStatus = item.checked ? "done" : "todo";

    drafts.push({
      origin: "checkbox",
      title,
      status,
      section: currentSection,
      line: item.position.start.line,
      page: null,
      evidence: truncateCodePoints(physicalLine(raw, start).trim(), MAX_EVIDENCE_CODE_POINTS),
      stateOffset,
      fingerprint: fingerprint(title),
      refHint: inManagedBlock && paragraph ? refHintOf(paragraph) : null,
      inManagedBlock,
    });
  });

  return { items: finalizeItems(drafts), warnings: itemCountWarnings(skippedEmpty, unpatchable) };
}
