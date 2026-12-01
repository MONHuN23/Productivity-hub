import {
  addDays,
  compareDates,
  eachDayOfRange,
  getTodayLocal,
  getWeekday,
  getWeekRange,
  getWeekStart,
  isLocalDate,
  isValidTimeZone,
  type DateRange,
  type LocalDate,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import type {
  HabitLogRecord,
  HabitRecord,
} from "@/lib/habits/habit-metrics";
import type { TaskRecord } from "@/lib/projects/project-helpers";

/**
 * Pure helpers for the `/calendar` month grid and selected-day panel.
 * Every calendar date is a `YYYY-MM-DD` string handled by `src/lib/domain/dates.ts`;
 * nothing here uses host-zone `Date` math for calendar days.
 */

/** A `YYYY-MM` month identifier. */
export type MonthKey = string;

const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/;
const EARLIEST_START_DATE: LocalDate = "0001-01-01";

export interface MonthCell {
  readonly date: LocalDate;
  /** False for leading/trailing days that belong to the previous/next month. */
  readonly inMonth: boolean;
}

export interface DaySummary {
  readonly date: LocalDate;
  /** Non-archived tasks due on this date. */
  readonly tasksDue: number;
  /** Due tasks that are not `done`. */
  readonly tasksOpen: number;
  /** `fixed_days` habits scheduled on this date (or logged on it). */
  readonly habitsScheduled: number;
  /** Of those, how many have a check-in on this date. */
  readonly habitsDone: number;
}

export interface DayHabit {
  readonly habit: HabitRecord;
  readonly scheduled: boolean;
  readonly done: boolean;
}

export interface WeeklyHabitProgress {
  readonly habit: HabitRecord;
  readonly completed: number;
  readonly target: number;
  /** 0–100, capped. */
  readonly percent: number;
  readonly met: boolean;
  readonly range: DateRange;
}

export function isMonthKey(value: string): boolean {
  const match = MONTH_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year >= 1 && year <= 9999 && month >= 1 && month <= 12;
}

/** `2026-12-01` → `2026-12`. */
export function toMonthKey(date: LocalDate): MonthKey {
  if (!isLocalDate(date)) {
    throw new RangeError(`Invalid calendar date "${date}" (expected YYYY-MM-DD)`);
  }
  return date.slice(0, 7);
}

function parseMonthKey(key: MonthKey): { year: number; month: number } {
  if (!isMonthKey(key)) {
    throw new RangeError(`Invalid month "${key}" (expected YYYY-MM)`);
  }
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

/** Month `delta` months after (or before, if negative) `key`. */
export function shiftMonth(key: MonthKey, delta: number): MonthKey {
  if (!Number.isInteger(delta)) {
    throw new RangeError(`shiftMonth expects an integer, got ${delta}`);
  }
  const { year, month } = parseMonthKey(key);
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  if (nextYear < 1 || nextYear > 9999) {
    throw new RangeError(`Month out of range (year ${nextYear})`);
  }
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

/** First and last calendar day of a month, inclusive. */
export function getMonthRange(key: MonthKey): DateRange {
  parseMonthKey(key);
  const start = `${key}-01`;
  return { start, end: addDays(`${shiftMonth(key, 1)}-01`, -1) };
}

/**
 * Weeks (rows of 7 consecutive dates) covering the whole month, padded with
 * days from the neighbouring months so every row starts on `weekStartsOn`.
 */
export function buildMonthMatrix(
  key: MonthKey,
  weekStartsOn: WeekStartsOn,
): MonthCell[][] {
  const range = getMonthRange(key);
  const gridStart = getWeekStart(range.start, weekStartsOn);
  const gridEnd = getWeekRange(range.end, weekStartsOn).end;
  const days = eachDayOfRange(gridStart, gridEnd);

  const weeks: MonthCell[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(
      days.slice(index, index + 7).map((date) => ({
        date,
        inMonth: date.startsWith(`${key}-`),
      })),
    );
  }
  return weeks;
}

/** Groups non-archived tasks that have a valid `due_date` by that date. */
export function groupTasksByDueDate<
  T extends Pick<TaskRecord, "due_date" | "status">,
>(tasks: readonly T[]): Map<LocalDate, T[]> {
  const map = new Map<LocalDate, T[]>();
  for (const task of tasks) {
    if (task.status === "archived") continue;
    if (task.due_date === null || !isLocalDate(task.due_date)) continue;
    const list = map.get(task.due_date) ?? [];
    list.push(task);
    map.set(task.due_date, list);
  }
  return map;
}

/** Set of `"<habit_id>|<YYYY-MM-DD>"` keys for O(1) check-in lookups. */
export function buildLogKeySet(
  logs: readonly Pick<HabitLogRecord, "habit_id" | "completed_date">[],
): Set<string> {
  const keys = new Set<string>();
  for (const log of logs) {
    keys.add(logKey(log.habit_id, log.completed_date));
  }
  return keys;
}

export function logKey(habitId: string, date: LocalDate): string {
  return `${habitId}|${date}`;
}

/**
 * The local calendar date on which a habit was created, in the user's zone.
 * Falls back to `UTC` for an unknown zone and to the earliest date when
 * `createdAt` is not a parseable instant (so nothing is hidden by mistake).
 */
export function getHabitStartDate(
  createdAt: string,
  timeZone: string,
): LocalDate {
  const zone = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const instant = new Date(createdAt);
  if (Number.isNaN(instant.getTime())) return EARLIEST_START_DATE;
  return getTodayLocal(zone, instant);
}

/**
 * Active `fixed_days` habits relevant to `date`: scheduled that weekday (and
 * not before the habit existed) or already checked in on that date, so a
 * stray check-in can still be undone.
 */
export function getFixedDayHabitsForDate(params: {
  readonly habits: readonly HabitRecord[];
  readonly logKeys: ReadonlySet<string>;
  readonly date: LocalDate;
  readonly timeZone: string;
}): DayHabit[] {
  const { habits, logKeys, date, timeZone } = params;
  const weekday = getWeekday(date);
  const result: DayHabit[] = [];

  for (const habit of habits) {
    if (habit.archived_at !== null || habit.schedule_type !== "fixed_days") {
      continue;
    }
    const days = habit.days_of_week ?? [];
    const startsOnOrBefore =
      compareDates(getHabitStartDate(habit.created_at, timeZone), date) <= 0;
    const scheduled = days.includes(weekday) && startsOnOrBefore;
    const done = logKeys.has(logKey(habit.id, date));
    if (scheduled || done) {
      result.push({ habit, scheduled, done });
    }
  }
  return result;
}

/**
 * Check-in progress of every active `weekly_target` habit for the week that
 * contains `date`. Counts distinct logged days in that week, capped at 100 %.
 */
export function getWeeklyTargetProgress(params: {
  readonly habits: readonly HabitRecord[];
  readonly logs: readonly Pick<HabitLogRecord, "habit_id" | "completed_date">[];
  readonly date: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
}): WeeklyHabitProgress[] {
  const { habits, logs, date, weekStartsOn } = params;
  const range = getWeekRange(date, weekStartsOn);
  const result: WeeklyHabitProgress[] = [];

  for (const habit of habits) {
    if (habit.archived_at !== null || habit.schedule_type !== "weekly_target") {
      continue;
    }
    const target = habit.target_per_week;
    if (target === null || !Number.isInteger(target) || target < 1 || target > 7) {
      continue;
    }
    const days = new Set<LocalDate>();
    for (const log of logs) {
      if (
        log.habit_id === habit.id &&
        isLocalDate(log.completed_date) &&
        compareDates(log.completed_date, range.start) >= 0 &&
        compareDates(log.completed_date, range.end) <= 0
      ) {
        days.add(log.completed_date);
      }
    }
    const completed = days.size;
    result.push({
      habit,
      completed,
      target,
      percent: Math.min(100, Math.round((completed / target) * 100)),
      met: completed >= target,
      range,
    });
  }
  return result;
}

/** Per-day badge counts for the given grid dates. */
export function buildDaySummaries(params: {
  readonly dates: readonly LocalDate[];
  readonly tasks: readonly Pick<TaskRecord, "due_date" | "status">[];
  readonly habits: readonly HabitRecord[];
  readonly logKeys: ReadonlySet<string>;
  readonly timeZone: string;
}): Map<LocalDate, DaySummary> {
  const { dates, tasks, habits, logKeys, timeZone } = params;
  const tasksByDate = groupTasksByDueDate(tasks);
  const summaries = new Map<LocalDate, DaySummary>();

  for (const date of dates) {
    const dueTasks = tasksByDate.get(date) ?? [];
    const dayHabits = getFixedDayHabitsForDate({
      habits,
      logKeys,
      date,
      timeZone,
    });
    summaries.set(date, {
      date,
      tasksDue: dueTasks.length,
      tasksOpen: dueTasks.filter((task) => task.status !== "done").length,
      habitsScheduled: dayHabits.length,
      habitsDone: dayHabits.filter((entry) => entry.done).length,
    });
  }
  return summaries;
}

/** `2026-12` → `December 2026` (UTC components, so the browser zone never shifts it). */
export function formatMonthLabel(key: MonthKey): string {
  const { year, month } = parseMonthKey(key);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, 1);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** `2026-12-01` → `Dec 1` for compact labels. */
export function formatShortLocalDate(value: LocalDate): string {
  if (!isLocalDate(value)) return value;
  const date = new Date(0);
  date.setUTCFullYear(
    Number(value.slice(0, 4)),
    Number(value.slice(5, 7)) - 1,
    Number(value.slice(8, 10)),
  );
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}
