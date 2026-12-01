import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Core Invariant 3: src/lib/domain/* stays pure. Every import (type-only included)
 * must be another domain file, the plain sync types (`src/types/sync.ts`), or one of the
 * allowed packages. This blocks DB types, Supabase, React and Next.js from leaking into
 * the domain layer. The document parsers (M3.2) add remark/unpdf and `node:crypto` (SHA-256).
 */

const DOMAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/lib/domain");
const SYNC_TYPES = path.resolve(DOMAIN, "../../types/sync.ts");
const ALLOWED_PACKAGES = [
  "date-fns",
  "@date-fns/tz",
  "zod",
  "remark",
  "remark-gfm",
  "unist-util-visit",
  "mdast",
  "unpdf",
  "node:crypto",
];
const IMPORT_PATTERN =
  /(?:^|[\s;])(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return listFiles(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

function isAllowed(fromFile: string, specifier: string): boolean {
  if (ALLOWED_PACKAGES.some((pkg) => specifier === pkg || specifier.startsWith(`${pkg}/`))) return true;
  if (specifier.startsWith("@/lib/domain/") || specifier === "@/types/sync") return true;
  if (specifier.startsWith(".")) {
    const target = path.resolve(path.dirname(fromFile), specifier);
    return target === DOMAIN || target.startsWith(DOMAIN + path.sep) || target === SYNC_TYPES.replace(/\.ts$/, "");
  }
  return false;
}

const files = listFiles(DOMAIN);
const SYNC_TYPES_SOURCE = readFileSync(SYNC_TYPES, "utf8");

describe("domain purity", () => {
  it("finds the domain modules (the guard is not vacuous)", () => {
    const names = files.map((file) => path.basename(file));
    expect(names).toEqual(expect.arrayContaining([
      "dates.ts",
      "habit-streaks.ts",
      "goal-progress.ts",
      "markdown-parser.ts",
      "markdown-patcher.ts",
      "text-pdf-parser.ts",
      "reconciler.ts",
    ]));
  });

  it.each(files.map((file) => [path.relative(DOMAIN, file), file]))("%s imports only allowed modules", (_label, file) => {
    const source = readFileSync(file, "utf8");
    const offending = [...source.matchAll(IMPORT_PATTERN)]
      .map((match) => match[1] ?? match[2] ?? match[3] ?? "")
      .filter((specifier) => !isAllowed(file, specifier));
    expect(offending).toEqual([]);
  });

  it("src/types/sync.ts imports nothing but zod (domain modules may depend on it)", () => {
    const offending = [...SYNC_TYPES_SOURCE.matchAll(IMPORT_PATTERN)]
      .map((match) => match[1] ?? match[2] ?? match[3] ?? "")
      .filter((specifier) => specifier !== "zod");
    expect(offending).toEqual([]);
  });
});
