# ProductivityHub — Rules for Claude

> **Project:** ProductivityHub (`phub`) — Personal Life OS + AI Project Document Intelligence (Phase 1: Desktop Web prototype; Phase 2: Android-only WebAPK companion).
> **Workflow & Git details:** See [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md).

---

## §1 Read First (Targeted Reads Only)

Do not read whole docs blindly. At the start of a session, read only what the active task needs:

1. **Open bugs & checks (`phub-docs/report.md`):** grep open rows only (`OPEN` or `FIXED_UNVERIFIED`), plus the current task's row in `§2`.
2. **Workflow (`phub-docs/AGENT_WORKFLOW.md`):** check `§2` (task status flow), `§3` (git/merge rules), and `§5` (checks) as needed.
3. **Active task (`phub-docs/implementation-plan.md`):** read the header (for the active milestone branch) and locate the task block with `grep -n "Task <ID>" phub-docs/implementation-plan.md`, then read only that block.
4. **Architecture & invariants (`phub-docs/context.md`):** read only the headings relevant to the task (data model, invariants, pinned versions, privacy/security, or current status).
5. **Codebase map (`phub-docs/docs/codebase/INDEX.md`):** read the central index and dependency map first, then open only the specific module doc(s) touched by your task (once code exists).
6. **Session start git check:** run `git status`, `git pull`, and list finished Gemini branches (`git branch --no-merged`) to inform the user.

---

## §2 Never

- **Secrets:** Never commit, log, or print `.env.local`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or user tokens. Never expose server-only keys via `NEXT_PUBLIC_*`.
- **Git without asking:** Never commit, push, merge, force-push, `reset --hard`, `git clean`, rewrite history, or delete branches without the user's explicit OK.
- **Fake verification:** Never claim browser, real-Supabase, live-AI, or Android device verification — only the user confirms real-world checks. Never tick a step (`- [x]`) that is not implemented in code.
- **Hosted / production actions:** Never push remote Supabase migrations, edit hosted env vars, or deploy to Vercel without per-action OK from the user.
- **Costs & dependencies:** Never enable paid tiers (Supabase Pro, Vercel Pro, paid Gemini/OpenAI billing) or add new npm dependencies without explicit user approval. Keep the prototype **$0 by default**.
- **AI & data safety (ProductivityHub-specific):**
  - Never let AI write directly to PostgreSQL — every extracted or changed task must go through the Human Review & Approve Modal first.
  - Never silently delete tasks missing from a re-uploaded document (`MISSING_FROM_DOC` stays unchecked by default).
  - Never mutate binary `.pdf` files or auto-overwrite local source files (PDFs are strictly read-only; `.md` export produces a downloaded patched file).
  - Never bypass Postgres RLS with a service-role key inside user-facing routes or Server Actions.
  - Never send private documents to Gemini without showing the clear AI upload disclosure first (and note the Free Tier training caveat in `context.md` §3 before public/sensitive use).
- **Stale or invented codebase docs:** Never document planned-but-unimplemented code in `phub-docs/docs/codebase/`, never duplicate source code in module docs, and never skip updating affected codebase docs and `INDEX.md` after a code-changing task.

---

## §3 Builds and Tests

- **Single verify command:** `npm run verify` — runs `typecheck` (`tsc --noEmit`), `lint` (`eslint` / `next lint`), and `test` (`vitest run`).
- **Pre-merge / milestone build:** run `npm run build` before finishing a task that changes routes, Next.js config, bundling (`unpdf` / `remark`), or before merging a Gemini branch.
- **Fast, offline unit tests:** keep Vitest tests pure and offline (mock AI providers; no Docker or live API keys required for `npm run verify`).
- **Machine limits:** Primary machine is a single Windows PC (`C:\Dev\projects\ProductivityHub`). Avoid heavy background daemons or requiring local Docker containers for routine verification — use the remote Supabase Free dev project directly unless the user enables local Supabase CLI later.
- Always report exact command outputs and test counts (e.g., `24 passed, 0 failed`).

---

## §4 Coding Rules

