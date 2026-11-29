import { createBrowserClient } from "@supabase/ssr";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

/**
 * Supabase client for Client Components.
 *
 * Uses only the public URL and publishable key; the session lives in cookies
 * that `src/proxy.ts` refreshes. `createBrowserClient` returns one shared
 * instance per browser tab. RLS (`auth.uid() = user_id`) is the data boundary.
 */
export function createBrowserSupabaseClient() {
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();
  return createBrowserClient<Database>(supabaseUrl, supabasePublishableKey);
}
