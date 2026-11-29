import { NextResponse, type NextRequest } from "next/server";

import { APP_HOME_PATH, getAuthRedirect } from "@/lib/auth/routes";
import { updateSession } from "@/lib/supabase/session";

/**
 * Next.js 16 Proxy (formerly Middleware): refreshes the Supabase session on
 * every matched request, then applies the route policy in `@/lib/auth/routes`.
 *
 * This is an optimistic check for page navigation, not the security boundary.
 * Postgres RLS is the boundary, and Route Handlers / Server Actions must
 * verify the user themselves.
 */
export async function proxy(request: NextRequest) {
  const session = await updateSession(request);

  const target = getAuthRedirect({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    isAuthenticated: session.isAuthenticated,
  });

  if (target !== null) {
    // Defense in depth against open redirects: never leave this origin, even
    // if a future change to the route policy returns an unsafe target.
    const destination = new URL(target, request.url);
    const sameOrigin = destination.origin === request.nextUrl.origin;
    const redirect = NextResponse.redirect(sameOrigin ? destination : new URL(APP_HOME_PATH, request.url));
    // The redirect depends on who is asking, so no shared cache may keep it.
    redirect.headers.set("Cache-Control", "private, no-store");
    return session.applyTo(redirect);
  }

  return session.applyTo(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    // Everything except Next.js internals (/_next/*), the favicon and image
    // files. The matcher must stay a literal: Next.js reads it at build time.
    "/((?!_next/|favicon\\.ico$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)",
  ],
};
