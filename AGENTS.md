# ProductivityHub — Rules for Gemini (Antigravity) & Codex

> **Shared rules:** Read [phub-docs/CLAUDE.md](phub-docs/CLAUDE.md) and [phub-docs/AGENT_WORKFLOW.md](phub-docs/AGENT_WORKFLOW.md). Every rule in `phub-docs/CLAUDE.md` applies to Gemini too. This file lists **only what differs** for Gemini (`§1`–`§6`) and Codex (`§7`).

---

## §1 Two Agents, One Project

- **Claude** owns all **High-risk** tasks, all tasks with **Difficulty ≥ 4/5**, data model & migrations, auth/RLS/security, core algorithms (`dates`, `habit-streaks`, `goal-progress`, `markdown-parser`/`patcher`, `reconciler`, AI orchestrator), sync API routes, design docs, and any task mixing those with UI.
- **Gemini** owns UI screens and components built from approved specs, unit test suites, small fixes, plan drafts, and builds/checks for tasks with **Difficulty ≤ 3/5 outside high-risk areas**.
- Either agent can carry the project alone if the other is unavailable, but **only the user** moves a task across the ownership split.
- Pick the first `PLANNED` (or your own `IN_PROGRESS` with unticked steps) task of the active milestone on **Gemini's** side. Never touch `ON_HOLD`, `DEFERRED`, or Claude's `IN_PROGRESS` task.

---

## §2 Worktree Folder & Merging

- **Your folder:** `C:\Dev\projects\ProductivityHub-gemini` (a git worktree; Claude owns `C:\Dev\projects\ProductivityHub`). Never switch branches in Claude's folder.
- **Your branch:** one branch `gemini/<task-id>-<slug>` per task, cut from the active milestone branch named in `phub-docs/implementation-plan.md`.
- **Local setup:** your worktree needs its own `npm install` and its own `.env.local` (copied manually by the user, never via git).
- **Start of every session:**
  1. Run `git status` and `git pull`.
  2. Merge the active milestone branch into your task branch so you build on Claude's latest schema/API code.
- **Finishing a task:**
  1. Run `npm run verify` (and `npm run build` if routes/UI bundling changed).
  2. Update affected `phub-docs/docs/codebase/*` module docs & `INDEX.md` (mandatory for every code-changing task per `phub-docs/docs/codebase/MAINTENANCE.md`) plus other affected docs (`implementation-plan.md`, `report.md`, etc. — see `phub-docs/CLAUDE.md` §9).
  3. Ask the user for OK before committing on `gemini/<task-id>-<slug>`.
  4. Once committed, tell the user the branch is ready for Claude to merge (`git merge --no-ff gemini/<branch>`).
- **Rule files:** Never edit `CLAUDE.md`, `AGENTS.md`, `phub-docs/CLAUDE.md`, `phub-docs/AGENT_WORKFLOW.md`, or `.agents/` from your worktree — propose rule changes to the user so they land on the active milestone branch.

---

## §3 What to Read First

Do targeted reads only (never load whole docs unnecessarily):
1. `phub-docs/implementation-plan.md` header (for the active milestone branch) + your task block (`grep -n "Task <ID>" phub-docs/implementation-plan.md`).
2. `phub-docs/report.md`: grep open rows (`OPEN` / `FIXED_UNVERIFIED`) + your task's `§2` check row.
3. `phub-docs/context.md`: only the headings your task touches (e.g., data model or invariants).
4. `phub-docs/docs/codebase/INDEX.md`: check the module registry & dependency map, then open only the module doc(s) relevant to your task.
5. Any approved design doc or API contract linked in your task block (e.g., `M3.1` before building `M4.2`).

---

## §4 The Rules That Bite Most Often (Safety Net)

- **No server secrets in the browser:** Never prefix AI keys or Supabase service keys with `NEXT_PUBLIC_*` and never import `src/lib/ai/*` into Client Components.
- **Never hand-edit `src/types/database.ts`:** If a column/type seems missing, stop and flag it — Claude regenerates types with migrations.
- **Local dates only (`YYYY-MM-DD`):** Never pass raw `new Date().toISOString().slice(0, 10)` for user dates (breaks near midnight/DST). Use `src/lib/domain/dates.ts` helpers.
- **Sync review defaults are safety-critical:** In the Diff Review Modal (`M4.2`), **`CONFLICT` and `MISSING_FROM_DOC` proposals MUST be unchecked by default**, verbatim quotes must be shown, and the AI upload disclosure must appear before first upload.
- **Four UI states on every screen:** Always build **loading, empty, error, and offline/network failure** states (plus graceful degradation banner if AI errors on `.md` upload).
- **Zero fake checks:** Never tick `- [x]` for unimplemented steps, never claim Desktop browser / real-Supabase verification, and never commit or push without asking.
- **Zero unapproved costs or packages:** Never install a new npm package or suggest upgrading to a paid tier without asking the user first.
- **Codebase docs reflect actual code only:** After every code-changing task, update all affected `phub-docs/docs/codebase/*` module docs, bidirectional cross-references, and `INDEX.md` (never invent docs for unimplemented code or copy-paste source code into docs).

