# Supabase SSR Clients & Session Refresh

- **Category:** `database`
- **Last Updated:** 2026-12-01 — Added `frontend/dashboard.md` (`M5.2`) to dependent modules (clients unchanged since `M0.4`).
- **Verified Against:** `Task M0.4`

## Purpose

Creates typed (`Database`) Supabase clients that carry the user's session in cookies, so every query runs as that user and Postgres RLS applies. There are three factories: one for browser code, one for Server Components, Route Handlers and Server Actions, and one used only by the proxy to refresh the session and decide whether the user is signed in. No service-role key is used anywhere.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/lib/supabase/client.ts` | `createBrowserSupabaseClient()`, wrapping `createBrowserClient<Database>` (one shared instance per tab). |
| `src/lib/supabase/server.ts` | `createServerSupabaseClient()` (async), wrapping `createServerClient<Database>` on `next/headers` `cookies()`. |
| `src/lib/supabase/session.ts` | `updateSession(request)` for `src/proxy.ts`: it binds cookies to the `NextRequest`, calls `getClaims()`, and returns `{ isAuthenticated, applyTo(response) }`. |

## Entry Points

- `createBrowserSupabaseClient()` (`client.ts`) — for Client Components only.
- `await createServerSupabaseClient()` (`server.ts`) — create one per request; never share it across requests.
- `updateSession(request)` (`session.ts`) — `applyTo(response)` copies the pending auth cookies (with their options) and the library's no-cache headers onto the response the proxy returns.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [database/schema-and-rls.md](schema-and-rls.md) — the `Database` type from `src/types/database.ts` types every client.
  - [backend/env-config.md](../backend/env-config.md) — `getPublicEnv()` supplies the URL and publishable key.
- **Key external packages / services:**
  - `@supabase/ssr` 0.12.7 — `createBrowserClient`, `createServerClient` (`getAll` / `setAll` cookie API only; the deprecated `get` / `set` / `remove` API is not used).
  - `@supabase/supabase-js` / `auth-js` 2.119.2 — `auth.getClaims()`.
  - `next/headers`, `next/server` — request and response cookies.

## Dependent Modules (What Uses This Module)

- [backend/document-sync-api.md](../backend/document-sync-api.md) — the three `src/app/api/documents/*/route.ts` files pass `createServerSupabaseClient` to their handlers (one client per request; RLS).
- [backend/auth-proxy.md](../backend/auth-proxy.md) — `src/proxy.ts` calls `updateSession()` on every matched request.
- [frontend/app-shell.md](../frontend/app-shell.md) — `src/app/(app)/layout.tsx` calls `createServerSupabaseClient()`, and `src/components/layout/Sidebar.tsx` calls `createBrowserSupabaseClient()` for sign-out.
- [frontend/auth-and-settings.md](../frontend/auth-and-settings.md) — `LoginForm`, `SignupForm`, and `SettingsForm` call `createBrowserSupabaseClient()`; `/settings` and `/auth/callback` call `createServerSupabaseClient()`.
- [frontend/goals-and-life-areas.md](../frontend/goals-and-life-areas.md) — `src/app/(app)/goals/page.tsx` calls `createServerSupabaseClient()`; `GoalsWorkspace`, `LifeAreaModal`, `DeleteLifeAreaDialog`, `GoalModal`, and `DeleteGoalDialog` call `createBrowserSupabaseClient()`.
- [frontend/habits.md](../frontend/habits.md) — `src/app/(app)/habits/page.tsx` calls `createServerSupabaseClient()`; `HabitsWorkspace`, `HabitModal`, and `DeleteHabitDialog` call `createBrowserSupabaseClient()`.
- [frontend/calendar.md](../frontend/calendar.md) — `src/app/(app)/calendar/page.tsx` calls `createServerSupabaseClient()`; `CalendarWorkspace` calls `createBrowserSupabaseClient()`.
- [frontend/dashboard.md](../frontend/dashboard.md) — `src/app/(app)/page.tsx` calls `createServerSupabaseClient()`; `DashboardWorkspace` calls `createBrowserSupabaseClient()`.
- [frontend/tasks-and-projects.md](../frontend/tasks-and-projects.md) — `src/app/(app)/{tasks,projects,projects/[id]}/page.tsx` call `createServerSupabaseClient()`; `TasksWorkspace`, `TaskModal`, `DeleteTaskDialog`, `ProjectDetailWorkspace`, `ProjectModal`, and `DeleteProjectDialog` call `createBrowserSupabaseClient()`.
- [frontend/document-sync-ui.md](../frontend/document-sync-ui.md) — `DocumentSyncPanel` calls `createBrowserSupabaseClient()` to read `project_documents` under RLS.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — the proxy tests run `session.ts` (one file with a fake `@supabase/ssr`, one with the real one). The boundary test names `client.ts` as a browser module and `server.ts` / `session.ts` as server-only.

## Important Implementation Details & Invariants

- **Deciding access:** use `getClaims()` (it verifies the JWT signature against the project JWKS, or falls back to the Auth server for a symmetric secret) or `getUser()`. Never use `getSession()` alone, because its user object comes straight from the cookie. Signed in means a verified `sub` **and** `role === "authenticated"`.
- **Fail closed:** a `getClaims()` error, a thrown network failure or a malformed cookie all count as logged out.
- **Session refresh:**
  - In `session.ts`, `getClaims()` is the first and only call on the client, so a refresh (and its `setAll`) finishes before any response is built.
  - `setAll` also updates `request.cookies`, so Server Components see the new tokens through `NextResponse.next({ request })`.
  - Refreshed **and** cleared cookies go onto redirects as well. Supabase refresh tokens are single-use, so dropping them would log the user out.
- **Server Components** cannot write cookies. `server.ts` swallows that `setAll` error on purpose, because the proxy refreshes the session first. Route Handlers and Server Actions can write. Their responses are dynamic, so Next marks them uncacheable. The library's extra cache headers are applied only in the proxy.
- **Client boundary:** importing `next/headers` makes Next reject `server.ts` at build time if a Client Component imports it. The static boundary test also covers `session.ts`.
- **Cookie attributes** are the `@supabase/ssr` defaults (`path=/`, `SameSite=Lax`, not `HttpOnly` so the browser client can read them). The same `cookieOptions` / `encode` settings must be used in all three factories if they ever change.
