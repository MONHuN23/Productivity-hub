import { handleAnalyze } from "@/lib/documents/analyze-handler";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** `POST /api/documents/analyze` — design doc §8.1. Logic lives in `src/lib/documents/analyze-handler.ts`. */
export const runtime = "nodejs";
/** One AI call (45 s timeout) plus parsing; §8 common rules. */
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleAnalyze(request, { getSupabase: createServerSupabaseClient });
}