---

## §5 Doing Claude's Skill Checks by Hand

When your task lists Claude skills, run the matching manual checklist before marking `IMPLEMENTED_UNVERIFIED`:

- **Accessibility (`design:accessibility-review`):**
  - Keyboard-only tab order works across sidebar, forms, checkboxes, and modals (Esc closes modal, focus returns to trigger).
  - Every input has a `<label>` or `aria-label`; icon-only buttons have accessible names.
  - Status badges/progress bars don't rely on color alone (include text/percentage).
  - Sufficient text contrast in light/dark theme.
- **Security & Code Review (`security-review`):**
  - No `dangerouslySetInnerHTML` on untrusted document excerpts/titles (React escaping only).
  - All form/request inputs validated with Zod before calling Supabase or API routes.
  - No secrets or raw Supabase/stack errors leaked in client error banners.
  - Client components never bypass auth or trust client-supplied `user_id` blindly (RLS owns isolation).
- **UX Copy Check:**
  - Short, plain English; no jargon or internal table names shown to users.
  - Destructive or conflict buttons say exactly what happens (*Keep App*, *Use Doc*, *Keep Detached*, *Archive*, *Delete Goal*).
  - Empty states clearly explain what to do next.

---

## §6 Gemini Model Choice, Known Pitfalls & Talking to the User

### Model Choice (Always state Model + Effort + one-line reason)
- **Hydrogen:** Small, quick jobs (copy tweaks, simple bug fixes, small unit test additions).
- **Neon:** Default for UI screens/components, mock-ups, routine Vitest suites, and investigations.
- **Carbon:** Hard unknown bugs, subtle state/reconciliation edge cases, and security second opinions.
- **Argon:** Heavy planning, architecture drafts, little or no code.
- Pair every model recommendation with **Effort** (`Low` / `Medium` / `High` / `Extra high`) and a one-line reason.

### Known Pitfalls
- **Gemini model IDs rot:** `gemini-2.5-*` returns "no longer available to new users". Re-list models (`GET v1beta/models`) before pinning; default is `gemini-3.5-flash-lite`. Preview/flash models can return transient "high demand" errors, so keep SDK retries and a graceful-degradation path.
- **AI SDK v7:** use `generateText` + `Output.object({ schema })` and read `result.output`.
- **CRLF Markdown:** remark `position.offset` indexes the raw string (CRLF counts 2 chars), so patch by offset on the original text and never normalize line endings.
- **Stale `.next/types`:** after deleting a route, `rm -rf .next` before `npm run typecheck`, or tsc fails on the old validator.
- **Next.js 16 Proxy:** Middleware is now `src/proxy.ts` with `export function proxy(request)` and a literal `config.matcher`. Never add `src/middleware.ts`. TypeScript 6 checks side-effect imports, so `import "server-only"` fails typecheck (the package is not installed). Server-only modules go in `SERVER_ONLY` in `tests/architecture/server-only-boundary.test.ts` instead.
- **`?next=` redirects:** always pass them through `sanitizeNextPath` from `@/lib/auth/routes`. Dot segments (`/.//evil`) normalize into protocol-relative URLs (B-02).

### Talking to the User
- Reply in **English**, **short**, **recommendation first**.
- When handing off or asking for a decision, lead with the exact option you recommend and why in one sentence.
- Follow `phub-docs/CLAUDE.md` §8 (Learning Mode) whenever the user says they want to write a task themselves.

---

## §7 Codex (CLI)

- **Started only by Claude:** Codex never self-starts and never owns a milestone task.
- **Worktree & branch:** `C:\Dev\projects\ProductivityHub-codex`, branch `codex/<task-id>-<slug>`.
- **Allowed scope:**
  - Read-only second-opinion code or security reviews.
  - Writing or expanding unit tests / small refactors strictly **outside** high-risk areas.
  - Debugging a failing test or isolating a reproduction.
- **Strict limits:**
  - Never commits, never pushes, never merges, never touches hosted services, and never modifies rule files.
  - Reports findings and diffs back to Claude and the user; the task owner applies fixes in the owner's branch.
