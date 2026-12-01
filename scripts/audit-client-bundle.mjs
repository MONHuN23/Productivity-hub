// Client-bundle secret audit (Task M5.3). Run after `npm run build`: npm run audit:bundle
//
// Scans everything a browser can download from a production build:
//   .next/static/**                       (JS/CSS chunks, build manifests)
//   .next/server/app/**/*.{html,rsc,body} (prerendered HTML and RSC payloads)
// and fails if it finds
//   1. the literal value of any server-only variable loaded from .env.local
//      (every non-NEXT_PUBLIC_* variable with a value of 8+ characters),
//   2. a server-only variable NAME (GEMINI_API_KEY, OPENAI_API_KEY, …),
//   3. a secret-shaped token (sb_secret_…, Google "AIza…" key, OpenAI "sk-…" key,
//      a JWT carrying the service_role claim), or
//   4. a NEXT_PUBLIC_* variable other than the two allowed public ones.
// Values are never printed: a hit shows the rule, the file and the match length.
// A positive control checks that the public Supabase URL IS inlined, so an empty
// or wrong scan directory cannot pass silently.
// Exit code: 0 = clean, 1 = findings, 2 = setup error (no build output).

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const ALLOWED_PUBLIC = new Set(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
const SERVER_ONLY_NAMES = ["GEMINI_API_KEY", "OPENAI_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "AI_DEFAULT_PROVIDER"];
const SHAPES = [
  ["Supabase secret key (sb_secret_)", /sb_secret_[A-Za-z0-9_-]{10,}/g],
  ["Google API key (AIza…)", /AIza[0-9A-Za-z_-]{35}/g],
  ["OpenAI key (sk-…)", /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g],
  // base64url of '"role":"service_role"' fragments as they appear inside a JWT payload
  ["JWT with service_role claim", /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*c2VydmljZV9yb2xl[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+/g],
];

function walk(dir, filter, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

const staticDir = join(ROOT, ".next", "static");
const serverAppDir = join(ROOT, ".next", "server", "app");
if (!existsSync(staticDir)) {
  console.error("Setup error: .next/static not found. Run `npm run build` first.");
  process.exit(2);
}

const files = [
  ...walk(staticDir, () => true),
  ...walk(serverAppDir, (f) => /\.(html|rsc|body)$/.test(f)),
];
const contents = files.map((f) => ({ file: relative(ROOT, f), text: readFileSync(f, "latin1") }));

const findings = [];
function scanLiteral(rule, needle) {
  for (const { file, text } of contents) {
    if (text.includes(needle)) findings.push(`${rule} — ${file}`);
  }
}

// 1. Server-only values: every variable NAMED in .env.local (values come from the
//    process env, which `--env-file=.env.local` filled; the file is read for names only).
const envFile = join(ROOT, ".env.local");
const projectVarNames = existsSync(envFile)
  ? [...readFileSync(envFile, "utf8").matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)].map((m) => m[1])
  : [];
const serverValueVars = projectVarNames
  .filter((name) => !name.startsWith("NEXT_PUBLIC_"))
  .map((name) => [name, process.env[name]])
  .filter(([, value]) => typeof value === "string" && value.trim().length >= 8);
for (const [name, value] of serverValueVars) scanLiteral(`value of ${name} (length ${value.trim().length})`, value.trim());

// 2. Server-only variable names
for (const name of SERVER_ONLY_NAMES) scanLiteral(`variable name ${name}`, name);

// 3. Secret-shaped tokens
for (const [rule, re] of SHAPES) {
  for (const { file, text } of contents) {
    for (const m of text.matchAll(re)) findings.push(`${rule} (match length ${m[0].length}) — ${file}`);
  }
}

// 4. Unexpected NEXT_PUBLIC_* variables (in .env.local or the process env)
const publicVars = [...new Set([...projectVarNames, ...Object.keys(process.env)])].filter((n) => n.startsWith("NEXT_PUBLIC_"));
for (const name of publicVars) {
  if (!ALLOWED_PUBLIC.has(name)) findings.push(`unexpected public variable ${name} in the environment (would be inlined if read)`);
}

// Positive control
const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const controlHits = publicUrl ? contents.filter(({ text }) => text.includes(publicUrl)).length : 0;

console.log(`Scanned ${contents.length} client-reachable files (${files.filter((f) => f.startsWith(staticDir)).length} in .next/static).`);
console.log(`Server-only values checked: ${serverValueVars.map(([n]) => n).join(", ") || "none loaded"}.`);
console.log(`Positive control (public Supabase URL inlined): ${controlHits > 0 ? `OK, ${controlHits} file(s)` : "NOT FOUND"}.`);

if (!publicUrl || controlHits === 0) {
  console.error("Setup error: positive control failed (env not loaded or build used different env). Result is not trustworthy.");
  process.exit(2);
}
if (findings.length > 0) {
  console.error(`\nFAIL — ${findings.length} finding(s):`);
  for (const f of findings) console.error(`  ${f}`);
  process.exit(1);
}
console.log("\nPASS — no server-only secrets, secret names or secret-shaped tokens in client-reachable build output.");
