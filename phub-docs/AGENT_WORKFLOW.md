# ProductivityHub — Multi-Agent Development Workflow

> **Applies to:** Claude (Claude Code), Gemini (Antigravity), Codex (CLI), and the User.
> **Active milestone branch:** Always read the header of [implementation-plan.md](implementation-plan.md) — that is the **only** place that names it.

---

## §1 Roles

| Role | Agent / Person | Owns | Does NOT Own |
| :--- | :--- | :--- | :--- |
| **Lead / High-Risk Dev** | **Claude (Claude Code)** | High-risk work & anything **Difficulty ≥ 4/5**: DB schema & migrations, RLS/auth/session security, core domain algorithms (`dates`, `habit-streaks`, `goal-progress`), document parsers/patcher/3-way reconciler, AI provider & sync API routes, design docs, mixed high-risk tasks, merging Gemini branches on user request. | Committing/pushing without OK; hosted/paid actions without OK; real-world browser/device sign-off. |
| **UI & Test Dev** | **Gemini (Antigravity)** | UI screens & components built from approved specs, mock-ups, Vitest unit test suites, small fixes **Difficulty ≤ 3/5** outside high-risk areas, plan drafts, builds & checks. | High-risk / ≥ 4/5 tasks (unless moved by user); editing rule files directly; merging into the active milestone branch. |
| **Second-Opinion Helper** | **Codex (CLI)** | Started **only by Claude**: read-only second-opinion reviews, tests/refactors outside high-risk areas, debugging a failing test. | Milestone task ownership; committing; pushing; editing rule files. |
| **Owner & Approver** | **User** | All accounts (GitHub, Supabase, Vercel, Gemini/OpenAI); approves designs, costs, and new dependencies; runs Desktop browser & real-world (later Android) checks; approves merges into `master`; pushes. | — |

Either Claude or Gemini can carry the project alone if the other is unavailable; **only the user** moves a task across the split.

---

## §2 Task Status Flow

**Allowed statuses:**
`PLANNED` · `IN_PROGRESS — <Claude|Gemini>, branch <branch>` · `IMPLEMENTED_UNVERIFIED` · `COMPLETED` · `ON_HOLD` · `DEFERRED` · `DROPPED` · `NEEDS_INVESTIGATION`

