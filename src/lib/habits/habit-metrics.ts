import {
  compareDates,
  getOrderedWeekdays,
  getWeekday,
  getWeekRange,
  isLocalDate,
  type DateRange,
  type LocalDate,
  type Weekday,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import {
  getHabitStreak,
  getSevenDayConsistency,
  type HabitSchedule,
  type SevenDayConsistency,
} from "@/lib/domain/habit-streaks";
import type { GoalStatus } from "@/lib/validation/goals";
import {
  normalizeHabitScheduleType,
  WEEKDAY_LABELS,
  type HabitScheduleType,
} from "@/lib/validation/habits";

export interface HabitRecord {
  readonly id: string;
  readonly title: string;
  readonly schedule_type: HabitScheduleType;
  readonly days_of_week: readonly Weekday[] | null;
  readonly target_per_week: number | null;
  readonly archived_at: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface HabitGoalRecord {
  readonly habit_id: string;
  readonly goal_id: string;
}

export interface HabitLogRecord {
  readonly id: string;
  readonly habit_id: string;
  readonly completed_date: LocalDate;
}

export interface GoalOption {
  readonly id: string;
  readonly life_area_id: string;
  readonly title: string;
  readonly status: GoalStatus;
  readonly life_area_name: string;
  readonly life_area_color: string | null;
  readonly life_area_sort_order: number;
}

export interface HabitMetrics {
  readonly isCompletedToday: boolean;
  readonly isScheduledToday: boolean;
  readonly currentStreak: number;
  readonly streakUnit: "day" | "week";
  readonly streakLabel: string;
  readonly weekRange: DateRange;
  readonly weeklyCompleted: number;
  readonly weeklyTarget: number;
  readonly weeklyPercent: number;
  readonly weeklyMet: boolean;
  readonly consistency7d: SevenDayConsistency;
  readonly scheduleSummary: string;
}

export function normalizeDaysOfWeek(
  days: readonly number[] | null | undefined,
): Weekday[] | null {
  if (!days) return null;
  const valid = days.filter(
    (day): day is Weekday => Number.isInteger(day) && day >= 0 && day <= 6,
  );
  if (valid.length === 0) return null;
  return Array.from(new Set(valid)).sort((a, b) => a - b);
}

export function normalizeHabitRecord(row: {
  readonly id: string;
  readonly title: string;
  readonly schedule_type: string;
  readonly days_of_week: readonly number[] | null;
  readonly target_per_week: number | null;
  readonly archived_at: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}): HabitRecord {
  const scheduleType = normalizeHabitScheduleType(row.schedule_type);
  if (scheduleType === "weekly_target") {
    return {
      id: row.id,
      title: row.title,
      schedule_type: "weekly_target",
      days_of_week: null,
      target_per_week: row.target_per_week,
      archived_at: row.archived_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
  return {
    id: row.id,
    title: row.title,
    schedule_type: "fixed_days",
    days_of_week: normalizeDaysOfWeek(row.days_of_week),
    target_per_week: null,
    archived_at: row.archived_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function toHabitSchedule(
  habit: Pick<HabitRecord, "schedule_type" | "days_of_week" | "target_per_week">,
): HabitSchedule | null {
  if (habit.schedule_type === "fixed_days") {
    const days = normalizeDaysOfWeek(habit.days_of_week);
    if (!days || days.length === 0) return null;
    return { scheduleType: "fixed_days", daysOfWeek: days };
  }
  if (
    habit.schedule_type === "weekly_target" &&
    habit.target_per_week !== null &&
    Number.isInteger(habit.target_per_week) &&
    habit.target_per_week >= 1 &&
    habit.target_per_week <= 7
  ) {
    return {
      scheduleType: "weekly_target",
      targetPerWeek: habit.target_per_week,
    };
  }
  return null;
}

export function formatHabitSchedule(
  habit: Pick<HabitRecord, "schedule_type" | "days_of_week" | "target_per_week">,
  weekStartsOn: WeekStartsOn,
): string {
  if (habit.schedule_type === "weekly_target") {
    const target = habit.target_per_week ?? 1;
    return `${target}x / week`;
  }

  const days = normalizeDaysOfWeek(habit.days_of_week);
  if (!days || days.length === 0) return "No days set";
  if (days.length === 7) return "Every day";
  if (
    days.length === 5 &&
    days[0] === 1 &&
    days[1] === 2 &&
    days[2] === 3 &&
    days[3] === 4 &&
    days[4] === 5
  ) {
    return "Weekdays";
  }
  if (days.length === 2 && days[0] === 0 && days[1] === 6) {
    return "Weekends";
  }

  const daySet = new Set<Weekday>(days);
  const ordered = getOrderedWeekdays(weekStartsOn).filter((d) => daySet.has(d));
  return ordered.map((day) => WEEKDAY_LABELS[day].short).join(", ");
}

/**
 * Computes live streak, weekly counter, today status, and 7-day consistency
 * for a single habit using the pure domain modules (`dates.ts`, `habit-streaks.ts`).
 */
export function computeHabitMetrics(params: {
  readonly habit: Pick<
    HabitRecord,
    "schedule_type" | "days_of_week" | "target_per_week"
  >;
  readonly logDates: readonly LocalDate[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
}): HabitMetrics {
  const { habit, logDates, today, weekStartsOn } = params;
  const weekRange = getWeekRange(today, weekStartsOn);
  const validLogs = Array.from(
    new Set(logDates.filter((date) => isLocalDate(date))),
  );
  const isCompletedToday = validLogs.includes(today);
  const scheduleSummary = formatHabitSchedule(habit, weekStartsOn);
  const schedule = toHabitSchedule(habit);

  if (!schedule) {
    return {
      isCompletedToday,
      isScheduledToday: false,
      currentStreak: 0,
      streakUnit: habit.schedule_type === "weekly_target" ? "week" : "day",
      streakLabel:
        habit.schedule_type === "weekly_target"
          ? "0 week streak"
          : "0 day streak",
      weekRange,
      weeklyCompleted: 0,
      weeklyTarget: 0,
      weeklyPercent: 0,
      weeklyMet: false,
      consistency7d: { percent: null, completed: 0, possible: 0 },
      scheduleSummary,
    };
  }

  const streakResult = getHabitStreak(schedule, validLogs, today, weekStartsOn);
  const consistency7d = getSevenDayConsistency(schedule, validLogs, today);

  if (streakResult.scheduleType === "weekly_target") {
    const weeklyCompleted = streakResult.currentWeekCount;
    const weeklyTarget = streakResult.target;
    const weeklyPercent =
      weeklyTarget > 0
        ? Math.min(100, Math.round((weeklyCompleted / weeklyTarget) * 100))
        : 0;
    return {
      isCompletedToday,
      isScheduledToday: true,
      currentStreak: streakResult.streak,
      streakUnit: "week",
      streakLabel: `${streakResult.streak} week streak`,
      weekRange: streakResult.currentWeek,
      weeklyCompleted,
      weeklyTarget,
      weeklyPercent,
      weeklyMet: streakResult.currentWeekMet,
      consistency7d,
      scheduleSummary,
    };
  }

  // fixed_days: weekly counter counts distinct logged scheduled days in the current week (up to today).
  const scheduledSet = new Set<Weekday>(
    schedule.scheduleType === "fixed_days" ? schedule.daysOfWeek : [],
  );
  const weeklyTarget = scheduledSet.size;
  const weeklyCompleted = validLogs.filter(
    (date) =>
      compareDates(date, weekRange.start) >= 0 &&
      compareDates(date, today) <= 0 &&
      scheduledSet.has(getWeekday(date)),
  ).length;
  const weeklyPercent =
    weeklyTarget > 0
      ? Math.min(100, Math.round((weeklyCompleted / weeklyTarget) * 100))
      : 0;

  return {
    isCompletedToday,
    isScheduledToday: streakResult.todayScheduled,
    currentStreak: streakResult.streak,
    streakUnit: "day",
    streakLabel: `${streakResult.streak} day streak`,
    weekRange,
    weeklyCompleted,
    weeklyTarget,
    weeklyPercent,
    weeklyMet: weeklyTarget > 0 && weeklyCompleted >= weeklyTarget,
    consistency7d,
    scheduleSummary,
  };
}

/**
 * Formats a `YYYY-MM-DD` local date for the `/habits` header (e.g.
 * "Sunday, November 29, 2026") using UTC components so browser timezone never
 * shifts the calendar day.
 */
export function formatLongLocalDate(value: LocalDate): string {
  if (!isLocalDate(value)) return value;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const date = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr)),
  );
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
