import { NextResponse, type NextRequest } from "next/server";

import {
  APP_HOME_PATH,
  LOGIN_PATH,
  NEXT_PARAM,
  sanitizeNextPath,
} from "@/lib/auth/routes";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Handles Supabase Auth PKCE email confirmation callbacks (`/auth/callback`).
 * `/auth/*` is marked `public` in `src/lib/auth/routes.ts` so logged-out users
 * can complete confirmation and receive session cookies.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = sanitizeNextPath(searchParams.get(NEXT_PARAM)) ?? APP_HOME_PATH;

  if (code) {
    try {
      const supabase = await createServerSupabaseClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const destination = new URL(next, origin);
        if (destination.origin === origin) {
          return NextResponse.redirect(destination);
        }
        return NextResponse.redirect(new URL(APP_HOME_PATH, origin));
      }
    } catch {
      // Fall through to the confirmation_failed redirect below.
    }
  }

  const failureUrl = new URL(LOGIN_PATH, origin);
  failureUrl.searchParams.set("error", "confirmation_failed");
  return NextResponse.redirect(failureUrl);
}