1. **Pick a task:** Pick the first `PLANNED` (or your own `IN_PROGRESS` with unticked steps) task of the active milestone on your side of the split. Never pick `ON_HOLD` / `DEFERRED` or another agent's `IN_PROGRESS` task. A task with a **"User: design approval"** step stops there until the user approves.
2. **Start:** Set the status line with agent and branch (`IN_PROGRESS — <Agent>, branch <branch>`). The owner finishes the task end to end (code, tests, checks, docs, hand-off).
3. **Track steps:** As each step finishes, tick `- [x]` and commit (with the user's OK) so another agent can resume cleanly.
4. **Ready for user check:** When all steps are ticked, affected `phub-docs/docs/codebase/*` docs & `INDEX.md` are updated (mandatory for every code-changing task per [docs/codebase/MAINTENANCE.md](docs/codebase/MAINTENANCE.md)), and `npm run verify` passes, set status to `IMPLEMENTED_UNVERIFIED` with exact test counts (e.g., `Vitest: 28 passed, 0 failed`). Any high-risk or approval-sensitive task done by Gemini offers a Claude review: `(review by Claude pending)`.
5. **Complete:** Only the user's real-world browser/device confirmation moves a task to `COMPLETED` (with date + environment/device). Then move the task block verbatim to [docs/implementation-history.md](docs/implementation-history.md) and add a one-line summary in `implementation-plan.md` §2.
6. **Reviews & later bugs:** Reviews report findings to the user and the task owner; the owner fixes them. A bug found later in finished code is fixed in the current task with a regression test (and logged in `report.md` + `docs/audit-history.md`).

Never tick a step that is not in the code; report test results verbatim.

---

## §3 Git Rules

- **Commit format:** Conventional Commits with the task ID as scope:
  - `feat(m2.1): add life areas and goals CRUD screens`
  - `fix(m3.3): handle CRLF offsets in markdown patcher`
  - `test(m1.2): add DST and weekly-target streak tests`
  - `db(m0.3): add initial 9-table schema, RLS, and generated types`
  - `docs: update workflow and plan statuses`
  - `chore(m0.1): scaffold Next.js app and verify script`
- **Granularity:** One commit per completed step or task. Always ask the user before committing or pushing.
- **Schema + types together:** Every SQL migration and its regenerated `src/types/database.ts` go in the **same commit**.
- **Protected `master`:** `master` moves only when the user says so.
- **Forbidden without user OK:** `git push --force`, `git reset --hard`, `git clean`, history rewriting (`rebase -i` / `amend` on pushed commits), or branch deletion.
- **Rule files:** `CLAUDE.md`, `AGENTS.md`, `phub-docs/CLAUDE.md`, `phub-docs/AGENT_WORKFLOW.md`, and `.agents/` change **only** on the active milestone branch. Gemini proposes rule changes to the user.
- **`.gitignore`:** Covering `.env*`, secrets, build outputs (`.next/`, `coverage/`), keystores, and OS junk is part of `M0.1`.

### Conflict Resolution Rules (On Merge)

| File / Area | Resolution Rule |
| :--- | :--- |
| Application code | Keep both behaviors; stop and ask the user if they contradict. |
| `implementation-plan.md` status lines | Keep the task owner's version. |
| `report.md` | Keep every row; renumber duplicate `B-xx` IDs from the later-merged branch. |
| `docs/audit-history.md` | Keep both sections; renumber the merged-in section(s) and update references in `report.md` (the **only** time history is renumbered). |
| `"Last Updated"` lines | Keep the newest single sentence. |
| `phub-docs/docs/codebase/*` & `INDEX.md` | Keep entries strictly matching files/modules that exist in the merged tree; reconcile bidirectional module links and the Mermaid dependency graph against actual imports. |
| Generated files (`src/types/database.ts`, `package-lock.json`) | Regenerate cleanly — never hand-merge. |

### §3.1 Two Folders, Two Agents

- **Claude's folder:** `C:\Dev\projects\ProductivityHub` — holds the active milestone branch (the main line).
- **Gemini's folder:** `C:\Dev\projects\ProductivityHub-gemini` — git worktree using one branch `gemini/<task-id>-<slug>` per task, branched from the active milestone branch.
- Agents never switch branches in another agent's folder. Each folder has its own `npm install` and its own `.env.local` (copied manually by the user, never via git).
- **Session start:**
  - Both agents run `git status` and `git pull`.
  - Gemini merges the active milestone branch into its task branch.
  - Claude checks `git branch --no-merged` and reports finished `gemini/*` branches to the user.
- **Merging Gemini's work:** When Gemini's task is committed (with user OK) and both folders are clean/committed, the user asks Claude to merge:
  1. `git merge --no-ff gemini/<branch>` on the active milestone branch.
  2. Resolve any conflicts using the table above.
  3. Run `npm run verify` (and `npm run build` if routes/UI changed).
  4. Ask the user for OK and commit the merge.

### §3.2 Codex's Folder

- **Codex's folder:** `C:\Dev\projects\ProductivityHub-codex` — git worktree on `codex/<task-id>-<slug>`, started only by Claude.
- Codex never commits, never pushes, and never modifies rule files. Claude reviews Codex's output/diffs and applies approved changes on the appropriate branch.

---

## §4 Project Rules (ProductivityHub)

- **Concrete High-Risk Areas (Claude-owned):**
  1. Database schema, migrations & Postgres RLS (`supabase/migrations/*`, `src/types/database.ts`) across all 9 tables, including cross-tenant `habit_goals` checks.
  2. Auth, session proxy & server-only secrets (`src/proxy.ts`, `src/lib/auth/*`, `src/lib/supabase/*`, `src/lib/server-env.ts`, `.env.local`).
  3. Untrusted document parsing & AI prompt-injection barriers (`src/lib/ai/*`, `<untrusted_document>`, Zod `Output.object()`, ≤ 10 MB / ≤ 50 pages caps, zero direct AI DB writes).
  4. 3-way document reconciliation & safe Markdown offset patching (`reconciler.ts`, `markdown-parser.ts`, `markdown-patcher.ts`, `/api/documents/*`).
  5. Local-date (`DATE` `YYYY-MM-DD`), timezone/DST, habit streak & goal roll-up math (`dates.ts`, `habit-streaks.ts`, `goal-progress.ts`).
  6. Hosted/irreversible operations (remote Supabase migrations, Vercel production deploys, billing/tier changes).
- **Zero-cost prototype default:** Keep the entire Phase 1 stack **$0** (Supabase Free Tier, Vercel Hobby, Gemini API Free Tier default for personal prototyping — never upgrade to paid tiers without explicit user approval).
- **Privacy & safety invariants:** No server keys in browser bundles; mandatory Human Review Modal before saving AI-extracted tasks; `CONFLICT` and `MISSING_FROM_DOC` unchecked by default; binary PDFs strictly read-only; explicit AI upload disclosure before first upload.
- **Difficulty threshold:** Any task rated **Difficulty ≥ 4/5** OR **Risk = High** goes to Claude.
- **Codebase Documentation System (mandatory gate):** Maintain module docs under [docs/codebase/INDEX.md](docs/codebase/INDEX.md) strictly reflecting actual code (never planned/unimplemented code, never duplicated source code). Every code-changing task updates affected module docs, bidirectional cross-references, and `INDEX.md` before `IMPLEMENTED_UNVERIFIED` (see [docs/codebase/MAINTENANCE.md](docs/codebase/MAINTENANCE.md)).

---

## §5 Builds and Tests

### §5.1 Checks Agents Run

- **Standard gate:** `npm run verify` = `npm run typecheck && npm run lint && npm run test` (`tsc --noEmit`, `eslint` / `next lint`, `vitest run`).
- **Build gate:** `npm run build` before merging UI/route changes or completing a milestone.
- Unit tests run offline with mocked AI providers (no Docker and no paid/live API calls during `npm run verify`).

### §5.2 What the User Builds, Runs and Deploys

- **Desktop browser checks (Phase 1 `COMPLETED` gate):** Running `npm run dev` (or hosted Vercel preview) in Chrome/Edge on Windows against the real Supabase Free project.
- **Hosted DB & Auth:** Creating/linking the Supabase Free project, approving remote migration pushes, copying `.env.local` to each worktree, and confirming two-account RLS isolation (`M5.3`).
- **Live AI verification:** Providing `GEMINI_API_KEY` (and optional `OPENAI_API_KEY`) in `.env.local` and testing real `.md`/`.txt`/`.pdf` uploads in `M0.2`, `M4.2`, and `M5.3`.
- **Deployment:** Deploying and verifying the Desktop prototype on Vercel Hobby (`M5.4`).
- **Phase 2 (Deferred):** Installing and testing the Android WebAPK companion in Chrome on a real Android phone.

---

## §6 Tools, Skills and MCP Servers

| Tool / Server / Skill | Status | Used By | Purpose |
| :--- | :--- | :--- | :--- |
| **Supabase MCP** | Configured | Claude / Gemini | Inspect schema, verify RLS policies, query dev tables (remote mutations still need user OK). |
| **GitHub MCP** | Configured | Claude / Gemini | Inspect repo, issues, PRs, CI status (push/merge still needs user OK). |
| **Context7 MCP** | Recommended (free) | Claude / Gemini | Fetch up-to-date docs for Next.js App Router, `@supabase/ssr`, and Vercel AI SDK v6 (`Output.object`). |
| **Playwright MCP** | Recommended (free) | Gemini / Claude | Optional automated Desktop browser smoke checks (does **not** replace user's manual `COMPLETED` check). |
| `engineering:system-design` | Recommended skill | Claude | Core design docs (`M3.1` hybrid doc sync & 3-way reconciliation). |
| `security-review` | Recommended skill | Claude (manual checklist in `AGENTS.md` §5 for Gemini) | RLS policies, auth proxy, prompt-injection barriers, API routes. |
| `design:accessibility-review` | Recommended skill | Claude (manual checklist in `AGENTS.md` §5 for Gemini) | Desktop forms, modals, keyboard nav, contrast. |
| `engineering:testing-strategy` | Recommended skill | Claude / Gemini | Domain edge-case test design (`M1.2`, `M3.5`, `M5.3`). |

---

## §7 Handing Over to the User

1. **Knowledge maintenance:** Follow `phub-docs/CLAUDE.md` §9 — update affected `phub-docs/docs/codebase/*` docs & `INDEX.md` (mandatory on code changes) plus other affected docs only, keep `"Last Updated"` to one newest sentence, and explicitly list what was updated vs. skipped.
2. **When `IMPLEMENTED_UNVERIFIED`:** Give the user exact `npm run verify` results and the short step-by-step **Device check (user)** list from the task block so they can verify in their Desktop browser.
3. **When `COMPLETED`:**
   - Move the task block verbatim to `phub-docs/docs/implementation-history.md` and add a one-line summary to `implementation-plan.md` §2.
   - If it was the **last task of a milestone**, start with the milestone's open user decisions (merge into `master`, push, next milestone branch name).
   - Output the standalone ready-to-paste hand-off prompt in a `text` code block (covering setup, read first, scope + decisions since plan, things to respect, when done) that works in either Claude or Gemini, followed by the 3-line **Owner / Model / Effort** header with one-line reasons (see `phub-docs/CLAUDE.md` §10).
