/**
 * Pure route-access policy used by `src/proxy.ts`. No Next.js, React or
 * Supabase imports, so it is unit-testable offline.
 *
 * Deny by default: every path is `protected` unless listed below. Route groups
 * such as `(app)` do not appear in URLs, so the policy works on URL paths.
 */

export const LOGIN_PATH = "/login";
export const SIGNUP_PATH = "/signup";
export const APP_HOME_PATH = "/";
/** Query parameter that carries the page to return to after logging in. */
export const NEXT_PARAM = "next";

/**
 * - `guest-only`: login and signup pages; logged-in users are sent away.
 * - `public`: reachable logged in or out (`/auth/*`, reserved for the email
 *   confirmation and callback handlers that M0.5 adds).
 * - `api`: Route Handlers; the proxy only refreshes the session and never
 *   redirects, so each handler must check the user itself and return 401.
 * - `protected`: everything else; logged-out users go to `/login`.
 */
export type RouteAccess = "guest-only" | "public" | "api" | "protected";

const GUEST_ONLY_PATHS: ReadonlySet<string> = new Set([LOGIN_PATH, SIGNUP_PATH]);
const PUBLIC_PREFIXES: readonly string[] = ["/auth"];
const API_PREFIX = "/api";
const MAX_NEXT_PATH_LENGTH = 2048;
const PLACEHOLDER_ORIGIN = "http://phub.invalid";

function stripTrailingSlashes(pathname: string): string {
  const stripped = pathname.replace(/\/+$/, "");
  return stripped === "" ? "/" : stripped;
}

function isUnderPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function classifyPath(pathname: string): RouteAccess {
  const path = stripTrailingSlashes(pathname);
  if (GUEST_ONLY_PATHS.has(path)) return "guest-only";
  if (PUBLIC_PREFIXES.some((prefix) => isUnderPrefix(path, prefix))) return "public";
  if (isUnderPrefix(path, API_PREFIX)) return "api";
  return "protected";
}

/** Backslashes and control characters are rewritten or dropped by URL parsers (`/\evil.com` becomes `//evil.com`). */
function hasUnsafeCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f || value[index] === "\\") return true;
  }
  return false;
}

/**
 * Returns a same-origin path to a protected page (`pathname + search + hash`),
 * or `null` if the value is unsafe. Use it on every `?next=` value before
 * redirecting to it, to prevent open redirects (`//evil.com`, `https://…`).
 */
export function sanitizeNextPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_NEXT_PATH_LENGTH) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || hasUnsafeCharacters(raw)) return null;

  let url: URL;
  try {
    url = new URL(raw, PLACEHOLDER_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PLACEHOLDER_ORIGIN) return null;
  // Re-check after normalization: dot segments collapse "/.//evil.example"
  // (or "/%2e//…", "/a/..//…") into "//evil.example", a protocol-relative URL.
  if (url.pathname.startsWith("//")) return null;
  // Only protected pages are worth returning to; this also blocks /login loops.
  if (classifyPath(url.pathname) !== "protected") return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Login URL for a logged-out visitor, remembering the page they asked for (but not the default home). */
export function buildLoginRedirect(requestedPath: string): string {
  const next = sanitizeNextPath(requestedPath);
  if (next === null || next === APP_HOME_PATH) return LOGIN_PATH;
  return `${LOGIN_PATH}?${new URLSearchParams({ [NEXT_PARAM]: next }).toString()}`;
}

export type AuthRedirectInput = {
  /** `request.nextUrl.pathname` */
  readonly pathname: string;
  /** `request.nextUrl.search`, including the leading `?`, or `""` */
  readonly search: string;
  readonly isAuthenticated: boolean;
};

/** Path to redirect to (always same-origin, starting with one `/`), or `null` to let the request through. */
export function getAuthRedirect({ pathname, search, isAuthenticated }: AuthRedirectInput): string | null {
  const access = classifyPath(pathname);

  if (access === "protected" && !isAuthenticated) {
    return buildLoginRedirect(`${pathname}${search}`);
  }
  if (access === "guest-only" && isAuthenticated) {
    const next = sanitizeNextPath(new URLSearchParams(search).get(NEXT_PARAM));
    return next ?? APP_HOME_PATH;
  }
  return null;
}
