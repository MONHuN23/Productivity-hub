import { handleApply } from "@/lib/documents/apply-handler";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** `POST /api/documents/apply` — design doc §8.2. Logic lives in `src/lib/documents/apply-handler.ts`. */
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  return handleApply(request, { getSupabase: createServerSupabaseClient });
}
