import { z } from "zod";

import { isLocalDate } from "@/lib/domain/dates";
import type { ProgressMode } from "@/lib/domain/goal-progress";
import {
  isLikelyNetworkFailure,
  type MappedCrudError,
} from "@/lib/validation/life-areas";

export const GOAL_TITLE_MAX = 200;

/**
 * Matches public.goals.status CHECK constraint in 20261129205651_initial_schema.sql.
 */
export const GOAL_STATUSES = ["active", "completed", "archived"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/**
 * Matches public.goals.progress_mode CHECK constraint in 20261129205651_initial_schema.sql.
 */
export const GOAL_PROGRESS_MODES = ["auto", "manual"] as const;
export type GoalProgressMode = ProgressMode;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const goalTargetDateSchema = z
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

export const manualProgressSchema = z
  .number({ error: "Manual progress must be a whole number from 0 to 100." })
  .int("Manual progress must be a whole number from 0 to 100.")
  .min(0, "Manual progress must be between 0 and 100.")
  .max(100, "Manual progress must be between 0 and 100.");

export const goalSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter a title for this goal.")
      .max(
        GOAL_TITLE_MAX,
        `Goal title must be ${GOAL_TITLE_MAX} characters or fewer.`,
      ),
    life_area_id: z
      .string()
      .trim()
      .regex(UUID_PATTERN, "Select a life area for this goal."),
    status: z.enum(GOAL_STATUSES, {
      error: "Choose a valid goal status.",
    }),
    target_date: goalTargetDateSchema,
    progress_mode: z.enum(GOAL_PROGRESS_MODES, {
      error: "Choose Auto or Manual progress tracking.",
    }),
    manual_progress: z.union([manualProgressSchema, z.null()]),
  })
  .superRefine((data, ctx) => {
    if (data.progress_mode === "manual" && data.manual_progress === null) {
      ctx.addIssue({
        code: "custom",
        path: ["manual_progress"],
        message: "Set a manual progress percentage from 0 to 100.",
      });
    }
  });

export type GoalInput = z.infer<typeof goalSchema>;

export const goalProgressUpdateSchema = z
  .object({
    progress_mode: z.enum(GOAL_PROGRESS_MODES, {
      error: "Choose Auto or Manual progress tracking.",
    }),
    manual_progress: z.union([manualProgressSchema, z.null()]),
  })
  .superRefine((data, ctx) => {
    if (data.progress_mode === "manual" && data.manual_progress === null) {
      ctx.addIssue({
        code: "custom",
        path: ["manual_progress"],
        message: "Set a manual progress percentage from 0 to 100.",
      });
    }
  });

export type GoalProgressUpdateInput = z.infer<typeof goalProgressUpdateSchema>;

export function normalizeGoalStatus(value: string | null | undefined): GoalStatus {
  if (value === "completed" || value === "archived") return value;
  return "active";
}

export function normalizeProgressMode(
  value: string | null | undefined,
): GoalProgressMode {
  return value === "manual" ? "manual" : "auto";
}

type ErrorLike = {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
};

/**
 * Maps Supabase/Postgres errors from goals mutations into safe, plain-English
 * messages without leaking raw database errors.
 */
export function mapGoalError(
  error: unknown,
  action: "create" | "update" | "delete" | "progress",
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
        "The selected life area is no longer available. Reload and choose an existing life area.",
    };
  }

  if (code === "23514" || code === "22007" || code === "22P02") {
    return {
      kind: "error",
      message: "Check the goal details and target date, then try again.",
    };
  }

  if (code === "42501" || err?.status === 401 || err?.status === 403) {
    return {
      kind: "error",
      message:
        "Your session may have expired. Sign in again to save changes to your goals.",
    };
  }

  switch (action) {
    case "create":
      return {
        kind: "error",
        message: "Unable to create the goal right now. Please try again.",
      };
    case "update":
      return {
        kind: "error",
        message: "Unable to update the goal right now. Please try again.",
      };
    case "delete":
      return {
        kind: "error",
        message: "Unable to delete the goal right now. Please try again.",
      };
    case "progress":
      return {
        kind: "error",
        message: "Unable to update goal progress right now. Please try again.",
      };
  }
}
