import { describe, expect, it } from "vitest";
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import { visit } from "unist-util-visit";
import type { ListItem, Root } from "mdast";

const LF = "# Plan\n\n- [ ] Buy milk\n- [x] Write report\n  - [ ] Nested item\n\nText\n";
const CRLF = LF.replace(/\n/g, "\r\n");

function checkboxes(md: string) {
  const tree = remark().use(remarkGfm).parse(md) as Root;
  const out: { checked: boolean; start: number; end: number; line: number }[] = [];
  visit(tree, "listItem", (n: ListItem) => {
    if (typeof n.checked === "boolean" && n.position) {
      out.push({
        checked: n.checked,
        start: n.position.start.offset!,
        end: n.position.end.offset!,
        line: n.position.start.line,
      });
    }
  });
  return out;
}

describe("remark-gfm checkbox offsets (spike M0.2)", () => {
  it("finds all 3 checkboxes in LF and CRLF", () => {
    expect(checkboxes(LF)).toHaveLength(3);
    expect(checkboxes(CRLF)).toHaveLength(3);
  });

  it("offsets index the raw string: slice starts at '- [' in both", () => {
    for (const md of [LF, CRLF]) {
      for (const c of checkboxes(md)) {
        expect(md.slice(c.start, c.start + 5)).toMatch(/^- \[[ x]\]$/);
      }
    }
  });

  it("CRLF offsets differ from LF by one per preceding line break", () => {
    const lf = checkboxes(LF);
    const crlf = checkboxes(CRLF);
    crlf.forEach((c, i) => expect(c.start).toBe(lf[i]!.start + (c.line - 1)));
  });

  it("patching the checkbox char by offset preserves CRLF line endings", () => {
    const first = checkboxes(CRLF)[0]!;
    const pos = first.start + 3; // the char inside [ ]
    const patched = CRLF.slice(0, pos) + "x" + CRLF.slice(pos + 1);
    expect(patched.split("\r\n")).toHaveLength(CRLF.split("\r\n").length);
    expect(patched).not.toMatch(/(?<!\r)\n/);
    expect(patched).toContain("- [x] Buy milk\r\n");
  });
});
