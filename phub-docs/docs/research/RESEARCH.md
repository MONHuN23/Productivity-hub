# ProductivityHub — Project Discovery & Technical Research

**Document Type:** Discovery, Market Analysis & Technical Strategy  
**Research Access Date:** November 29, 2026  
**Platform Strategy (Refined):** **Phase 1 — Desktop-Only Working Prototype** → **Phase 2 — Android-Only Companion** (iOS/macOS-native explicitly excluded)  
**Scope:** Research and architectural planning only (no implementation artifacts)

---

## Executive Summary & Strategic Direction

ProductivityHub combines a personal **Life OS** (Life Areas → Goals → Habits, Tasks, Projects, Calendar, Analytics) with **AI-assisted Project Document Intelligence** (importing `.md`, `.txt`, and `.pdf` project docs, extracting tasks and progress, avoiding duplicates, and safely reconciling updates).

### Core Strategic Pivot: Lean Desktop Prototype First, Android Companion Next

Targeting **Desktop first** and **Android only** second removes the two biggest sources of premature complexity in cross-platform productivity apps: Apple/iOS platform restrictions (Safari PWA storage eviction, App Store review, Xcode builds) and multi-device sync infrastructure during initial prototyping.

1. **Genuine Market Opportunity Confirmed:**  
   Existing tools split into three disconnected categories:
   - *Goal-first personal Life OS apps* (**Griply**, **EvyOS**, **Dumpling**, **Donekeep**) unify goals, habits, and tasks, but **none** offer incremental, diff-reviewed synchronization with external `.md`, `.txt`, and `.pdf` project documentation.
   - *Markdown task plugins* (**Obsidian + Tasks**) prove demand for doc-to-task workflows, but rely on brittle inline formatting, suffer ID clutter and metadata loss during sync, and lack native goal/habit hierarchies.
   - *Team AI workspaces* (**Notion**, **ClickUp**, **Taskade**) gate full AI behind $10–$24/seat/month plans and focus on proprietary pages or one-shot extraction rather than personal Life Areas + flexible habits + external document reconciliation.

