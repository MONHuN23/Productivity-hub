import { handleExport } from "@/lib/documents/export-handler";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** `GET /api/documents/[id]/export` — design doc §8.3. Logic lives in `src/lib/documents/export-handler.ts`. */
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleExport(await context.params, { getSupabase: createServerSupabaseClient });
}
