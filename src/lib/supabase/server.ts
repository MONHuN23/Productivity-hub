import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

/**
 * Supabase client for Server Components, Route Handlers and Server Actions.
 *
 * Create a new client per request; never share one across requests. It reads
 * the user's session cookies, so every query runs as that user and Postgres
 * RLS applies. There is no service-role key anywhere in user-facing code.
 *
 * To decide access, call `supabase.auth.getClaims()` (verifies the JWT) or
 * `getUser()` (asks the Auth server). Never trust `getSession()` alone: its
 * user object comes straight from the cookie.
 *
 * Importing `next/headers` makes Next.js reject this module at build time if
 * a Client Component imports it.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();

  return createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. That is safe to ignore
          // here because src/proxy.ts refreshes the session on every request
          // before rendering. Route Handlers and Server Actions can write.
        }
      },
    },
  });
}
