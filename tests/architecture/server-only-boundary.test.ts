import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Static guard that stands in for the `server-only` package (not installed):
 * fails if any browser module can reach a server-only module through its
 * runtime imports. `import type` is ignored because it is erased at build time.
 *
 * Browser roots = every file starting with "use client", plus the modules
 * written for the browser (`BROWSER_MODULES`).
 */

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src");

/** Paths relative to src/. An entry ending in "/" covers the whole folder. */
const SERVER_ONLY = [
  "lib/server-env.ts",
  "lib/supabase/server.ts",
  "lib/supabase/session.ts",
  "lib/ai/",
  // M4.1 route logic; `lib/documents/{schemas,http}.ts` stay browser-safe for the M4.2 UI.
  "lib/documents/analyze-handler.ts",
  "lib/documents/apply-handler.ts",
  "lib/documents/export-handler.ts",
  "lib/documents/data.ts",
  "lib/documents/synthesis-handler.ts",
  "proxy.ts",
];
const BROWSER_MODULES = ["lib/env.ts", "lib/supabase/client.ts"];

const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
const IMPORT_PATTERN =
  /(?:^|[\s;])(?:import|export)\s+(type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const USE_CLIENT_PATTERN = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/;

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return listSourceFiles(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

const toSrcRelative = (file: string) => path.relative(SRC, file).split(path.sep).join("/");

function resolveImport(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(fromFile), specifier);
  else return null; // package import
  for (const extension of EXTENSIONS) {
    const candidate = base + extension;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`Unresolved import "${specifier}" in ${toSrcRelative(fromFile)}`);
}

function runtimeImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const resolved: string[] = [];
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    if (match[1]) continue; // `import type` / `export type`
    const target = resolveImport(file, match[2] ?? match[3] ?? "");
    if (target) resolved.push(target);
  }
  return resolved;
}

function isServerOnly(file: string): boolean {
  const relative = toSrcRelative(file);
  return SERVER_ONLY.some((entry) => (entry.endsWith("/") ? relative.startsWith(entry) : relative === entry));
}

/** Returns the import chain from `root` to the first server-only module it reaches, or null. */
function findServerOnlyChain(root: string): string[] | null {
  const visited = new Set<string>();
  const walk = (file: string, chain: string[]): string[] | null => {
    if (visited.has(file)) return null;
    visited.add(file);
    for (const target of runtimeImports(file)) {
      const next = [...chain, toSrcRelative(target)];
      if (isServerOnly(target)) return next;
      const found = walk(target, next);
      if (found) return found;
    }
    return null;
  };
  return walk(root, [toSrcRelative(root)]);
}

const files = listSourceFiles(SRC);
const clientFiles = files.filter((file) => USE_CLIENT_PATTERN.test(readFileSync(file, "utf8")));
const browserRoots = [...new Set([...clientFiles, ...BROWSER_MODULES.map((entry) => path.join(SRC, entry))])];

describe("server-only boundary", () => {
  it("finds the browser modules and resolves @/ imports (the guard is not vacuous)", () => {
    for (const entry of BROWSER_MODULES) expect(existsSync(path.join(SRC, entry))).toBe(true);
    const clientImports = runtimeImports(path.join(SRC, "lib/supabase/client.ts")).map(toSrcRelative);
    expect(clientImports).toContain("lib/env.ts");
  });

  it("detects a server-only module reachable through imports", () => {
    // server.ts -> env.ts is allowed; session.ts is itself server-only, so proxy.ts reaches it.
    expect(findServerOnlyChain(path.join(SRC, "proxy.ts"))).toEqual(["proxy.ts", "lib/supabase/session.ts"]);
  });

  it.each(browserRoots.map((file) => [toSrcRelative(file), file]))(
    "%s cannot reach a server-only module",
    (_label, file) => {
      expect(findServerOnlyChain(file)).toBeNull();
    },
  );
});
