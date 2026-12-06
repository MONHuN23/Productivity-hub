# ProductivityHub — Findings & Device Verification Report

- **Last Updated:** 2026-12-01 — Merged M5.5 (Goal detail hub, History §9) into `m0/foundation` after the M5.3 `B-04` fix (History §7–§8).

---

## §1 Findings

**Statuses:** `OPEN` · `FIXED_UNVERIFIED` · `FIXED` · `CLOSED`
**IDs:** `B-01`, `B-02`, … (link every row to its `§<n>` entry in [docs/audit-history.md](docs/audit-history.md)).

| ID | Title | Severity | Status | Found in | Fixed in | History § |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| B-01 | `.env.local.example` (committed in `34e3558`, not pushed) held the real project URL and publishable key instead of placeholders | `low` (publishable key is public by design) | `FIXED_UNVERIFIED` (placeholders in the template) | M0.3 review | M0.3 commit | §1 |
| B-02 | Open redirect: `sanitizeNextPath` checked the raw `?next=` value but returned the dot-normalized one, so `/.//evil.example` became `//evil.example`, and a signed-in visit to `/login?next=…` sent a 307 off-site | `medium` | `FIXED_UNVERIFIED` (normalized path re-checked, same-origin guard in `src/proxy.ts`, 8 regression tests) | M0.4 security review | M0.4 commit | §2 |
| B-03 | Supabase security advisor: *Leaked Password Protection Disabled* (Auth does not check new passwords against HaveIBeenPwned). Not an RLS issue; documented by Supabase as a paid-plan feature | `low` | `OPEN` (user: enable it if the Free project offers the toggle, otherwise accept it as a known $0 limitation → `CLOSED`) | M5.3 advisor check | — | §6 |
| B-04 | Gemini rejects `DocumentAnalysisSchema` (HTTP 400 *"schema … too many states for serving"*: string max lengths, `maxItems`, date format, number bounds), so every live AI call fails: `.md`/`.txt` always degrade to checkbox-only, **every `.pdf` sync fails (503)** | `high` | `FIXED_UNVERIFIED` (model gets limit-free `DocumentAnalysisWireSchema`; strict limits enforced per task by `toStrictAnalysis()`; 7 new offline tests incl. a no-limit-keywords regression guard; live Gemini re-run on `.md`/`.txt`/`.pdf` passed, History §8; awaiting your browser check) | M5.3 live AI run | M5.3 B-04 fix | §7, §8 |

---

## §2 Device Checks Per Task (User Verification)

> Only the user's confirmation in Desktop Chrome/Edge on Windows (and later Android Chrome WebAPK in Phase 2) moves a task from `IMPLEMENTED_UNVERIFIED` to `COMPLETED`.

