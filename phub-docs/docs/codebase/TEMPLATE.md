# Module Documentation Template

> Copy this template when creating a new module doc at `phub-docs/docs/codebase/<category>/<module>.md`.
> **Rules:** Document **only code that currently exists** in the repo. Target **50–120 lines**. Never paste source code blocks — link to real files and summarize contracts/invariants concisely. See [MAINTENANCE.md](MAINTENANCE.md).

---

```markdown
# <Module Name>

- **Category:** `<frontend | backend | domain | database | integrations | testing>`
- **Last Updated:** YYYY-MM-DD — <One sentence describing newest code change reflected here.>
- **Verified Against:** `Task M<n>.<k>`

## Purpose

<2–4 plain sentences explaining what this module currently does and what responsibility boundary it owns.>

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/...` | <Short one-line role of this file> |

## Entry Points

- `<symbol / route / component>` (`src/...`) — <Inputs, outputs, or HTTP method/path contract in one line.>

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [<category>/<module>.md](../<category>/<module>.md) — <Why this dependency exists.>
- **Key external packages / services:**
  - `<package-or-service>` — <What it is used for here.>

*(Write `None` if pure/standalone.)*

## Dependent Modules (What Uses This Module)

- [<category>/<module>.md](../<category>/<module>.md) — <How the caller uses this module.>

*(Write `None yet` if nothing imports it yet. Keep this section bidirectionally in sync with callers.)*

## Important Implementation Details & Invariants

- <Non-obvious behavior, security/RLS boundary, validation rule, error/fallback handling, or edge-case constraint.>
- <Do not duplicate full code or general project background already in `phub-docs/context.md`.>
```
