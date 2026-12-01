import { z } from "zod";

import { isLocalDate, type Weekday } from "@/lib/domain/dates";
import {
  isLikelyNetworkFailure,
  type MappedCrudError,
} from "@/lib/validation/life-areas";

export const HABIT_TITLE_MAX = 200;

/**
 * Matches public.habits.schedule_type CHECK constraint in
 * supabase/migrations/20261129205651_initial_schema.sql.
 */
export const HABIT_SCHEDULE_TYPES = ["fixed_days", "weekly_target"] as const;
export type HabitScheduleType = (typeof HABIT_SCHEDULE_TYPES)[number];

export const WEEKDAY_LABELS: Readonly<
  Record<Weekday, { readonly short: string; readonly full: string }>
> = {
  0: { short: "Sun", full: "Sunday" },
  1: { short: "Mon", full: "Monday" },
  2: { short: "Tue", full: "Tuesday" },
  3: { short: "Wed", full: "Wednesday" },
  4: { short: "Thu", full: "Thursday" },
  5: { short: "Fri", full: "Friday" },
  6: { short: "Sat", full: "Saturday" },
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const habitTitleSchema = z
  .string()
  .trim()
  .min(1, "Enter a title for this habit.")
  .max(
    HABIT_TITLE_MAX,
    `Habit title must be ${HABIT_TITLE_MAX} characters or fewer.`,
  );

export const weekdaySchema = z
  .number({ error: "Select valid days of the week." })
  .int("Days of the week must be whole numbers from 0 to 6.")
  .min(0, "Days of the week must be between Sunday (0) and Saturday (6).")
  .max(6, "Days of the week must be between Sunday (0) and Saturday (6).")
  .transform((value) => value as Weekday);

export const fixedDaysArraySchema = z
  .array(weekdaySchema, {
    error: "Select at least one day of the week.",
  })
  .min(1, "Select at least one day of the week.")
  .transform((days): Weekday[] =>
    Array.from(new Set(days)).sort((a, b) => a - b),
  );

export const targetPerWeekSchema = z
  .number({ error: "Choose a weekly target from 1 to 7 days." })
  .int("Weekly target must be a whole number from 1 to 7.")
  .min(1, "Weekly target must be between 1 and 7.")
  .max(7, "Weekly target must be between 1 and 7.");

export const habitGoalIdsSchema = z
  .array(
    z
      .string()
      .trim()
      .regex(UUID_PATTERN, "One or more selected goals are invalid."),
  )
  .transform((ids): string[] => Array.from(new Set(ids)));

const fixedDaysHabitSchema = z.object({
  title: habitTitleSchema,
  schedule_type: z.literal("fixed_days"),
  days_of_week: fixedDaysArraySchema,
  target_per_week: z.null({
    error: "Fixed-day habits cannot also set a weekly target.",
  }),
  goal_ids: habitGoalIdsSchema,
});

const weeklyTargetHabitSchema = z.object({
  title: habitTitleSchema,
  schedule_type: z.literal("weekly_target"),
  days_of_week: z.null({
    error: "Weekly-target habits cannot also set fixed days.",
  }),
  target_per_week: targetPerWeekSchema,
  goal_ids: habitGoalIdsSchema,
});

export const habitSchema = z.discriminatedUnion("schedule_type", [
  fixedDaysHabitSchema,
  weeklyTargetHabitSchema,
]);

export type HabitInput = z.infer<typeof habitSchema>;

export const habitLogToggleSchema = z.object({
  habit_id: z
    .string()
    .trim()
    .regex(UUID_PATTERN, "Select a valid habit to check in."),
  completed_date: z
    .string()
    .trim()
    .refine(isLocalDate, "Check-in date must be a valid YYYY-MM-DD date."),
});

export type HabitLogToggleInput = z.infer<typeof habitLogToggleSchema>;

export const habitGoalLinkSchema = z.object({
  habit_id: z.string().trim().regex(UUID_PATTERN, "Select a valid habit."),
  goal_id: z.string().trim().regex(UUID_PATTERN, "Select a valid goal."),
});

export type HabitGoalLinkInput = z.infer<typeof habitGoalLinkSchema>;

export function normalizeHabitScheduleType(
  value: string | null | undefined,
): HabitScheduleType {
  return value === "weekly_target" ? "weekly_target" : "fixed_days";
}

type ErrorLike = {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
};

export function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  return String((error as ErrorLike).code ?? "") === "23505";
}

export type HabitErrorAction =
  | "create"
  | "update"
  | "delete"
  | "archive"
  | "restore"
  | "links"
  | "checkin";

/**
 * Maps Supabase/Postgres errors from habits, habit_goals, and habit_logs
 * mutations into safe, plain-English messages without leaking raw DB errors.
 */
export function mapHabitError(
  error: unknown,
  action: HabitErrorAction,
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

  if (code === "23505") {
    if (action === "checkin") {
      return {
        kind: "error",
        message: "Today's check-in is already saved for this habit.",
      };
    }
    if (action === "links") {
      return {
        kind: "error",
        message:
          "Some selected goals are already linked to this habit. Reload to see the latest links.",
      };
    }
    return {
      kind: "error",
      message: "That habit entry already exists. Reload and try again.",
    };
  }

  if (code === "23503") {
    if (action === "links") {
      return {
        kind: "error",
        message:
          "One or more selected goals are no longer available. Reload and choose from your current goals.",
      };
    }
    if (action === "checkin") {
      return {
        kind: "error",
        message:
          "This habit is no longer available. Reload to see your current habits.",
      };
    }
    return {
      kind: "error",
      message:
        "A referenced goal or habit is no longer available. Reload and try again.",
    };
  }

  if (code === "23514" || code === "22007" || code === "22P02") {
    return {
      kind: "error",
      message: "Check the habit title and schedule settings, then try again.",
    };
  }

  if (code === "42501" || err?.status === 401 || err?.status === 403) {
    return {
      kind: "error",
      message:
        "Your session may have expired. Sign in again to save changes to your habits.",
    };
  }

  switch (action) {
    case "create":
      return {
        kind: "error",
        message: "Unable to create the habit right now. Please try again.",
      };
    case "update":
      return {
        kind: "error",
        message: "Unable to update the habit right now. Please try again.",
      };
    case "delete":
      return {
        kind: "error",
        message: "Unable to delete the habit right now. Please try again.",
      };
    case "archive":
      return {
        kind: "error",
        message: "Unable to archive the habit right now. Please try again.",
      };
    case "restore":
      return {
        kind: "error",
        message: "Unable to restore the habit right now. Please try again.",
      };
    case "links":
      return {
        kind: "error",
        message:
          "Unable to update linked goals right now. Please try again.",
      };
    case "checkin":
      return {
        kind: "error",
        message: "Unable to update today's check-in right now. Please try again.",
      };
  }
}
