import { z } from "zod";

import { isLocalDate } from "@/lib/domain/dates";
import type { TaskStatus } from "@/lib/domain/goal-progress";
import {
  isLikelyNetworkFailure,
  type MappedCrudError,
} from "@/lib/validation/life-areas";
import { optionalUuidSchema, UUID_PATTERN } from "@/lib/validation/projects";

export const TASK_TITLE_MAX = 300;
export const TASK_MILESTONE_LABEL_MAX = 120;

/**
 * Matches public.tasks.status CHECK constraint in 20261129205651_initial_schema.sql.
 */
export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "done",
  "archived",
] as const;
export type TaskStatusValue = TaskStatus;

/**
 * Matches public.tasks.priority CHECK constraint in 20261129205651_initial_schema.sql.
 */
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const taskDueDateSchema = z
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

export const taskMilestoneLabelSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (value) => value === null || value.length <= TASK_MILESTONE_LABEL_MAX,
    `Milestone label must be ${TASK_MILESTONE_LABEL_MAX} characters or fewer.`,
  );

export const taskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a title for this task.")
    .max(
      TASK_TITLE_MAX,
      `Task title must be ${TASK_TITLE_MAX} characters or fewer.`,
    ),
  status: z.enum(TASK_STATUSES, {
    error: "Choose a valid task status.",
  }),
  priority: z.enum(TASK_PRIORITIES, {
    error: "Choose a valid task priority.",
  }),
  due_date: taskDueDateSchema,
  goal_id: optionalUuidSchema,
  project_id: optionalUuidSchema,
  milestone_label: taskMilestoneLabelSchema,
});

export type TaskInput = z.infer<typeof taskSchema>;

export const quickProjectTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a task title.")
    .max(
      TASK_TITLE_MAX,
      `Task title must be ${TASK_TITLE_MAX} characters or fewer.`,
    ),
  priority: z.enum(TASK_PRIORITIES, {
    error: "Choose a valid task priority.",
  }),
  due_date: taskDueDateSchema,
  project_id: z
    .string()
    .trim()
    .regex(UUID_PATTERN, "Select a valid project for this task."),
  milestone_label: taskMilestoneLabelSchema,
});

export type QuickProjectTaskInput = z.infer<typeof quickProjectTaskSchema>;

export const taskGoalLinkSchema = z.object({
  task_id: z.string().trim().regex(UUID_PATTERN, "Select a valid task."),
  goal_id: optionalUuidSchema,
});

export type TaskGoalLinkInput = z.infer<typeof taskGoalLinkSchema>;

export const quickGoalTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a task title.")
    .max(
      TASK_TITLE_MAX,
      `Task title must be ${TASK_TITLE_MAX} characters or fewer.`,
    ),
  priority: z.enum(TASK_PRIORITIES, {
    error: "Choose a valid task priority.",
  }),
  due_date: taskDueDateSchema,
  goal_id: z
    .string()
    .trim()
    .regex(UUID_PATTERN, "Select a valid goal for this task."),
});

export type QuickGoalTaskInput = z.infer<typeof quickGoalTaskSchema>;

export function normalizeTaskStatus(
  value: string | null | undefined,
): TaskStatus {
  if (value === "in_progress" || value === "done" || value === "archived") {
    return value;
  }
  return "todo";
}

export function normalizeTaskPriority(
  value: string | null | undefined,
): TaskPriority {
  if (value === "low" || value === "high") return value;
  return "medium";
}

/**
 * Resolves `tasks.completed_at` (PostgreSQL `timestamptz`) whenever a task's
 * status changes:
 * - Transitioning to `"done"` preserves an existing timestamp or sets `nowIso`.
 * - Any status other than `"done"` clears `completed_at` to `null`.
 */
export function resolveTaskCompletedAt(
  nextStatus: TaskStatus,
  currentCompletedAt: string | null | undefined,
  nowIso?: string,
): string | null {
  if (nextStatus === "done") {
    if (currentCompletedAt && currentCompletedAt.trim() !== "") {
      return currentCompletedAt;
    }
    return nowIso ?? new Date().toISOString();
  }
  return null;
}

/**
 * Single-click status toggle between `done` and `todo`.
 * Any non-done status (`todo`, `in_progress`, `archived`) toggles to `done`.
 */
export function getQuickToggleNextStatus(
  currentStatus: TaskStatus,
): "todo" | "done" {
  return currentStatus === "done" ? "todo" : "done";
}

/**
 * Builds the exact `{ status, completed_at }` payload for a single-click
 * completion toggle.
 */
export function buildQuickToggleUpdate(
  currentStatus: TaskStatus,
  currentCompletedAt: string | null | undefined,
  nowIso?: string,
): { readonly status: "todo" | "done"; readonly completed_at: string | null } {
  const nextStatus = getQuickToggleNextStatus(currentStatus);
  return {
    status: nextStatus,
    completed_at: resolveTaskCompletedAt(
      nextStatus,
      currentCompletedAt,
      nowIso,
    ),
  };
}

type ErrorLike = {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
};

/**
 * Maps Supabase/Postgres errors from tasks mutations into safe, plain-English
 * messages without leaking raw database errors.
 */
export function mapTaskError(
  error: unknown,
  action: "create" | "update" | "delete" | "toggle",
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
        "The selected goal or project is no longer available. Reload and choose an existing link.",
    };
  }

  if (code === "23505") {
    return {
      kind: "error",
      message: "A conflicting task already exists. Reload and try again.",
    };
  }

  if (code === "23514" || code === "22007" || code === "22P02") {
    return {
      kind: "error",
      message: "Check the task details and due date, then try again.",
    };
  }

  if (code === "42501" || err?.status === 401 || err?.status === 403) {
    return {
      kind: "error",
      message:
        "Your session may have expired. Sign in again to save changes to your tasks.",
    };
  }

  switch (action) {
    case "create":
      return {
        kind: "error",
        message: "Unable to create the task right now. Please try again.",
      };
    case "update":
      return {
        kind: "error",
        message: "Unable to update the task right now. Please try again.",
      };
    case "delete":
      return {
        kind: "error",
        message: "Unable to delete the task right now. Please try again.",
      };
    case "toggle":
      return {
        kind: "error",
        message: "Unable to update the task status right now. Please try again.",
      };
  }
}
