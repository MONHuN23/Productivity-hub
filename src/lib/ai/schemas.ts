import { z } from "zod";

/**
 * Stage 2 AI output contract (design doc `docs/design/document-sync-design.md` §7.2).
 *
 * Two schemas (B-04):
 * - `DocumentAnalysisWireSchema` is what the model receives (`Output.object({ schema })`). It
 *   has types, enums and nullability only. Gemini rejects schemas with length limits, item
 *   caps, string formats or number bounds ("too many states for serving", HTTP 400), so none
 *   of those may appear here.
 * - `AiTaskSchema` / `DocumentAnalysisSchema` are the strict contract. The orchestrator checks
 *   every returned task against `AiTaskSchema` and drops tasks that fail it, so nothing that
 *   breaks the limits below ever reaches reconciliation.
 * OpenAI receives the wire schema with `strictJsonSchema: false` (see `provider.ts`).
 */

/** §1 `MAX_AI_TASKS`. */
export const MAX_AI_TASKS = 100;
/** §7.2 summary cap (UTF-16 units, as Zod counts). */
export const MAX_AI_SUMMARY_CHARS = 500;

export const AiTaskSchema = z.object({
  title: z.string().trim().min(1).max(300),
  status: z.enum(["todo", "in_progress", "done"]),
  priority: z.enum(["low", "medium", "high"]).nullable(),
  /** `YYYY-MM-DD`, a real calendar date. */
  due_date: z.iso.date().nullable(),
  section: z.string().trim().max(80).nullable(),
  /** Must be a verbatim substring of the document (checked after the call, §7.3). */
  evidence_quote: z.string().trim().min(1).max(500),
  /** `"line 12"` | `"page 3"`. */
  source_location: z.string().trim().max(120).nullable(),
  confidence: z.number().min(0).max(1),
});

export const DocumentAnalysisSchema = z.object({
  /** Neutral 1–3 sentence summary (→ `project_documents.last_summary`). */
  summary: z.string().trim().max(MAX_AI_SUMMARY_CHARS),
  tasks: z.array(AiTaskSchema).max(MAX_AI_TASKS),
});

/** Sent to the model. Same fields as `AiTaskSchema`, no limits (see the file comment). */
export const AiTaskWireSchema = z.object({
  title: z.string(),
  status: z.enum(["todo", "in_progress", "done"]),
  priority: z.enum(["low", "medium", "high"]).nullable(),
  due_date: z.string().nullable(),
  section: z.string().nullable(),
  evidence_quote: z.string(),
  source_location: z.string().nullable(),
  confidence: z.number(),
});

export const DocumentAnalysisWireSchema = z.object({
  summary: z.string(),
  tasks: z.array(AiTaskWireSchema),
});

export type AiTask = z.infer<typeof AiTaskSchema>;
export type DocumentAnalysis = z.infer<typeof DocumentAnalysisSchema>;
export type DocumentAnalysisWire = z.infer<typeof DocumentAnalysisWireSchema>;

/** Result of `toStrictAnalysis`: strict tasks plus how many returned tasks were dropped. */
export interface StrictAnalysis {
  summary: string;
  tasks: AiTask[];
  droppedInvalid: number;
}

/**
 * Applies the strict contract to a wire-valid model output, task by task:
 * - `summary` is trimmed and cut to `MAX_AI_SUMMARY_CHARS` (never inside a surrogate pair);
 * - only the first `MAX_AI_TASKS` tasks are considered (the rest count as dropped);
 * - a `due_date` that is not a real `YYYY-MM-DD` date becomes `null`;
 * - a task that still fails `AiTaskSchema` (empty/over-long title or quote, over-long section or
 *   location, confidence outside 0..1) is dropped and counted.
 */
export function toStrictAnalysis(wire: DocumentAnalysisWire): StrictAnalysis {
  let summary = wire.summary.trim();
  if (summary.length > MAX_AI_SUMMARY_CHARS) {
    let cut = MAX_AI_SUMMARY_CHARS;
    const code = summary.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
    summary = summary.slice(0, cut).trim();
  }

  const tasks: AiTask[] = [];
  let droppedInvalid = Math.max(0, wire.tasks.length - MAX_AI_TASKS);
  for (const raw of wire.tasks.slice(0, MAX_AI_TASKS)) {
    const dueDate = raw.due_date !== null && z.iso.date().safeParse(raw.due_date.trim()).success ? raw.due_date.trim() : null;
    const parsed = AiTaskSchema.safeParse({ ...raw, due_date: dueDate });
    if (parsed.success) tasks.push(parsed.data);
    else droppedInvalid += 1;
  }
  return { summary, tasks, droppedInvalid };
}
