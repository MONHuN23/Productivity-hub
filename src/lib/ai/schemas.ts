import { z } from "zod";

/**
 * Stage 2 AI output contract (design doc `docs/design/document-sync-design.md` §7.2).
 *
 * The same strict schema is sent to the model (`Output.object({ schema })`) and used
 * again to re-validate `result.output`. The model never sees a relaxed copy: Gemini
 * receives it as `responseJsonSchema` (full JSON Schema), and OpenAI receives it with
 * `strictJsonSchema: false` (see `provider.ts`), so neither provider rejects a keyword.
 */

/** §1 `MAX_AI_TASKS`. */
export const MAX_AI_TASKS = 100;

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
  summary: z.string().trim().max(500),
  tasks: z.array(AiTaskSchema).max(MAX_AI_TASKS),
});

export type AiTask = z.infer<typeof AiTaskSchema>;
export type DocumentAnalysis = z.infer<typeof DocumentAnalysisSchema>;