2. **Recommended Lean Stack (Simple Prototype, Zero-Rewrite Android Expansion):**
   - **Prototype App (Desktop Only):** **Next.js (App Router) + React + TypeScript + Tailwind CSS + shadcn/ui**. Runs cleanly in any desktop browser (locally or on Vercel) with zero native installer/Rust/Electron toolchain overhead.
   - **Database & Auth:** **Supabase (PostgreSQL + Auth + Row Level Security)** using just **9 simple relational tables** (no Realtime subscriptions, no Storage buckets, no PL/pgSQL triggers/RPCs in the initial prototype). Using cloud Postgres from Day 1 means **zero backend rewrite** when Android connects in Phase 2.
   - **AI Abstraction:** **Vercel AI SDK v6** (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`) using unified `generateText` + `Output.object()` with Zod schemas.
   - **Document Parsing:** `remark` + `remark-gfm` (deterministic Markdown checkboxes with line/offset tracking) + `unpdf` (serverless-safe PDF text extraction).
   - **Phase 2 Android Companion Path:** Because iOS is out of scope, **Chrome Android PWA (WebAPK)** provides frictionless home-screen installation, native-grade Web Push (FCM), and persistent storage directly from the same Next.js app — with a clean path to **Capacitor Android** or **Expo Android** if Play Store presence or offline SQLite is ever needed.

3. **Three Realistic Guardrails (Challenging Overengineering & Fragile Assumptions):**
   - **Guardrail 1: Don't Build Native Packaging or Offline Sync Before the Prototype Works.** Wrapping in Electron/Tauri or wiring PowerSync/CRDTs in Week 1 slows iteration without validating the core product loop. Keep the prototype single-codebase web-on-desktop first.
   - **Guardrail 2: Never Auto-Overwrite Source Documents or Edit PDFs.** PDFs are final layout formats and must remain strictly **read-only** (export Markdown status summaries instead). Inbound document sync must always flow through an in-memory **Human Review & Approve Diff Modal**; outbound Markdown updates use opt-in patched `.md` file download.
   - **Guardrail 3: Combine Deterministic Parsing with Structured AI (Not Pure LLM Re-Extraction).** Re-running an LLM over an entire edited doc causes title drift and duplicates. Parsing explicit Markdown checkboxes deterministically with `remark` and reconciling via fingerprint + fuzzy matching + 3-way status comparison keeps sync predictable and cheap.

---

## Epistemic Framework: Verified Facts vs. Assumptions

- **[VERIFIED]** — Confirmed from official documentation, vendor pricing pages, or live web sources accessed on **2026-11-29**.
- **[INFERENCE / ARCHITECTURAL JUDGMENT]** — Engineering trade-offs and design choices derived from verified constraints.
- **[UNCERTAIN / ASSUMPTION]** — Publicly incomplete vendor details, rapidly evolving AI model IDs, or unvalidated UX hypotheses.

---

## 1. Market & Competitor Research

### 1.1 Target Competitor Findings

1. **Dumpling (`getdumpling.app`) [VERIFIED]:**  
   All-in-one personal workspace combining tasks, rich-text notes, habits, goals, Google Calendar sync, lightweight CRM, and an AI assistant that auto-links context and reschedules tasks [1][2]. **Platforms:** Apple ecosystem only (**macOS, iOS, Apple Watch** — no Windows or Android) [1][2]. **Pricing:** Free tier with active caps; **Pro $9.99/mo or $79.99/yr** [1][2]. **Gap:** Excludes Windows/Android completely; no external project document sync; automatic AI edits can create trust friction.
2. **Donekeep (`donekeep.com`) [VERIFIED / UNCERTAIN]:**  
   AI voice/text capture planner turning brain dumps into tasks, routines/habits, goals, daily briefings, and Google Calendar plans [3][4]. **Platforms:** Web-first (Google sign-in required); no verified native desktop/Android store apps as of 2026-11-29 **[UNCERTAIN]** [4]. **Pricing:** Free to start with renewing AI credit limits; public paid tiers not clearly published **[UNCERTAIN]** [4]. **Gap:** Shallow project structure; no external document ingestion or reconciliation.
3. **EvyOS (`evyos.com`) [VERIFIED]:**  
   Personal Life OS connecting Goals → Projects → Tasks, Habits (streaks + year grids), Skills (practice-hour logs), Markdown notes, Calendar, and analytics [5][6]. Differentiates via an official **MCP server (`https://api.evyos.com/mcp`)** for external ChatGPT/Claude access [6]. **Platforms:** Responsive **Web + PWA** across desktop & mobile [5][6]. **Pricing:** Free tier (active record limits); **Pro $15/mo or $144/yr** (up to 5 users) [6]. **Gap:** Expensive for solo users; no multi-format external doc-to-task diff sync.
4. **Griply (`griply.app`) [VERIFIED]:**  
   Strongest personal hierarchy: **Life Areas → Vision → Goals → Subgoals → Projects → Tasks & Habits** (supports flexible N/week and fixed schedules, goal metrics, time blocking, Google/Outlook calendar sync) [7][8]. **Platforms:** Windows, macOS, iOS, Android, Web [8]. **Pricing:** Restrictive free tier; **Premium $49.99/yr or $149.99 lifetime** [7]. **Gap:** Zero built-in AI document intelligence; heavy planning remains desktop-centric [8][9].
5. **Established Benchmarks [VERIFIED]:**
   - **TickTick (`ticktick.com`):** Cross-platform tasks + habits (5 free / 299 Pro) + full calendar + Pomodoro (**$49.99/yr**) [10][11]. Flat lists/folders; weak Life Area → Goal hierarchy; no doc sync.
   - **Notion (`notion.com`):** Flexible docs + databases + Notion AI (**Free**, **Plus $10/mo**, **Business $20/mo annual required for full Notion AI**) [12][13]. High DIY template fatigue; weak native habit streaks; one-shot AI extraction only.
   - **Obsidian + Tasks Plugin (`obsidian.md`):** Free local Markdown core; **Sync $4–$8/mo** [14]. Demonstrates real demand for Markdown tasks, but highlights key traps: rigid backward-parsed syntax, injected ID clutter (`<!-- todoist-id:... -->`), metadata stripping, and orphaned/duplicate tasks during refactoring [15].
   - **Taskade (`taskade.com`) & ClickUp (`clickup.com`):** Team-oriented AI project platforms (Taskade Starter $6/mo, Pro $10/mo annual; ClickUp Core $9, Business $17/user/mo annual) [16][17][18][19]. Built for team ops and proprietary docs or one-shot prompt generation rather than personal Life Areas + habits + iterative external document reconciliation.

### 1.2 Competitor Summary Matrix

| Product | Platforms | Pricing (2026-11-29) | Life Areas & Goals | Flexible Habits | Calendar | AI Features | External Doc Incremental Sync |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Dumpling** | macOS, iOS *(Apple only)* | Free / **$9.99/mo** ($79.99/yr) | Yes (Pro) | Yes (Pro) | Yes + GCal | Auto-linking + active assistant | **No** |
| **Donekeep** | Web *(native unconfirmed)* | Free (AI credit caps) | Basic | Yes | Yes + GCal | Voice/text capture + briefings | **No** |
| **EvyOS** | Web + PWA | Free / **$15/mo** ($144/yr) | Yes | Yes | Integrated | Official MCP server | **No** |
| **Griply** | Win, Mac, iOS, Android, Web | Free / **$49.99/yr** ($149.99 life) | **Best-in-class** | **Best-in-class** | Yes + 2-way | None built-in | **No** |
| **TickTick** | Win, Mac, iOS, Android, Web | Free / **$49.99/yr** | Weak (flat) | Yes | Full + time-block | NLP + basic breakdown | **No** |
| **Notion** | Cross-platform | Free / $10 / **$20/mo** (full AI) | DIY | DIY | Separate app | Q&A, meeting notes, agents | One-shot; proprietary pages |
| **Obsidian + Tasks** | Cross-platform | Free / Sync **$4–$8/mo** | DIY plugins | DIY plugins | DIY plugins | Community plugins only | `.md` only; rigid & fragile |
| **Taskade / ClickUp** | Cross-platform | $6–$25/mo; $9–$17+/user/mo | Team OKRs | Weak | Yes | Doc/prompt-to-tasks, Brain | One-shot or proprietary docs |

### 1.3 Genuine Differentiation Opportunities

1. **Incremental, Safe External Document Sync (`.md`, `.txt`, `.pdf`) inside a Personal Life OS:** Solo developers, students, and builders keep project plans in Markdown/TXT/PDF specs. Offering deterministic + AI reconciliation with human diff approval solves real drift without forcing migration into Notion or rigid Obsidian syntax.
2. **Desktop-First Depth + Android-Only Focus:** Ignoring Apple/iOS lets a small project move much faster on Windows/Desktop and later leverage Android's far friendlier web/APK ecosystem.

---

## 2. Technical Research (Desktop-First → Android-Only Lens)

### 2.1 Desktop Prototype & Android Expansion Options

| Architecture Path | Phase 1 (Desktop Prototype) | Phase 2 (Android Companion) | Complexity | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **A. Next.js Web App (Desktop-First) → Chrome Android PWA (WebAPK)** *(Recommended)* | Fast desktop web app in Chrome/Edge (local or Vercel). Zero native build/Rust setup. Server routes keep AI keys secret. | Add lightweight responsive Android routes + PWA manifest. Chrome Android auto-generates a **WebAPK** with `beforeinstallprompt`, **FCM Web Push**, and persistent storage — **zero Play Store review** [20]. | **Lowest** | **Best fit** for a fast, non-overcomplicated working prototype with painless Android expansion. |
| **B. Next.js Web App → Capacitor Android (Play Store / APK)** | Same simple Desktop web prototype as Option A. | Wrap companion UI in **Capacitor Android** if Play Store listing, native SQLite (`@capacitor-community/sqlite`), or deeper Android SDK hooks are needed later [20]. | **Low → Medium** | **Best fallback/upgrade** from Option A if native Android APK features are later desired. |
| **C. Tauri v2 (Windows/Desktop + Android)** | Small native binary (5–15 MB, ~50–100 MB RAM) with Rust capability-based local FS access [21][22]. | Stable in v2 via Android WebView, but requires Rust + Android Studio + Kotlin debugging and separate backend for AI keys/DB [21]. | **Medium–High** | **Overkill for prototype.** Great optional Phase 3 wrapper *only* if direct local folder watching is wanted on desktop. |
| **D. Electron (Desktop) + Expo (Android)** | Heavy bundle (~100–200 MB, 200–500 MB RAM) [22]. | Two separate UI codebases + monorepo dependency coupling [23]. | **High** | **Rejected** — violates simplicity and 1-week prototype speed. |
| **E. Flutter (Desktop + Android)** | Single Dart codebase [24]. | Strong Android runtime, but lacks JS/TS Markdown AST (`remark`) & Vercel AI SDK ecosystem; still needs a separate backend server for AI keys/parsing. | **Medium–High** | **Rejected** — adds a separate backend stack for AI & document parsing. |

### 2.2 Backend, Database & Authentication Comparison

| Option | Engine | Auth + RLS | Free Tier (Verified 2026-11-29) | Why Chosen / Rejected for Desktop → Android Prototype |
| :--- | :--- | :--- | :--- | :--- |
| **Supabase** *(Recommended)* | **PostgreSQL** | Built-in Auth (**50K MAU**) + native Postgres RLS (`auth.uid()`) [25][26] | 2 projects, 500 MB DB, 5 GB egress; **pauses after 7 days inactivity** (Pro $25/mo removes pause + adds daily backups) [25] | **Winner.** Fits relational Life Areas → Goals → M:N Habits → Tasks → Projects cleanly. Using cloud Postgres from Day 1 means Android connects immediately in Phase 2 with **zero migration or rewrite**. |
| **Local SQLite (Prisma/Drizzle)** | Local `.db` file | None built-in | $0 | Fast on Day 1, **but forces a full backend/auth/sync rewrite** the moment you build the Android companion. |
| **PocketBase** | Embedded SQLite (Go) | Built-in Auth + API rules + SSE [27] | Free self-hosted [27] | Simple binary, but requires managing your own VPS/HTTPS/backups AND running a separate Node runtime for Vercel AI SDK + PDF/MD parsing [27]. |
| **Firebase (Firestore)** | NoSQL | 50K MAU free [28] | Spark: 50K reads/20K writes/day; Blaze has **no default spend cap** [28] | Awkward for M:N relational joins (`habit_goals`, goal roll-ups) and runaway billing risk [28]. |
| **Convex** | Proprietary reactive DB | Open-source Convex Auth [29] | 1M calls/mo, 0.5 GB DB [29] | Good real-time DX, but proprietary DB engine offers less portability than standard SQL/PostgreSQL. |

**Data Access Simplification [VERIFIED / INFERENCE]:**  
Use **`@supabase/ssr` + `@supabase/supabase-js`** directly (with generated TypeScript types). Unlike Drizzle ORM—which connects as a privileged DB role and requires manual per-transaction session variables to enforce Postgres RLS [30]—`supabase-js` forwards the user JWT automatically so RLS works out of the box with zero extra middleware.

### 2.3 Synchronization Strategy (Phased, Not Overbuilt)

- **Phase 1 (Desktop Prototype):** Simple **online-first CRUD against Supabase Postgres**. Standard Next.js Server Actions / Route Handlers + `router.refresh()` (or lightweight client fetches). **Zero Realtime WebSockets, zero IndexedDB sync queues, zero PowerSync setup in v1.**
- **Phase 2 (Android Companion):** Android reads/writes the **exact same Supabase Postgres database** via the same user account. Pull-to-refresh or a single ~40-line **Supabase Realtime** listener keeps Desktop and Android synced within ~500 ms.
- **Phase 3 (Optional Offline-First):** If offline Android habit logging without signal becomes essential, **PowerSync** ($0 free dev / $49+/mo Pro) plugs directly onto Supabase's Postgres WAL into local SQLite without changing the schema [31] — provided tables use UUID primary keys and `updated_at` from Day 1.

### 2.4 Document Parsing & Calendar Tooling

- **Markdown (`.md`):** **`remark` + `remark-gfm`** (`mdast`) — preserves exact 1-indexed line numbers and 0-indexed character offsets for deterministic checkbox extraction (`- [ ]` / `- [x]`) and safe offset patching without corrupting surrounding prose [32].
- **Plain Text (`.txt`):** Native UTF-8 line scanner for explicit `[ ]`, `[x]`, `TODO:`, `DONE:` patterns + raw text handoff to AI.
- **PDF (`.pdf`):** **`unpdf`** (lightweight cross-runtime wrapper over Mozilla `pdfjs-dist` with zero native binaries) [32] for fast text-layer extraction in Prototype v1. Scanned/image-only PDFs are detected cleanly (low characters/page) and can either warn the user in v1 or pass raw bytes via native multimodal PDF support in Phase 2 (Gemini supports up to 50 MB / 1,000 pages; OpenAI Responses API supports ~50 MB) [33][34].
- **Calendar:** Custom lightweight **Month Grid** built with **`date-fns` + Tailwind CSS** (zero FullCalendar $480/dev/yr or Schedule-X €479/yr commercial license traps [35][36]). Store all user-facing dates (`due_date`, `target_date`, `habit_logs.completed_date`) as PostgreSQL **`DATE` (`YYYY-MM-DD`)** in the user's local timezone to avoid UTC midnight and DST bugs [37].
- **Serverless Timeout Headroom [VERIFIED]:** Vercel Hobby Fluid Compute allows up to **300 seconds** per route (`maxDuration`) [38] — plenty for synchronous AI document analysis (5–20 seconds) without adding background job queues.

---

## 3. AI Architecture & Simple, Safe Document-to-Task Sync

### 3.1 Provider Abstraction (Gemini & OpenAI via Vercel AI SDK v6)

Use **Vercel AI SDK v6** (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`) + **Zod** [39][40]:
- **v6 API Note [VERIFIED]:** Standalone `generateObject()` is deprecated in AI SDK v6 in favor of `generateText({ model, output: Output.object({ schema }), messages })`, returning strictly typed `result.output` [40].
- **Configurable Provider & Models:** Keep `AI_PROVIDER` (`gemini` | `openai`), `GEMINI_MODEL_ID`, and `OPENAI_MODEL_ID` in environment config (with optional toggle in Settings) because vendor model IDs evolve frequently [41][42].

### 3.2 Verified Gemini & OpenAI Models, Pricing & Data Privacy (2026-11-29)

| Provider | Recommended Prototype Tier | Standard Input / 1M | Output / 1M | API Data Privacy / Model Training Policy |
| :--- | :--- | :---: | :---: | :--- |
| **Google Gemini API** | `gemini-3.5-flash-lite` (budget) or `gemini-3.8-flash` (balanced) [41][43] | $0.25–$0.30 (Lite) / $0.75 intro–$1.50 std (Flash) [43] | $1.50–$2.50 (Lite) / $3.75–$7.50 (Flash) [43] | **CRITICAL:** **Free Tier** prompts/files *may be used for training & human review* (outside EEA/CH/UK). **Paid Tier** (linked Cloud Billing) is **NOT** used for training [44]. |
| **OpenAI API** | `gpt-5-mini` / `gpt-4.1-mini` / `gpt-6-luna` / `gpt-6.1-terra` [42][45] | $0.10–$1.00 [42][45] | $0.50–$5.00 [42][45] | **API Default:** OpenAI does **NOT** use API inputs/outputs for model training (transient abuse monitoring only) [34]. |

*Estimate [ASSUMPTION]:* Analyzing a 10-page project document (~6K input / ~1.5K output tokens) costs **<$0.01 per run**. Verify exact live model IDs against provider catalogs before production use [41][42].

### 3.3 Lean 3-Stage Hybrid Document Sync Pipeline (Prototype v1)

Instead of overbuilding persisted multi-table sync queues, PL/pgSQL RPCs, and multi-pass AI tie-breakers in Prototype v1, use a **clean 3-stage stateless-analysis → human-approval pipeline**:

```mermaid
flowchart TD
    A["1. Upload / Re-upload (.md, .txt, .pdf)"] --> B["SHA-256 Hash Check"]
    B -->|Matches stored hash| C["Stop: No Changes Detected (0 AI cost)"]
    B -->|New or Changed| D["Deterministic Parse (remark MD checkboxes / TXT scan / unpdf PDF text)"]
    D --> E["2. Single AI Call (Vercel AI SDK v6 Output.object): Extract implicit prose tasks, milestones, statuses, ambiguities"]
    E --> F["3. Deterministic Match and 3-Way Diff (Fingerprint + Fuzzy >= 0.80 vs Live Tasks)"]
    F --> G["Return Diff JSON to Desktop Review Modal (CREATE, UPDATE, COMPLETE, CONFLICT, MISSING)"]
    G -->|User Selects and Resolves Conflicts| H["POST /api/documents/apply -> Save Approved Changes and Update Doc Snapshot"]
```

#### Why This Lean Version Stays 100% Safe
1. **No Duplicates:** Deterministic matching checks (a) exact normalized fingerprint `sha256(section + title)` and (b) token-Jaccard + Levenshtein lexical similarity (`≥ 0.80`) against existing tasks in the same project before proposing `CREATE`. (An optional AI semantic tie-breaker can be added later only if real testing shows fuzzy matching misses rewrites.)
2. **Safe 3-Way Conflict Handling:** Each doc-linked task stores `last_synced_status`. Comparing `last_synced_status` vs. current `tasks.status` vs. incoming document status catches conflicts cleanly:
   - Doc changed (`todo` → `completed`), app unchanged → **`COMPLETE`** (pre-checked).
   - App changed (`todo` → `completed`), doc unchanged (`todo`) → **Keep App State** (no overwrite; offered in Markdown export).
   - Both diverged OR document prose is ambiguous → **`CONFLICT`** (unchecked by default; user picks *Keep App* or *Use Doc* with verbatim quote shown).
   - Previously synced task missing from new doc → **`MISSING_FROM_DOC`** (unchecked by default; user chooses *Keep Detached* or *Archive* — **never** silently deleted).
3. **Safe Outbound Updates:**
   - **PDF:** Strictly read-only; offer **"Export Progress Summary (.md)"**.
   - **Markdown (`.md`):** **"Export Updated Markdown"** uses `remark` AST checkbox offsets to flip only `- [ ]` ↔ `- [x]` for matched tasks (and appends non-checkbox tasks inside an idempotent `<!-- productivityhub:sync-start --> ... <!-- productivityhub:sync-end -->` block), leaving user prose untouched.

### 3.4 AI Capability Split: Prototype vs. Later

| Capability | Phase 1 (Desktop Prototype) | Phase 2+ (Expansion) |
| :--- | :--- | :--- |
| Gemini + OpenAI provider switch (Vercel AI SDK v6 + Zod `Output.object`) | **Yes** | Add Anthropic / local Ollama |
| `.md` deterministic checkboxes + `.txt` + text-layer `.pdf` (`unpdf`) | **Yes** (≤ 10 MB, ≤ 50 pages) | Native multimodal scanned-PDF fallback + section-hash caching |
| Fingerprint + fuzzy deduplication + 3-way conflict modal + safe `.md` export | **Yes** | Persisted sync history / undo + AI semantic tie-breaker + Tauri local write-back |
| **Conversational AI Assistant** | **No (Postponed)** | Feasible later via Vercel AI SDK tool-calling + `pgvector` OR an EvyOS-style **MCP endpoint** |

---

## 4. Simplified Product & Data Architecture

### 4.1 Lean Entity Model (9 Clean Tables — No Auth Triggers, No Storage Buckets, No Custom RPCs)

```mermaid
erDiagram
    USER_SETTINGS ||--o{ LIFE_AREAS : user_scope
    LIFE_AREAS ||--o{ GOALS : categorizes
    LIFE_AREAS ||--o{ PROJECTS : categorizes
    GOALS ||--o{ PROJECTS : contains
    GOALS ||--o{ TASKS : links
    GOALS ||--o{ HABIT_GOALS : linked_via
    HABITS ||--o{ HABIT_GOALS : supports_many_goals
    HABITS ||--o{ HABIT_LOGS : records_local_date
    PROJECTS ||--o{ TASKS : tracks
    PROJECTS ||--o{ PROJECT_DOCUMENTS : stores_snapshots
    PROJECT_DOCUMENTS ||--o{ TASKS : provenance_link
```

- **Why 9 tables instead of 12+:** Storing `milestone_label` as an optional grouping text field on `tasks`, storing normalized `raw_text` on `project_documents`, and returning diff proposals directly to the Desktop review modal removes 3 staging/milestone tables, Storage bucket RLS, and custom PL/pgSQL RPCs — cutting implementation effort nearly in half while keeping every core concept intact and cleanly extensible later.

### 4.2 Desktop-First → Android-Only Data Flow

- **Phase 1 (Desktop Prototype):** Desktop browser → Next.js App Router (Server Components + Route Handlers) → Supabase Postgres (RLS). AI analysis runs server-side inside `/api/documents/analyze`.
- **Phase 2 (Android Companion):** User opens the same hosted URL in Chrome on Android and taps **"Install App"** (WebAPK). Narrow-viewport routes render a streamlined Android companion (`Today`, `Habits`, `Goals`, `Calendar`) backed by the exact same Supabase Postgres tables, with an optional Supabase Realtime listener for live updates between PC and phone.

---

## 5. Risks & Practical Mitigations

| Risk | Severity | Practical Prototype Mitigation |
| :--- | :---: | :--- |
| **1. Document Conflicts & Duplicate Tasks** | Critical | Deterministic `remark` parsing + fingerprint/fuzzy matching (≥ 0.80) + 3-way status comparison + mandatory Human Review Modal. Never silently delete missing tasks. |
| **2. AI Hallucinations & Prompt Injection from Docs** | High | Wrap untrusted document text in `<untrusted_document>` tags; instruct AI to emit verbatim `evidence_quote` + `confidence`; enforce strict Zod schema; AI has **zero direct DB write access**. |
| **3. API Privacy (Gemini Free Tier Training)** | Critical | Enforce Paid Tier billing when using Gemini in production (or default to OpenAI API) so private docs are not used for model training [34][44]; show clear AI disclosure before first upload. |
| **4. Multi-Tenant Data Leaks / Exposed AI Keys** | Critical | Enable Supabase Postgres RLS (`auth.uid() = user_id`) on all 9 tables [26]; keep `GEMINI_API_KEY` & `OPENAI_API_KEY` strictly server-side. |
| **5. Supabase Free Tier 7-Day Inactivity Pause** | Medium | Document clearly for prototype phase; upgrade to Supabase Pro ($25/mo) before daily reliance for zero pausing + automated daily backups [25]. |
| **6. Scope Creep Derailing the Prototype** | High | Strictly defer Android UI, Realtime WebSockets, native Tauri/Capacitor wrappers, external calendar sync, and chat assistant until the Desktop prototype works cleanly end-to-end. |

---

## 6. Verified Facts vs. Assumptions & Uncertainties Ledger

| Item | Status | Notes |
| :--- | :--- | :--- |
| Competitor platforms & pricing for Dumpling, EvyOS, Griply, TickTick, Notion, Obsidian, Taskade, ClickUp | **Verified Fact** | Verified from vendor pages & live indexes on 2026-11-29 [1]–[19] |
| Donekeep paid tiers & native app availability | **Uncertain** | Confirmed free web tier with AI credit caps & Google login [3][4]; no public Pro pricing or native store listings confirmed |
| Chrome Android PWA support (`beforeinstallprompt`, WebAPK, FCM Web Push, persistent storage) vs. Capacitor Android | **Verified Fact** | Verified 2026-11-29 [20] |
| Supabase Free/Pro limits, Postgres RLS, 7-day inactivity pause | **Verified Fact** | Verified via `supabase.com` (2026-11-29) [25][26] |
| Vercel AI SDK v6 (`generateText` + `Output.object()`) & Vercel Hobby 300s Fluid Compute timeout | **Verified Fact** | Verified via `ai-sdk.dev` & `vercel.com` (2026-11-29) [38][39][40] |
| Gemini Free Tier training vs. Paid Tier privacy & OpenAI API no-training default | **Verified Fact** | Verified via Google & OpenAI official terms/docs (2026-11-29) [34][44] |
| Prototype effort estimate (~32–40 hrs / 5–6 days) & <$0.01/sync AI cost | **Assumption / Estimate** | Assumes strict adherence to the simplified Desktop-only prototype scope |

---

## 7. Sources & References

All sources accessed on **November 29, 2026**.

1. Dumpling Official Website — https://getdumpling.app
2. Dumpling: Tasks, Notes & AI (Apple App Store overview) — https://apps.apple.com
3. Donekeep Official Website — https://donekeep.com
4. Donekeep Terms & Platform Overview — https://donekeep.com
5. EvyOS Official Website — https://evyos.com
6. EvyOS Pricing & MCP Connector Docs (`https://api.evyos.com/mcp`) — https://evyos.com
7. Griply Official Pricing & Features — https://griply.app
8. Griply Platforms & Feature Roadmap — https://griply.app
9. Griply / EvyOS / Dumpling Comparative Reviews — ToolGuide, PerkPilot, Reddit summaries
10. TickTick Official Website — https://ticktick.com
11. TickTick Free vs. Premium Comparison — verified 2026 pricing summaries
12. Notion Official Pricing — https://www.notion.com/pricing
13. Notion AI & Workspace Credits — https://www.notion.com
14. Obsidian Official Pricing — https://obsidian.md/pricing
15. Obsidian Tasks Plugin Docs & Sync Limitations — https://publish.obsidian.md/tasks/
16. Taskade Official Pricing — https://www.taskade.com/pricing
17. Taskade Genesis & AI Credits — https://www.taskade.com
18. ClickUp Official Pricing — https://clickup.com/pricing
19. ClickUp Docs & ClickUp Brain — https://clickup.com
20. Chrome Android PWA (WebAPK, Web Push, Persistent Storage) vs. Capacitor Android — web.dev / Capacitor / Ionic documentation summaries
21. Tauri v2 Official Documentation — https://v2.tauri.app
22. Electron vs. Tauri vs. PWA Desktop Benchmarks — framework docs & benchmarks
23. Expo Monorepo Documentation — https://docs.expo.dev/guides/monorepos/
24. Flutter Multi-Platform Documentation — https://flutter.dev
25. Supabase Pricing & Limits — https://supabase.com/pricing
26. Supabase Row Level Security Docs — https://supabase.com/docs/guides/database/postgres/row-level-security
27. PocketBase Documentation — https://pocketbase.io/docs/
28. Firebase Pricing (Spark & Blaze) — https://firebase.google.com/pricing
29. Convex Pricing & Convex Auth — https://www.convex.dev/pricing
30. Supabase JS Client vs. Drizzle ORM with RLS — Next.js/Supabase integration guides
31. PowerSync Pricing & Supabase Integration — https://www.powersync.com/pricing
32. Unified/Remark `mdast` & `unpdf` — https://unifiedjs.com & https://github.com/unjs/unpdf
33. Google Gemini API Document Processing — https://ai.google.dev/gemini-api/docs/document-processing
34. OpenAI API PDF Files Guide & API Data Privacy — https://platform.openai.com/docs/guides/pdf-files & https://openai.com/api/
35. FullCalendar Licensing & Pricing — https://fullcalendar.io/pricing
36. Schedule-X Licensing & Pricing — https://schedule-x.dev/pricing
37. RFC 5545 `rrule` Timezone/DST Limitations & `rrule-temporal` — npm / GitHub docs
38. Vercel Functions Maximum Duration & Fluid Compute — https://vercel.com/docs/functions/configuring-functions/duration
39. Vercel AI SDK Docs (Structured Data & Providers) — https://ai-sdk.dev/docs/
40. Vercel AI SDK v6 Migration (`generateText` + `Output.object()`) — https://ai-sdk.dev/docs/
41. Google Gemini API Models Catalog — https://ai.google.dev/gemini-api/docs/models
42. OpenAI API Models & Pricing — https://openai.com/api/pricing/ & https://platform.openai.com/docs/models
43. Google Gemini Developer API Pricing — https://ai.google.dev/gemini-api/docs/pricing
44. Google Gemini API Terms (Free vs. Paid Tier Privacy) — https://ai.google.dev/gemini-api/terms
45. OpenAI GPT-4.1 & GPT-5 mini API Pricing — https://openai.com/api/pricing/