| Task | Check Summary (Desktop Browser / Real-World) | Status | Verified On (Date & Device) |
| :--- | :--- | :---: | :--- |
| `M0.0` | Review `phub-docs/docs/codebase/{INDEX,TEMPLATE,MAINTENANCE}.md` structure and mandatory workflow rules. | `VERIFIED` | 2026-11-29 (Windows PC) |
| `M0.1` | Run `npm run verify`, `npm run build`, and `npm run dev`; placeholder loads cleanly in Desktop browser; confirm Supabase Free + `.env.local` + MCPs/skills ready. | `VERIFIED` | 2026-11-29 (Windows PC) |
| `M0.2` | Confirm chosen Gemini model returns structured JSON cleanly with user's API key. | `IMPLEMENTED_UNVERIFIED` (Claude ran it; user to confirm on own PC) | — |
| `M0.3` | Inspect Supabase Dashboard: all 9 tables exist with RLS enabled and policies active. (Table Editor shows 9 tables; Authentication → Policies shows 4 policies per table, all for `authenticated`.) | `IMPLEMENTED_UNVERIFIED` (Claude checked via SQL and advisors; user to confirm in the Dashboard) | — |
| `M0.4` | Logged-out visit to `http://localhost:3000/` redirects to `/login` (verified alongside M0.5 login/auth flow on Desktop browser). | `VERIFIED` | 2026-11-29 (Windows PC) |
| `M0.5` | Sign up, log out, log in, navigate sidebar, save & reload `/settings`. | `VERIFIED` | 2026-11-29 (Windows PC) |
| `M1.1` | Review habit streak & goal roll-up edge-case rules against expectations (the rules list in `docs/codebase/domain/dates-streaks-progress.md`). | `IMPLEMENTED_UNVERIFIED` (rules confirmed in chat 2026-11-29; focused tests pass; user to review the written rules) | — |
| `M1.2` | Review automated domain unit test pass summary (no separate device step). | `IMPLEMENTED_UNVERIFIED` (15 files / 197 passed, 0 failed, 0 skipped; 44 new tests in `tests/unit/domain.test.ts` on `gemini/m1.2-domain-unit-tests`) | — |
| `M2.1` | `/goals`: *"Add Starter Areas"*, Life Area & Goal CRUD, `auto` vs. `manual` progress reload. | `IMPLEMENTED_UNVERIFIED` (18 files / 227 passed, 0 failed, 0 skipped; `npm run build` OK on `gemini/m2.1-life-areas-goals`) | — |
| `M2.2` | `/habits`: create multi-goal `fixed_days` & `weekly_target` habits; toggle check-in & verify streaks on reload. | `IMPLEMENTED_UNVERIFIED` (21 files / 258 passed, 0 failed, 0 skipped; `npm run build` OK on `gemini/m2.2-habits-checkin`) | — |
| `M2.3` | `/tasks` & `/projects/[id]`: task/project CRUD, `milestone_label` grouping, Goal `auto` progress roll-up. | `IMPLEMENTED_UNVERIFIED` (24 files / 287 passed, 0 failed, 0 skipped; `npm run build` OK on `gemini/m2.3-tasks-projects`) | — |
| `M3.1` | Review and approve `phub-docs/docs/design/document-sync-design.md` (decide the open trade-offs in its §12). | `VERIFIED` | 2026-11-30 (user approval in chat) |
| `M3.2` | Covered by M3.5 unit tests & M4.2/M5.3 live file checks. | `IMPLEMENTED_UNVERIFIED` (27 files / 341 passed, 0 failed; 49 new parser/patcher/PDF tests; `npm run build` OK; no live file check possible until M4.2) | — |
| `M3.3` | Covered by M3.5 unit tests & M4.2/M5.3 live conflict checks. | `IMPLEMENTED_UNVERIFIED` (28 files / 406 passed, 0 failed; 64 new reconciler tests + 1 purity case; no live check possible until M4.2) | — |
| `M3.4` | Covered by M3.5 mocked tests & M4.1/M4.2 live checks. | `IMPLEMENTED_UNVERIFIED` (30 files / 445 passed, 0 failed; 39 new offline tests with a mocked model; security review History §3: no findings; no live AI check possible until M4.1) | — |
| `M3.5` | Review automated parser/patcher/reconciler/mocked-AI test pass summary. | `IMPLEMENTED_UNVERIFIED` (33 files / 525 passed, 0 failed, 0 skipped; 80 new offline tests across `tests/unit/{parsers-patcher,reconciler,analyze-document}.test.ts` on `gemini/m3.5-document-pipeline-tests`) | — |
| `M4.1` | Verified via M4.2 end-to-end browser workflow (or local API smoke test). | `IMPLEMENTED_UNVERIFIED` (35 files / 596 passed, 0 failed; 71 new offline route/contract tests; `npm run build` OK; security review History §4: no findings; no live route or AI check yet) | — |
| `M4.2` | Upload `.md` → review/apply → unchanged re-upload (0 AI calls) → conflict (*Keep App*) & missing (*Keep Detached*) → export patched `.md` (prose intact) + read-only `.pdf` report. | `IMPLEMENTED_UNVERIFIED` (37 files / 624 passed, 0 failed; 26 new payload/helper unit tests + 2 server-only boundary checks; `npm run build` OK; `AGENTS.md` §5 checklists completed; approval-default safety check: reviewed by Claude, History §5 (no High/Critical; 2 Should items fixed: lock apply after uncertain outcome, in-flight ref guard); no Desktop browser or live AI check yet) | — |
| `M5.1` | `/calendar`: switch months & Mon/Sun week start, toggle habits, quick-add task, reload persistence. | `IMPLEMENTED_UNVERIFIED` (36 files / 617 passed, 0 failed; `npm run build` OK; no browser check yet) | — |
| `M5.2` | `/`: check empty & populated Dashboard, toggle Today task/habit, confirm metrics update. | `IMPLEMENTED_UNVERIFIED` (39 files / 655 passed, 0 failed; 7 new dashboard helper unit tests + 3 server-only boundary checks; `npm run build` OK; `AGENTS.md` §5 checklists completed on `gemini/m5.2-dashboard-overview`; no Desktop browser check yet) | — |
| `M5.3` | Two-account RLS isolation check across all 9 tables + live `.md`/`.txt`/`.pdf` sync smoke test ([checklist](docs/verification/m5.3-security-and-live-ai-checklist.md) §2–§5). | `IMPLEMENTED_UNVERIFIED` (Claude part done: `npm run verify` 39 files / 662 passed, `npm run build` OK, `npm run audit:bundle` PASS, no hosted RLS/grant drift (History §6). RLS matrix on hosted Postgres **252/252 passed** (rolled back, History §7). Live Gemini pipeline run after the `B-04` fix **passed** on `.md`/`.txt`/`.pdf`: AI extraction, unchanged = 0 AI calls, conflicts unchecked, missing unchecked, export patch + progress summaries, source files untouched (History §8). OpenAI N/A. Your remaining check: one real upload of the fixtures in the browser per the checklist §3–§5) | — |
| `M5.4` | End-to-end smoke test on deployed Vercel Hobby URL in Desktop browser ([checklist](docs/verification/m5.4-vercel-deploy-and-smoke-checklist.md) §5). | `PENDING` (Claude part done 2026-12-02, re-checked 2026-12-06 after M6.2: `npm run verify` 42 files / 706 passed, `npm run build` OK, `npm run audit:bundle` PASS; checklist §5 gained S4 for M6.2; not deployed yet: waiting for your push OK and Vercel/Supabase dashboard steps) | — |
| `M6.2` | `/projects/[id]`: tick 2–3 synced documents (+ *Add files* one new file) → *Synthesize Selected* → review: no duplicates of existing tasks, every task has a quote, description change unchecked → apply some tasks with and without the description → check `/projects/[id]` and `/tasks`; then re-sync one document (unchanged skip, export still OK). | `IMPLEMENTED_UNVERIFIED` (42 files / 706 passed, 0 failed; 24 new offline tests; `npm run build` OK; `npm run audit:bundle` PASS; migration applied to the hosted dev project; History §10: no High/Critical; no browser or live Gemini synthesis run yet) | — |
| `M5.5` | `/goals/[id]`: open from *Open hub* and goal chips; link / move / unlink a project, task and habit; quick-add a task; toggle a check-in; progress updates; unlinked items still exist; random id → *Goal not found*. | `IMPLEMENTED_UNVERIFIED` (40 files / 675 passed, 0 failed; 20 new tests; `npm run build` OK; Claude integration review History §9: no High/Critical, 1 Should fixed (unlink guarded by current goal); no Desktop browser check yet) | — |