- **TypeScript strictness:** `"strict": true`. Avoid `any` (use `unknown` + narrowing or Zod). Keep pure functions typed end-to-end.
- **Validate every boundary:** Use **Zod** for all API route inputs, Server Action payloads, environment config parsing, and Vercel AI SDK v6 structured outputs (`Output.object({ schema })`).
- **Generated types are read-only:** Never edit `src/types/database.ts` by hand. Regenerate via Supabase CLI (`supabase gen types typescript ...`) and commit the migration + regenerated types in the same commit.
- **Folder & feature structure:**
  - `src/lib/domain/*` — Pure TypeScript domain logic (`dates.ts`, `habit-streaks.ts`, `goal-progress.ts`, `markdown-parser.ts`, `markdown-patcher.ts`, `text-pdf-parser.ts`, `reconciler.ts`). **Zero DB, React, or Next.js imports.** 100% unit-testable.
  - `src/lib/ai/*` — Server-only Vercel AI SDK v6 provider factory, Zod schemas, and document analysis orchestrator. Wrap untrusted document text in `<untrusted_document>...</untrusted_document>`.
  - `src/lib/supabase/*` — Browser and server Supabase clients (`@supabase/ssr`).
  - `src/components/<feature>/*` — Feature-scoped UI (`layout`, `life-areas`, `goals`, `habits`, `tasks`, `projects`, `calendar`, `dashboard`).
  - `src/app/(auth)/*`, `src/app/(app)/*`, `src/app/api/*` — Next.js App Router pages and API routes.
- **Data-layer rules:**
  - Use `@supabase/ssr` + `@supabase/supabase-js` so the user JWT is forwarded automatically and Postgres RLS (`auth.uid() = user_id`) enforces isolation on all 9 tables.
  - Store all user-facing calendar dates (`due_date`, `target_date`, `habit_logs.completed_date`) as PostgreSQL `DATE` (`YYYY-MM-DD`) computed in the user's IANA timezone — never UTC-shifted timestamps.
  - Keep Phase 1 lean: no Storage buckets, no `auth.users` triggers, no custom PL/pgSQL RPCs, no Realtime WebSockets.

---

## §5 UI / UX Rules

- **Audience & language:** Personal solo Life OS tool. App UI is **English-only**. Phase 1 targets **Desktop viewports (`≥ 1024px`)** with a persistent left sidebar and spacious tables/modals.
- **Accessibility:** Use semantic HTML, visible focus rings, keyboard-operable dialogs/forms (shadcn/ui primitives), labelled icon buttons, and readable contrast.
- **Wording:** Short, plain English. High-trust sync actions must use unmistakable labels: *Keep App*, *Use Doc*, *Keep Detached*, *Archive*, *Apply Selected*, *Export Updated Markdown*, *Export Progress Summary (.md)*. Show a short AI privacy disclosure before first document upload.
- **Required view states:** Every data screen and modal must handle all four states cleanly:
  1. **Loading** (skeleton or clear spinner, disabled submit buttons to prevent double-writes)
  2. **Empty** (helpful prompt + primary action, e.g., one-click *"Add Starter Areas"* on `/goals`)
  3. **Error** (actionable plain-English error with retry; never silent failure or raw stack traces)
  4. **Offline / network failure** (clear connectivity message; never pretend a failed write succeeded)
- **Graceful AI degradation:** If the AI provider errors (429/500/network) on a `.md` upload, still surface deterministic `remark` checkboxes for review with a visible warning banner.

---

## §6 Audit Docs Workflow

- **`phub-docs/report.md`:** Tracks bugs/findings (`B-01`, `B-02`, …) and per-task user device checks (`§2`).
  - Finding statuses: `OPEN` → `FIXED_UNVERIFIED` → `FIXED` → `CLOSED`.
  - Only move to `FIXED` / `CLOSED` after user confirmation when real-world verification is needed.
- **`phub-docs/docs/audit-history.md`:** Append-only numbered log (`§1`, `§2`, …) for code reviews, security/RLS checks, design reviews, and bug investigations. **Never rewrite past sections.** (The sole exception is renumbering merged-in sections during a git conflict per `AGENT_WORKFLOW.md` §3.)
- Link every finding row in `report.md` to its `History §` entry in `audit-history.md`.

---

## §7 Two Machines

