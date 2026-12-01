import { z } from "zod";

import { isLocalDate } from "@/lib/domain/dates";
import type { ProjectStatus } from "@/lib/domain/goal-progress";
import {
  isLikelyNetworkFailure,
  type MappedCrudError,
} from "@/lib/validation/life-areas";

export const PROJECT_TITLE_MAX = 200;

/**
 * Matches public.projects.status CHECK constraint in 20261129205651_initial_schema.sql.
 */
export const PROJECT_STATUSES = ["active", "completed", "archived"] as const;
export type ProjectStatusValue = ProjectStatus;

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns true if `value` is a syntactically valid UUID string. */
export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

export const optionalUuidSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (value) => value === null || UUID_PATTERN.test(value),
    "Choose a valid item or leave this unlinked.",
  );

export const projectTargetDateSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (value) => value === null || isLocalDate(value),
    "Enter a valid calendar date (YYYY-MM-DD).",
  );

export const projectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a title for this project.")
    .max(
      PROJECT_TITLE_MAX,
      `Project title must be ${PROJECT_TITLE_MAX} characters or fewer.`,
    ),
  status: z.enum(PROJECT_STATUSES, {
    error: "Choose a valid project status.",
  }),
  target_date: projectTargetDateSchema,
  goal_id: optionalUuidSchema,
  life_area_id: optionalUuidSchema,
});

export type ProjectInput = z.infer<typeof projectSchema>;

export const projectGoalLinkSchema = z.object({
  project_id: z
    .string()
    .trim()
    .regex(UUID_PATTERN, "Select a valid project."),
  goal_id: optionalUuidSchema,
});

export type ProjectGoalLinkInput = z.infer<typeof projectGoalLinkSchema>;

export function normalizeProjectStatus(
  value: string | null | undefined,
): ProjectStatus {
  if (value === "completed" || value === "archived") return value;
  return "active";
}

type ErrorLike = {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
};

/**
 * Maps Supabase/Postgres errors from projects mutations into safe, plain-English
 * messages without leaking raw database errors.
 */
export function mapProjectError(
  error: unknown,
  action: "create" | "update" | "delete",
  isOnline = true,
): MappedCrudError {
  if (isLikelyNetworkFailure(error, isOnline)) {
    return {
      kind: "offline",
      message:
        "You appear to be offline or the connection was interrupted. Check your internet connection and try again.",
    };
  }

  const err =
    typeof error === "object" && error !== null ? (error as ErrorLike) : null;
  const code = String(err?.code ?? "");

  if (code === "23503") {
    return {
      kind: "error",
      message:
        "The selected goal or life area is no longer available. Reload and choose an existing link.",
    };
  }

  if (code === "23505") {
    return {
      kind: "error",
      message: "A conflicting project already exists. Reload and try again.",
    };
  }

  if (code === "23514" || code === "22007" || code === "22P02") {
    return {
      kind: "error",
      message: "Check the project details and target date, then try again.",
    };
  }

  if (code === "42501" || err?.status === 401 || err?.status === 403) {
    return {
      kind: "error",
      message:
        "Your session may have expired. Sign in again to save changes to your projects.",
    };
  }

  switch (action) {
    case "create":
      return {
        kind: "error",
        message: "Unable to create the project right now. Please try again.",
      };
    case "update":
      return {
        kind: "error",
        message: "Unable to update the project right now. Please try again.",
      };
    case "delete":
      return {
        kind: "error",
        message: "Unable to delete the project right now. Please try again.",
      };
  }
}
