# ProductivityHub — Codebase Documentation Index

- **Last Updated:** 2026-11-29 — Added `database/schema-and-rls.md` for the M0.3 schema, RLS and generated types.
- **Codebase State:** M0.3 schema on top of the M0.1 scaffold (`3` active module docs). Module docs are created only when real source code for that module is implemented.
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
| `backend/` | Next.js API routes, auth middleware, and server-side request/env guards (`src/middleware.ts`, `src/app/api/*`, `src/lib/env.ts`) | *No code yet* |
| `domain/` | Pure TypeScript domain & document-sync logic with zero DB/UI imports (`src/lib/domain/*`, `src/types/sync.ts`) | *No code yet* |
| `database/` | SQL migrations, RLS policies, generated types, and Supabase client wrappers (`supabase/migrations/*`, `src/types/database.ts`, `src/lib/supabase/*`) | 1 active doc (`schema-and-rls.md`) |
| `integrations/` | Server-only AI providers (Vercel AI SDK v6 — Gemini/OpenAI) and document parsing adapters (`src/lib/ai/*`) | *No code yet* |
| `testing/` | Vitest unit test suites, mocks, fixtures, and RLS/smoke verification scripts (`tests/*`, `vitest.config.mts`) | 1 active doc (`vitest-pipeline.md`) |

---

## §3 Active Module Registry

> **Truth-only rule:** List only modules backed by real files currently in the repository. Never add planned-but-unimplemented modules here.

| Module | Category | Doc | Actual Source Path(s) | Last Verified |
| :--- | :--- | :--- | :--- | :--- |
| App Shell & Styling Scaffold | `frontend` | [frontend/app-shell.md](frontend/app-shell.md) | `src/app/{layout,page}.tsx`, `src/app/globals.css`, `src/lib/utils.ts`, `components.json`, `next.config.ts`, `postcss.config.mjs` | 2026-11-29 (`M0.1`) |
| Database Schema, RLS & Generated Types | `database` | [database/schema-and-rls.md](database/schema-and-rls.md) | `supabase/migrations/20261129205651_initial_schema.sql`, `src/types/database.ts` | 2026-11-29 (`M0.3`) |
| Vitest, Lint & Verify Pipeline | `testing` | [testing/vitest-pipeline.md](testing/vitest-pipeline.md) | `vitest.config.mts`, `tests/smoke.test.ts`, `tests/spikes/remark-crlf.test.ts`, `eslint.config.mjs`, `.github/workflows/ci.yml`, `package.json` | 2026-11-29 (`M0.2`) |

---

## §4 Module Dependency Map

> **Truth-only rule:** Maintain a lightweight Mermaid `flowchart LR` showing directional dependencies between **actually implemented** major modules only (`Caller --> Dependency`). Keep it high-level (module-to-module, not file-to-file).

```mermaid
flowchart LR
    testing_vitest["testing/vitest-pipeline"] --> frontend_shell["frontend/app-shell"]
    database_schema["database/schema-and-rls"]
```

`database/schema-and-rls` has no edges yet: nothing imports `src/types/database.ts` until `M0.4` adds `src/lib/supabase/*`.