- Primary machine: User's Windows PC (`C:\Dev\projects\ProductivityHub`).
- If the user occasionally switches to a second machine:
  1. Always run `git status` and `git pull` before editing anything, and confirm you are on the active milestone branch (see `phub-docs/implementation-plan.md`).
  2. Never copy `.env.local` via git — the user copies it manually per machine and per worktree.
  3. Re-run `npm install` whenever `package-lock.json` changed on the other machine.

---

## §8 Learning Mode

The user is a CS student. When the user says they want to write a task (or part of a task) themselves, switch immediately into **Tutor Mode**:

1. **Hints general → specific:** Start with high-level design pointers or the exact concept/API to look up. Narrow down only if they ask for a stronger hint.
2. **No solution code** unless the user explicitly says `"show me"`.
3. **PR-style review:** When they share their code, review it in three clear buckets — **Must** (bugs, security, broken invariants), **Should** (clarity, edge cases, typing), **Nice** (polish) — and explain the **why** for every item.

---

## §9 Knowledge Maintenance (End of Every Task)

At the end of every task, update **only** the docs affected by the change:

- `phub-docs/docs/codebase/*` & `phub-docs/docs/codebase/INDEX.md` (**mandatory on every code-changing task**): create/update affected module docs using [TEMPLATE.md](docs/codebase/TEMPLATE.md), keep bidirectional `Dependencies` / `Dependent Modules` links and the `INDEX.md` registry + Mermaid dependency graph in sync with actual code per [MAINTENANCE.md](docs/codebase/MAINTENANCE.md). Never mark a code-changing task `IMPLEMENTED_UNVERIFIED` before this is done.
- `phub-docs/implementation-plan.md`: tick completed `- [x]` steps and update task status line (`IMPLEMENTED_UNVERIFIED` with exact test counts, or `COMPLETED` after user confirmation). Keep `"Last Updated"` to **one sentence** (newest change only).
- `phub-docs/report.md`: add/update any finding rows and the task's `§2` device check status.
- `phub-docs/docs/implementation-history.md`: when a task becomes `COMPLETED`, move the task block verbatim here and add a one-line summary to `implementation-plan.md` §2.
- `phub-docs/docs/audit-history.md`: append a new `§<n>` section only if an audit, review, or bug fix occurred.
- `phub-docs/context.md`: update **only** if architecture, invariants, data model, pinned versions, privacy/security decisions, known limitations, or `§6` current status changed.

In your final message for the task, explicitly list **what docs were updated** and **what was skipped on purpose**.

---

## §10 Hand-Off Prompt (When a Task Becomes `COMPLETED`)

Whenever a task reaches `COMPLETED`, end your reply with:

1. If it was the **last task of a milestone**, list the milestone's open user decisions first (merge milestone branch into `master`, push, next milestone branch name) — these stay the user's to execute/approve.
2. A standalone, ready-to-paste prompt in a `text` code block for the next `PLANNED` task (must work pasted into either Claude or Gemini), containing:
   - `"Start Task <ID> (<title>) of ProductivityHub."`
   - **Setup:** machine, `git status`/`git pull`, active milestone branch (and Gemini worktree/branch reminder if Gemini owns it), last commit hash/message, state of local & hosted Supabase/Vercel environments.
   - **Read first:** exact task block (`grep -n "Task <ID>"`), relevant `context.md` headings, `phub-docs/docs/codebase/INDEX.md` + relevant module doc(s), open `report.md` rows / `audit-history.md` sections if any.
   - **Scope:** steps + any decisions made since the plan was written.
   - **Things to respect:** per-action OKs, user owns browser/device checks, zero-cost rules, known pitfalls.
   - **When done:** run `npm run verify`, update affected `phub-docs/docs/codebase/*` docs & `INDEX.md`, run knowledge maintenance, ask before commit/push.
3. Directly under the code block, a 3-line header with a one-line reason on each line:
   - **Owner:** `<Claude | Gemini | Claude + User>` — `<reason>`
   - **Model:** `<Claude: Sonnet (routine along existing patterns) or Opus (high-risk/security/complex architecture); Gemini: Hydrogen/Neon/Carbon/Argon per AGENTS.md>` — `<reason>`
   - **Effort:** `<Low | Medium | High | Extra high>` — `<reason>`
