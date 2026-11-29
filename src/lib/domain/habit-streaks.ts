import {
  addDays,
  compareDates,
  getWeekday,
  getWeekRange,
  type DateRange,
  type LocalDate,
  type Weekday,
  type WeekStartsOn,
} from "./dates";

/**
 * Habit streaks and 7-day consistency (pure; dates are `YYYY-MM-DD` strings).
 *
 * Shared rules (confirmed with the user in M1.1):
 * - `logs` are `habit_logs.completed_date` values. Duplicates are ignored, and logs after `today` are ignored.
 * - fixed_days: only scheduled days count. A log on an unscheduled day neither adds to nor breaks a streak.
 * - weekly_target: a log on any day counts toward its week.
 * - Mid-day grace: a scheduled `today` without a log yet never breaks a streak or lowers consistency.
 */

export type HabitSchedule =
  | { scheduleType: "fixed_days"; daysOfWeek: readonly Weekday[] }
  | { scheduleType: "weekly_target"; targetPerWeek: number };

export interface FixedDaysStreakInput {
  daysOfWeek: readonly Weekday[];
  logs: readonly LocalDate[];
  today: LocalDate;
}

export interface FixedDaysStreak {
  scheduleType: "fixed_days";
  /** Consecutive scheduled days logged, ending today (if logged) or the last scheduled day before today. */
  streak: number;
  todayScheduled: boolean;
  todayLogged: boolean;
}

export interface WeeklyTargetStreakInput {
  targetPerWeek: number;
  logs: readonly LocalDate[];
  today: LocalDate;
  weekStartsOn: WeekStartsOn;
}

export interface WeeklyTargetStreak {
  scheduleType: "weekly_target";
  currentWeek: DateRange;
  /** Distinct days logged so far this week (the `x` in `x/N`; may exceed the target). */
  currentWeekCount: number;
  /** `targetPerWeek` (the `N` in `x/N`). */
  target: number;
  currentWeekMet: boolean;
  /** Consecutive past weeks that met the target, ending last week. */
  completedPastWeeks: number;
  /** `completedPastWeeks`, plus 1 when the current week already met the target. An unfinished week never breaks it. */
  streak: number;
}

export type HabitStreak = FixedDaysStreak | WeeklyTargetStreak;

export interface SevenDayConsistency {
  /** 0–100 integer, or null when there is nothing to measure yet (e.g. the only scheduled day is today, still pending). */
  percent: number | null;
  completed: number;
  possible: number;
}

/** Distinct, validated logs on or before `today`, sorted ascending. Throws on a malformed date. */
function normalizeLogs(logs: readonly LocalDate[], today: LocalDate): LocalDate[] {
  const kept = new Set<LocalDate>();
  for (const log of logs) {
    if (compareDates(log, today) <= 0) kept.add(log);
  }
  return [...kept].sort(compareDates);
}

function assertTarget(targetPerWeek: number): void {
  if (!Number.isInteger(targetPerWeek) || targetPerWeek < 1 || targetPerWeek > 7) {
    throw new RangeError(`targetPerWeek must be an integer 1–7, got ${targetPerWeek}`);
  }
}

export function getFixedDaysStreak({ daysOfWeek, logs, today }: FixedDaysStreakInput): FixedDaysStreak {
  const scheduled = new Set<Weekday>(daysOfWeek);
  const logged = new Set(normalizeLogs(logs, today));
  const earliest = [...logged][0];

  const todayScheduled = scheduled.has(getWeekday(today));
  const todayLogged = logged.has(today);

  let streak = 0;
  if (earliest !== undefined && scheduled.size > 0) {
    // Grace: an unlogged today is skipped rather than treated as a miss.
    let cursor = todayScheduled && !todayLogged ? addDays(today, -1) : today;
    while (compareDates(cursor, earliest) >= 0) {
      if (scheduled.has(getWeekday(cursor))) {
        if (!logged.has(cursor)) break;
        streak += 1;
      }
      cursor = addDays(cursor, -1);
    }
  }

  return { scheduleType: "fixed_days", streak, todayScheduled, todayLogged };
}

export function getWeeklyTargetStreak({
  targetPerWeek,
  logs,
  today,
  weekStartsOn,
}: WeeklyTargetStreakInput): WeeklyTargetStreak {
  assertTarget(targetPerWeek);
  const normalized = normalizeLogs(logs, today);

  const countsByWeekStart = new Map<LocalDate, number>();
  for (const log of normalized) {
    const { start } = getWeekRange(log, weekStartsOn);
    countsByWeekStart.set(start, (countsByWeekStart.get(start) ?? 0) + 1);
  }

  const currentWeek = getWeekRange(today, weekStartsOn);
  const currentWeekCount = countsByWeekStart.get(currentWeek.start) ?? 0;
  const currentWeekMet = currentWeekCount >= targetPerWeek;

  let completedPastWeeks = 0;
  const earliest = normalized[0];
  if (earliest !== undefined) {
    const earliestWeekStart = getWeekRange(earliest, weekStartsOn).start;
    let weekStart = addDays(currentWeek.start, -7);
    while (compareDates(weekStart, earliestWeekStart) >= 0) {
      if ((countsByWeekStart.get(weekStart) ?? 0) < targetPerWeek) break;
      completedPastWeeks += 1;
      weekStart = addDays(weekStart, -7);
    }
  }

  return {
    scheduleType: "weekly_target",
    currentWeek,
    currentWeekCount,
    target: targetPerWeek,
    currentWeekMet,
    completedPastWeeks,
    streak: completedPastWeeks + (currentWeekMet ? 1 : 0),
  };
}

/** Streak for either schedule type. `weekStartsOn` only matters for weekly_target habits. */
export function getHabitStreak(
  schedule: HabitSchedule,
  logs: readonly LocalDate[],
  today: LocalDate,
  weekStartsOn: WeekStartsOn,
): HabitStreak {
  return schedule.scheduleType === "fixed_days"
    ? getFixedDaysStreak({ daysOfWeek: schedule.daysOfWeek, logs, today })
    : getWeeklyTargetStreak({ targetPerWeek: schedule.targetPerWeek, logs, today, weekStartsOn });
}

/**
 * Consistency over the 7-day window `today - 6 … today`.
 * - fixed_days: logged scheduled days / scheduled days in the window; a pending (unlogged) today is left out.
 * - weekly_target: distinct logged days in the window / `targetPerWeek`, capped at 100%.
 */
export function getSevenDayConsistency(
  schedule: HabitSchedule,
  logs: readonly LocalDate[],
  today: LocalDate,
): SevenDayConsistency {
  const windowStart = addDays(today, -6);
  const inWindow = normalizeLogs(logs, today).filter((log) => compareDates(log, windowStart) >= 0);

  if (schedule.scheduleType === "weekly_target") {
    assertTarget(schedule.targetPerWeek);
    const completed = inWindow.length;
    const possible = schedule.targetPerWeek;
    return { percent: Math.min(100, Math.round((completed / possible) * 100)), completed, possible };
  }

  const scheduled = new Set<Weekday>(schedule.daysOfWeek);
  const logged = new Set(inWindow);
  let completed = 0;
  let possible = 0;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = addDays(today, -offset);
    if (!scheduled.has(getWeekday(day))) continue;
    if (logged.has(day)) {
      completed += 1;
      possible += 1;
    } else if (day !== today) {
      possible += 1;
    }
  }
  return { percent: possible === 0 ? null : Math.round((completed / possible) * 100), completed, possible };
}
