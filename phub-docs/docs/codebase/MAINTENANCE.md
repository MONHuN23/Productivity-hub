# Codebase Documentation Maintenance Guidelines

> **Status:** Permanent, mandatory workflow gate for all agents (Claude, Gemini, Codex) on every code-changing task.
> **Navigation entry point:** [INDEX.md](INDEX.md) · **Module template:** [TEMPLATE.md](TEMPLATE.md)

---

## §1 Core Principles

1. **Actual codebase only:** Every file path, entry point, dependency arrow, and detail in `phub-docs/docs/codebase/` must match code that **currently exists** in the repository. Never document planned, future, or speculative code.
2. **Concise & code-free:** Target **50–120 lines** per module doc. Summarize purpose, contracts, and invariants — **never duplicate source code** or repeat general architecture already captured in [../../context.md](../../context.md).
3. **Explicit bidirectional cross-references:** When Module A imports or calls Module B, Module A's `Dependencies` must link to Module B's doc AND Module B's `Dependent Modules` must link back to Module A's doc.
4. **One lightweight dependency graph:** Keep the Mermaid `flowchart LR` in [INDEX.md](INDEX.md) §4 at module granularity (`Caller --> Dependency`) so any agent can trace blast radius in seconds.

---

## §2 When to Create, Update, or Remove Docs

| Change in Task | Required Action in `phub-docs/docs/codebase/` |
| :--- | :--- |
| First real code added for a new logical module | Create `<category>/<module>.md` from [TEMPLATE.md](TEMPLATE.md), add a row to [INDEX.md](INDEX.md) §3, and add its edges to [INDEX.md](INDEX.md) §4. |
| File added, renamed, moved, or deleted in an existing module | Update `Actual File Locations` and `Entry Points` in that module's doc (remove stale paths immediately). |
| New internal dependency added or removed | Update **both** the caller's `Dependencies` and the callee's `Dependent Modules`, and update [INDEX.md](INDEX.md) §4. |
| Important invariant, RLS rule, validation boundary, or fallback behavior changed | Update `Important Implementation Details & Invariants` and `Last Updated` in the affected module doc(s). |
| Entire module removed or merged into another | Delete or merge the module doc, update all cross-references pointing to it, and update [INDEX.md](INDEX.md) §3 & §4. |
| Docs-only / non-code task | Skip codebase module docs and state `"phub-docs/docs/codebase/: skipped (no code changes)"` in your task summary. |

---

## §3 Mandatory Workflow Gate

Updating affected `phub-docs/docs/codebase/*` files is **not** optional cleanup:

- **Before coding:** Read [INDEX.md](INDEX.md) and only the module doc(s) relevant to the task.
- **Before marking `IMPLEMENTED_UNVERIFIED`:** Update every affected module doc and [INDEX.md](INDEX.md) (or explicitly verify none were affected). A code-changing task is incomplete until codebase docs reflect the new code.
- **In the task handover / knowledge-maintenance summary:** State exactly which `phub-docs/docs/codebase/*` files were created/updated (or why none changed).
- **On git merge conflicts:** Keep documentation entries strictly matching the files that actually exist in the merged tree, verify bidirectional module links, and reconcile the Mermaid dependency graph in [INDEX.md](INDEX.md) §4 against real imports.

---

## §4 Module Grouping Rules (Avoiding File Explosion)

- Create **one doc per coherent logical module**, not one doc per individual file or tiny component.
- Examples of good granularity once code exists:
  - `database/schema-and-rls.md`, `database/supabase-clients.md`
  - `backend/auth-proxy.md`, `backend/env-config.md`, `backend/document-sync-api.md`
  - `domain/dates-streaks-progress.md`, `domain/document-parsers-patcher.md`, `domain/reconciler.md`
  - `integrations/ai-document-pipeline.md`
  - `frontend/app-shell-and-auth.md`, `frontend/life-os-crud.md`, `frontend/document-sync-ui.md`, `frontend/calendar-and-dashboard.md`
  - `testing/unit-and-rls-suite.md`
- Split a module doc only if it grows past ~150 lines or covers two clearly separate responsibilities.
