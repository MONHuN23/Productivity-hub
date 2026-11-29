# Auth Pages, Callback & User Settings UI

- **Category:** `frontend`
- **Last Updated:** 2026-11-29 — Added `/login`, `/signup`, `/auth/callback`, `/settings` with lazy `user_settings` upsert, and pure Zod validation helpers in `M0.5`.
- **Verified Against:** `Task M0.5`

## Purpose

Owns the user-facing authentication flow (`/login`, `/signup`, PKCE `/auth/callback` route handler) and the `/settings` preferences screen backed by `public.user_settings`, together with their pure Zod validation and safe error-mapping modules.

## Actual File Locations

| Path | Role |
| :--- | :--- |
| `src/app/(auth)/layout.tsx` | Centered guest layout for `/login` and `/signup` |
| `src/app/(auth)/login/page.tsx` | Server Component reading `?next=` through `sanitizeNextPath()` and rendering `<LoginForm />` |
| `src/app/(auth)/signup/page.tsx` | Server Component rendering `<SignupForm />` |
| `src/app/auth/callback/route.ts` | Public `/auth/*` Route Handler exchanging PKCE `?code=` for a session and redirecting to a sanitized same-origin path |
| `src/components/auth/LoginForm.tsx` | Client Component email/password sign-in form with Zod validation and empty, loading, error, and offline states |
| `src/components/auth/SignupForm.tsx` | Client Component account creation form with confirmation-email and immediate-session paths plus all 4 UI states |
| `src/app/(app)/settings/page.tsx` | Server Component loading `user_settings` (`maybeSingle()`) via `createServerSupabaseClient()` |
| `src/app/(app)/settings/loading.tsx` | Skeleton loading state for `/settings` |
| `src/components/settings/SettingsForm.tsx` | Client Component performing lazy upsert to `user_settings` (`timezone` IANA dropdown with browser detection, `week_starts_on` Mon/Sun, `ai_provider` `gemini` \| `openai`) |
| `src/lib/validation/auth.ts` | Pure Zod schemas (`loginSchema`, `signupSchema`) and `mapAuthError()` (offline detection + safe plain-English messages) |
| `src/lib/validation/settings.ts` | Pure Zod `settingsSchema`, `isValidIanaTimezone()`, `detectBrowserTimezone()`, `getSupportedTimezones()`, and DB normalizers |

## Entry Points

- `LoginPage` (`src/app/(auth)/login/page.tsx`) & `LoginForm` (`src/components/auth/LoginForm.tsx`) — Authenticates via `supabase.auth.signInWithPassword` and navigates to `sanitizeNextPath(nextPath) ?? APP_HOME_PATH`.
- `SignupPage` (`src/app/(auth)/signup/page.tsx`) & `SignupForm` (`src/components/auth/SignupForm.tsx`) — Registers via `supabase.auth.signUp` with `/auth/callback` redirect URL.
- `GET` (`src/app/auth/callback/route.ts`) — Calls `supabase.auth.exchangeCodeForSession(code)` and redirects to a sanitized same-origin target or `/login?error=confirmation_failed`.
- `SettingsPage` (`src/app/(app)/settings/page.tsx`) & `SettingsForm` (`src/components/settings/SettingsForm.tsx`) — Loads existing `user_settings` (or falls back to defaults + detected browser timezone) and lazily upserts on submit with `{ onConflict: "user_id" }`.

## Dependencies (What This Module Uses)

- **Internal modules:**
  - [frontend/app-shell.md](app-shell.md) — Uses `RootLayout`, `AppShellLayout`, theme tokens, and `cn()`.
  - [backend/auth-proxy.md](../backend/auth-proxy.md) — Uses `sanitizeNextPath`, `NEXT_PARAM`, `LOGIN_PATH`, `SIGNUP_PATH`, and `APP_HOME_PATH` from `src/lib/auth/routes.ts`.
  - [database/supabase-clients.md](../database/supabase-clients.md) — Uses `createBrowserSupabaseClient()` in client forms and `createServerSupabaseClient()` in Server Components and `/auth/callback`.
  - [database/schema-and-rls.md](../database/schema-and-rls.md) — Reads and upserts `public.user_settings` under RLS.
- **Key external packages / services:**
  - `zod` — Client-side form and settings validation before calling Supabase.
  - `lucide-react` — Status and form icons.

## Dependent Modules (What Uses This Module)

- [frontend/app-shell.md](app-shell.md) — `Sidebar.tsx` imports `mapAuthError()` from `src/lib/validation/auth.ts`.
- [testing/vitest-pipeline.md](../testing/vitest-pipeline.md) — `tests/lib/validation/{auth,settings}.test.ts` test the pure validation modules; `tests/architecture/server-only-boundary.test.ts` checks `LoginForm.tsx`, `SignupForm.tsx`, and `SettingsForm.tsx`.

## Important Implementation Details & Invariants

- **Open-redirect safety:** Every `?next=` value is sanitized with `sanitizeNextPath()` in `/login`, `LoginForm`, and `/auth/callback` (plus a same-origin URL check in `/auth/callback`).
- **No raw error leakage:** `mapAuthError()` and `SettingsForm` map provider/network errors to safe, plain-English messages and never display raw Supabase error strings or stack traces.
- **Lazy upsert without client-supplied `user_id`:** `SettingsForm` omits `user_id` from the upsert payload (`{ onConflict: "user_id" }`), relying on Postgres `default auth.uid()` and RLS `(select auth.uid()) = user_id`.
- **Four UI states:** Auth forms and `/settings` implement loading, empty (first-time defaults / initial form), error, and offline/network failure states.
