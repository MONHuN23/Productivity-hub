# ProductivityHub — Codebase Documentation Index

- **Last Updated:** 2026-11-29 — Added `domain/dates-streaks-progress.md` for the M1.1 date helpers, habit streaks and goal/project roll-ups.
- **Codebase State:** M1.1 pure domain logic (dates, streaks, progress) plus the M0.4 auth proxy, env config and Supabase clients on top of the M0.3 schema and M0.1 scaffold (`7` active module docs). Module docs are created only when real source code for that module is implemented.
- **Template & Rules:** [TEMPLATE.md](TEMPLATE.md) · [MAINTENANCE.md](MAINTENANCE.md)

---

## §1 How AI Agents Use This Index

Start here before searching or reading source files:
1. Find the relevant module(s) in **§3 Active Module Registry**.
2. Check **§4 Dependency Map** to see upstream dependencies and downstream callers that your change may affect.
3. Open only the specific module doc(s) you need to get exact file paths, entry points, and invariants.
4. After any code-changing task, update all affected module docs, bidirectional cross-references, and this index per [MAINTENANCE.md](MAINTENANCE.md) (**mandatory before marking `IMPLEMENTED_UNVERIFIED`**).

---

## §2 Logical Module Categories

Future module docs will be placed under `phub-docs/docs/codebase/<category>/<module>.md` **only once corresponding code exists**:

| Category Folder | Scope | Current Status |
| :--- | :--- | :--- |
| `frontend/` | Desktop UI shell, App Router pages, and feature components (`src/app/(auth)/*`, `src/app/(app)/*`, `src/components/*`) | 1 active doc (`app-shell.md`) |
| `backend/` | Next.js API routes, the auth Proxy (formerly Middleware), and server-side request/env guards (`src/proxy.ts`, `src/lib/auth/*`, `src/lib/env.ts`, `src/lib/server-env.ts`, `src/app/api/*`) | 2 active docs (`auth-proxy.md`, `env-config.md`) |
| `domain/` | Pure TypeScript domain & document-sync logic with zero DB/UI imports (`src/lib/domain/*`, `src/types/sync.ts`) | 1 active doc (`dates-streaks-progress.md`) |
| `database/` | SQL migrations, RLS policies, generated types, and Supabase client wrappers (`supabase/migrations/*`, `src/types/database.ts`, `src/lib/supabase/*`) | 2 active docs (`schema-and-rls.md`, `supabase-clients.md`) |
| `integrations/` | Server-only AI providers (Vercel AI SDK v6 — Gemini/OpenAI) and document parsing adapters (`src/lib/ai/*`) | *No code yet* |
| `testing/` | Vitest unit test suites, mocks, fixtures, and RLS/smoke verification scripts (`tests/*`, `vitest.config.mts`) | 1 active doc (`vitest-pipeline.md`) |

---

## §3 Active Module Registry

> **Truth-only rule:** List only modules backed by real files currently in the repository. Never add planned-but-unimplemented modules here.

| Module | Category | Doc | Actual Source Path(s) | Last Verified |
| :--- | :--- | :--- | :--- | :--- |
| Auth Proxy & Route Policy | `backend` | [backend/auth-proxy.md](backend/auth-proxy.md) | `src/proxy.ts`, `src/lib/auth/routes.ts` | 2026-11-29 (`M0.4`) |
| Environment Config (Public vs Server-Only) | `backend` | [backend/env-config.md](backend/env-config.md) | `src/lib/env.ts`, `src/lib/server-env.ts`, `.env.local.example` | 2026-11-29 (`M0.4`) |
| App Shell & Styling Scaffold | `frontend` | [frontend/app-shell.md](frontend/app-shell.md) | `src/app/{layout,page}.tsx`, `src/app/globals.css`, `src/lib/utils.ts`, `components.json`, `next.config.ts`, `postcss.config.mjs` | 2026-11-29 (`M0.1`) |
| Dates, Habit Streaks & Goal Progress | `domain` | [domain/dates-streaks-progress.md](domain/dates-streaks-progress.md) | `src/lib/domain/{dates,habit-streaks,goal-progress}.ts` | 2026-11-29 (`M1.1`) |
| Database Schema, RLS & Generated Types | `database` | [database/schema-and-rls.md](database/schema-and-rls.md) | `supabase/migrations/20261129205651_initial_schema.sql`, `src/types/database.ts` | 2026-11-29 (`M0.4`) |
| Supabase SSR Clients & Session Refresh | `database` | [database/supabase-clients.md](database/supabase-clients.md) | `src/lib/supabase/{client,server,session}.ts` | 2026-11-29 (`M0.4`) |
| Vitest, Lint & Verify Pipeline | `testing` | [testing/vitest-pipeline.md](testing/vitest-pipeline.md) | `vitest.config.mts`, `tests/**` (smoke, spikes, `lib/`, `domain/`, `proxy*.test.ts`, `architecture/`), `eslint.config.mjs`, `.github/workflows/ci.yml`, `package.json` | 2026-11-29 (`M1.1`) |

---

## §4 Module Dependency Map

> **Truth-only rule:** Maintain a lightweight Mermaid `flowchart LR` showing directional dependencies between **actually implemented** major modules only (`Caller --> Dependency`). Keep it high-level (module-to-module, not file-to-file).

```mermaid
flowchart LR
    backend_proxy["backend/auth-proxy"] --> database_clients["database/supabase-clients"]
    database_clients --> database_schema["database/schema-and-rls"]
    database_clients --> backend_env["backend/env-config"]
    testing_vitest["testing/vitest-pipeline"] --> frontend_shell["frontend/app-shell"]
    testing_vitest --> backend_proxy
    testing_vitest --> backend_env
    testing_vitest --> database_clients
    testing_vitest --> domain_core["domain/dates-streaks-progress"]
```

Request path: `src/proxy.ts` → `updateSession()` → `getPublicEnv()` + `Database`. `getServerEnv()` (`backend/env-config`) has no app caller until `src/lib/ai/*` (M3). `domain/dates-streaks-progress` has no app caller until the M2 screens.
