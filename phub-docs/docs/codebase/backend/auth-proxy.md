# Auth Proxy & Route Policy

- **Category:** `backend`
- **Last Updated:** 2026-12-01 — Added `backend/document-sync-api.md` (`M4.1`) to dependent modules (proxy and route policy unchanged since `M0.4`).
- **Verified Against:** `Task M0.4`

## Purpose

Runs before every matched request. It refreshes the Supabase session cookies, then redirects logged-out visitors from protected pages to `/login`, and logged-in users away from `/login` and `/signup`. The access policy is a pure module, so it can be tested offline. The proxy is an optimistic navigation check. The security boundary is Postgres RLS plus the checks that each Route Handler and Server Action does itself.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/proxy.ts` | The Next.js 16 Proxy file (formerly `middleware.ts`): named export `proxy(request)` and a literal `config.matcher`. Builds the redirect and runs the same-origin guard. |
| `src/lib/auth/routes.ts` | Pure policy: `classifyPath`, `getAuthRedirect`, `buildLoginRedirect`, `sanitizeNextPath`, plus the constants `LOGIN_PATH`, `SIGNUP_PATH`, `APP_HOME_PATH` and `NEXT_PARAM`. No Next.js, React or Supabase imports. |

## Entry Points

- `proxy(request: NextRequest)` (`src/proxy.ts`) — returns a 307 redirect (`Cache-Control: private, no-store`) or `NextResponse.next({ request })`. Both carry any refreshed or cleared auth cookies.
- `classifyPath(pathname)` — returns `guest-only` (`/login`, `/signup`), `public` (`/auth`, `/auth/*`), `api` (`/api`, `/api/*`) or `protected` (everything else, `/` included).
- `getAuthRedirect({ pathname, search, isAuthenticated })` — returns the redirect path, or `null` to pass the request through.
- `sanitizeNextPath(raw)` — returns a same-origin path to a protected page, or `null`. **Every `?next=` consumer must use it**, including the M0.5 `/login` page after sign-in.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [database/supabase-clients.md](../database/supabase-clients.md) — `updateSession()` refreshes the session and reports `isAuthenticated`.
- **Key external packages / services:**
  - `next/server` — `NextRequest`, `NextResponse`.

## Dependent Modules (What Uses This Module)

- [backend/document-sync-api.md](document-sync-api.md) — `/api/documents/*` is classified `api` (`classifyPath`), so the proxy only refreshes the session and the handlers return `401` themselves; the proxy also buffers these bodies up to `proxyClientMaxBodySize`.
- [frontend/app-shell.md](../frontend/app-shell.md) — `src/app/(app)/layout.tsx` and `src/components/layout/Sidebar.tsx` import `LOGIN_PATH`.
- [frontend/auth-and-settings.md](../frontend/auth-and-settings.md) — `/login`, `LoginForm`, `SignupForm`, `/settings`, and `/auth/callback` import `sanitizeNextPath`, `NEXT_PARAM`, `LOGIN_PATH`, `SIGNUP_PATH`, and `APP_HOME_PATH`.
- [frontend/goals-and-life-areas.md](../frontend/goals-and-life-areas.md) — `src/app/(app)/goals/page.tsx` imports `LOGIN_PATH` for defense-in-depth redirect.
- [frontend/habits.md](../frontend/habits.md) — `src/app/(app)/habits/page.tsx` imports `LOGIN_PATH` for defense-in-depth redirect.
- [frontend/tasks-and-projects.md](../frontend/tasks-and-projects.md) — `src/app/(app)/tasks/page.tsx`, `src/app/(app)/projects/page.tsx`, and `src/app/(app)/projects/[id]/page.tsx` import `LOGIN_PATH` for defense-in-depth redirects.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/auth/routes.test.ts` (pure policy), `tests/proxy.test.ts` (fake Supabase client and matcher) and `tests/proxy.real-client.test.ts` (real client, logged out, no network).

## Important Implementation Details & Invariants

- **Deny by default.** Route groups like `(app)` are not in URLs, so the policy works on paths. Anything not listed is `protected`, and lookalikes (`/login-help`, `/authors`, `/apis`) stay protected. Trailing slashes are ignored. Case variants (`/Login`) count as protected, the stricter outcome.
- **API routes are never redirected.** The proxy only refreshes their session. Each Route Handler must call `getClaims()` itself and return 401.
- **`/auth/*` is public on purpose.** It is reserved for M0.5's email-confirmation and callback handlers, which logged-out users must reach.
- **The `?next=` flow:**
  - A logged-out visit to `/goals?view=all` redirects to `/login?next=%2Fgoals%3Fview%3Dall`. A visit to `/` redirects to plain `/login`.
  - A logged-in visit to `/login?next=…` goes to the sanitized target, or to `/`.
- **The open-redirect defence has two layers:**
  1. `sanitizeNextPath` first checks the raw value. It must start with one `/`, and must contain no `//` prefix, backslash or control character, and be at most 2048 characters. The value is then resolved against a placeholder origin. The **normalized** pathname must not start with `//`, because dot segments collapse `/.//evil`, `/%2e//evil` and `/a/..//evil` into `//evil` (B-02). The target must also classify as `protected`, which blocks `/login` loops and `/api` targets.
  2. `proxy.ts` resolves the target and falls back to `/` if its origin differs from the request's.
- **The matcher** runs on everything except `/_next/*`, `/favicon.ico` and paths ending in `svg|png|jpg|jpeg|gif|webp|avif|ico`. It must stay a literal, because Next reads it at build time. A future dynamic route whose segment ends in an image extension would skip the proxy. RLS still applies, but pages must check auth themselves anyway.
- Unit tests check the matcher with `unstable_doesMiddlewareMatch` from `next/experimental/testing/server`. That API is experimental and may change on a Next.js upgrade.
- **Server Functions** go through the proxy only as POSTs to their page path. A moved or excluded path silently loses proxy coverage, so they must verify the user themselves (Next.js Data Security guide).
- **Before `/login` exists (M0.5),** the redirect lands on Next's 404 page. Logged-out users are not redirected again, because `/login` is `guest-only`.
