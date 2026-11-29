import { TZDate } from "@date-fns/tz";

/**
 * Calendar-date helpers for ProductivityHub (Core Invariant 2: local dates only).
 *
 * A calendar date is always a plain `YYYY-MM-DD` string (PostgreSQL `DATE`).
 * All arithmetic runs on whole "day numbers" (days since 1970-01-01) using UTC
 * components only, so the host machine's zone and DST never move a date.
 * The user's IANA zone is applied in exactly one place: `getTodayLocal`.
 */

/** A `YYYY-MM-DD` calendar date string. */
export type LocalDate = string;

/** Day of week, 0 = Sunday … 6 = Saturday (same as date-fns `getDay` / `habits.days_of_week`). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** `user_settings.week_starts_on`: 0 = Sunday, 1 = Monday. */
export type WeekStartsOn = 0 | 1;

export interface DateRange {
  /** First day, inclusive. */
  start: LocalDate;
  /** Last day, inclusive. */
  end: LocalDate;
}

const MS_PER_DAY = 86_400_000;
const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, length: number) => String(value).padStart(length, "0");

/** Converts a valid date to its day number, or returns null if the string is not a real `YYYY-MM-DD` date. */
function tryToDayNumber(value: string): number | null {
  const match = LOCAL_DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  // setUTCFullYear avoids Date.UTC's 0–99 → 1900–1999 year mapping.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  // Rejects overflow such as 2026-02-30 (which would roll into March).
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return Math.round(date.getTime() / MS_PER_DAY);
}

function toDayNumber(value: LocalDate): number {
  const dayNumber = tryToDayNumber(value);
  if (dayNumber === null) throw new RangeError(`Invalid calendar date "${value}" (expected YYYY-MM-DD)`);
  return dayNumber;
}

function fromDayNumber(dayNumber: number): LocalDate {
  const date = new Date(dayNumber * MS_PER_DAY);
  const year = date.getUTCFullYear();
  if (year < 1 || year > 9999) throw new RangeError(`Date out of range (year ${year})`);
  return `${pad(year, 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

/** True if `value` is a real calendar date in `YYYY-MM-DD` form (rejects `2026-02-30`, `2026-2-3`, timestamps). */
export function isLocalDate(value: string): boolean {
  return tryToDayNumber(value) !== null;
}

/** True if `timeZone` is an IANA zone (or offset) that the runtime's `Intl` accepts. */
export function isValidTimeZone(timeZone: string): boolean {
  if (timeZone.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Today's calendar date in the given IANA zone, e.g. `getTodayLocal("Europe/Budapest")`.
 * `now` is injectable for tests; it defaults to the current instant.
 * Throws `RangeError` for an unknown zone.
 */
export function getTodayLocal(timeZone: string, now: Date = new Date()): LocalDate {
  if (!isValidTimeZone(timeZone)) throw new RangeError(`Invalid time zone "${timeZone}"`);
  const zoned = TZDate.tz(timeZone, now.getTime());
  if (Number.isNaN(zoned.getTime())) throw new RangeError("Invalid instant for getTodayLocal");
  return `${pad(zoned.getFullYear(), 4)}-${pad(zoned.getMonth() + 1, 2)}-${pad(zoned.getDate(), 2)}`;
}

/** `date` shifted by `days` (negative goes back). */
export function addDays(date: LocalDate, days: number): LocalDate {
  if (!Number.isInteger(days)) throw new RangeError(`addDays expects an integer, got ${days}`);
  return fromDayNumber(toDayNumber(date) + days);
}

/** `date` shifted back by `days`. */
export function subtractDays(date: LocalDate, days: number): LocalDate {
  return addDays(date, -days);
}

/** Whole days from `from` to `to` (`to - from`): positive when `to` is later. */
export function differenceInDays(to: LocalDate, from: LocalDate): number {
  return toDayNumber(to) - toDayNumber(from);
}

/** -1 if `a` is earlier, 0 if equal, 1 if later. Usable as an `Array.sort` comparator. */
export function compareDates(a: LocalDate, b: LocalDate): -1 | 0 | 1 {
  const diff = toDayNumber(a) - toDayNumber(b);
  return diff < 0 ? -1 : diff > 0 ? 1 : 0;
}

/** Day of week of `date`, 0 = Sunday. */
export function getWeekday(date: LocalDate): Weekday {
  // 1970-01-01 (day 0) was a Thursday (4).
  return ((((toDayNumber(date) + 4) % 7) + 7) % 7) as Weekday;
}

/** The 7 weekdays in display order, e.g. `[1, 2, 3, 4, 5, 6, 0]` for Monday-start weeks. */
export function getOrderedWeekdays(weekStartsOn: WeekStartsOn): Weekday[] {
  return Array.from({ length: 7 }, (_, index) => ((weekStartsOn + index) % 7) as Weekday);
}

/** First day of the week that contains `date`. */
export function getWeekStart(date: LocalDate, weekStartsOn: WeekStartsOn): LocalDate {
  const offset = (getWeekday(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** The full week (start and end, inclusive) that contains `date`. */
export function getWeekRange(date: LocalDate, weekStartsOn: WeekStartsOn): DateRange {
  const start = getWeekStart(date, weekStartsOn);
  return { start, end: addDays(start, 6) };
}

/** Every date from `start` to `end`, inclusive. Empty if `end` is before `start`. */
export function eachDayOfRange(start: LocalDate, end: LocalDate): LocalDate[] {
  const first = toDayNumber(start);
  const last = toDayNumber(end);
  const days: LocalDate[] = [];
  for (let dayNumber = first; dayNumber <= last; dayNumber += 1) days.push(fromDayNumber(dayNumber));
  return days;
}
