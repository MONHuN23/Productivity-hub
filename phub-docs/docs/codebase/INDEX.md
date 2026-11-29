# ProductivityHub — Codebase Documentation Index

- **Last Updated:** 2026-11-29 — Created initial codebase documentation structure (pre-code bootstrap; no application code exists yet).
- **Codebase State:** Pre-code (`0` active module docs). Module docs are created only when real source code for that module is implemented.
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
| `frontend/` | Desktop UI shell, App Router pages, and feature components (`src/app/(auth)/*`, `src/app/(app)/*`, `src/components/*`) | *No code yet* |
| `backend/` | Next.js API routes, auth middleware, and server-side request/env guards (`src/middleware.ts`, `src/app/api/*`, `src/lib/env.ts`) | *No code yet* |
| `domain/` | Pure TypeScript domain & document-sync logic with zero DB/UI imports (`src/lib/domain/*`, `src/types/sync.ts`) | *No code yet* |
| `database/` | SQL migrations, RLS policies, generated types, and Supabase client wrappers (`supabase/migrations/*`, `src/types/database.ts`, `src/lib/supabase/*`) | *No code yet* |
| `integrations/` | Server-only AI providers (Vercel AI SDK v6 — Gemini/OpenAI) and document parsing adapters (`src/lib/ai/*`) | *No code yet* |
| `testing/` | Vitest unit test suites, mocks, fixtures, and RLS/smoke verification scripts (`tests/*`, `vitest.config.ts`) | *No code yet* |

---

## §3 Active Module Registry

> **Truth-only rule:** List only modules backed by real files currently in the repository. Never add planned-but-unimplemented modules here.

| Module | Category | Doc | Actual Source Path(s) | Last Verified |
| :--- | :--- | :--- | :--- | :--- |
| *(None yet — populate as `M0.1`+ introduces real code)* | — | — | — | — |

---

## §4 Module Dependency Map

> **Truth-only rule:** Maintain a lightweight Mermaid `flowchart LR` showing directional dependencies between **actually implemented** major modules only (`Caller --> Dependency`). Keep it high-level (module-to-module, not file-to-file).

*(No implemented modules yet. Add the Mermaid dependency graph here once the first connected application modules exist in `M0.3`+.)*
