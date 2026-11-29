import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

type PendingCookie = { name: string; value: string; options: CookieOptions };

export type ProxySession = {
  /** True only for a verified JWT with a user (`sub`) and the `authenticated` role. */
  readonly isAuthenticated: boolean;
  /**
   * Copies refreshed (or cleared) auth cookies and the no-cache headers onto
   * the response the proxy returns. Must be applied to redirects too:
   * Supabase refresh tokens are single-use, so a dropped cookie logs the user out.
   */
  applyTo<T extends NextResponse>(response: T): T;
};

/** Accepts only claims for a signed-in user. Rejects missing claims, a missing `sub`, and non-`authenticated` roles such as `anon`. */
function isAuthenticatedClaims(claims: { sub?: unknown; role?: unknown } | null | undefined): boolean {
  return typeof claims?.sub === "string" && claims.sub.length > 0 && claims.role === "authenticated";
}

/**
 * Refreshes the Supabase session for one proxy request and reports whether
 * the user is signed in.
 *
 * `getClaims()` verifies the access token's signature: locally against the
 * project's JWKS for asymmetric keys, or through the Auth server for a legacy
 * symmetric secret. It also refreshes an expiring token through `setAll`.
 * Any error counts as logged out (fail closed).
 */
export async function updateSession(request: NextRequest): Promise<ProxySession> {
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();
  const pendingCookies = new Map<string, PendingCookie>();
  const pendingHeaders = new Map<string, string>();

  const supabase = createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const cookie of cookiesToSet) {
          // Update the request too, so Server Components rendered after the
          // proxy (via NextResponse.next({ request })) see the new tokens.
          request.cookies.set(cookie.name, cookie.value);
          pendingCookies.set(cookie.name, cookie);
        }
        for (const [key, value] of Object.entries(headers)) {
          pendingHeaders.set(key, value);
        }
      },
    },
  });

  // Keep getClaims() as the first call on the client, so the refresh
  // completes (and setAll runs) before any response is built.
  let isAuthenticated = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    isAuthenticated = error === null && isAuthenticatedClaims(data?.claims);
  } catch {
    isAuthenticated = false;
  }

  return {
    isAuthenticated,
    applyTo(response) {
      for (const { name, value, options } of pendingCookies.values()) {
        response.cookies.set(name, value, options);
      }
      for (const [key, value] of pendingHeaders) {
        response.headers.set(key, value);
      }
      return response;
    },
  };
}
