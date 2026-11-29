import { describe, expect, it } from "vitest";

import {
  addDays,
  compareDates,
  differenceInDays,
  eachDayOfRange,
  getOrderedWeekdays,
  getTodayLocal,
  getWeekday,
  getWeekRange,
  getWeekStart,
  isLocalDate,
  isValidTimeZone,
  subtractDays,
} from "@/lib/domain/dates";
import { getGoalProgress, getProjectCompletion } from "@/lib/domain/goal-progress";
import {
  getFixedDaysStreak,
  getHabitStreak,
  getSevenDayConsistency,
  getWeeklyTargetStreak,
} from "@/lib/domain/habit-streaks";

// ============================================================================
// 1. dates.ts — IANA timezones, DST transitions, week boundaries & arithmetic
// ============================================================================

describe("dates.ts", () => {
  describe("isLocalDate & isValidTimeZone", () => {
    it("accepts valid YYYY-MM-DD calendar dates including leap days and boundary years", () => {
      expect(isLocalDate("2026-11-29")).toBe(true);
      expect(isLocalDate("2024-02-29")).toBe(true);
      expect(isLocalDate("2028-02-29")).toBe(true);
      expect(isLocalDate("2000-02-29")).toBe(true);
      expect(isLocalDate("0001-01-01")).toBe(true);
      expect(isLocalDate("9999-12-31")).toBe(true);
    });

    it("rejects non-existent calendar dates, bad formats, and timestamps", () => {
      expect(isLocalDate("2026-02-29")).toBe(false); // non-leap year
      expect(isLocalDate("1900-02-29")).toBe(false); // century non-leap year
      expect(isLocalDate("2026-02-30")).toBe(false);
      expect(isLocalDate("2026-04-31")).toBe(false);
      expect(isLocalDate("2026-00-10")).toBe(false);
      expect(isLocalDate("2026-13-01")).toBe(false);
      expect(isLocalDate("2026-01-00")).toBe(false);
      expect(isLocalDate("0000-01-01")).toBe(false);
      expect(isLocalDate("2026-2-3")).toBe(false);
      expect(isLocalDate("2026-11-29T00:00:00Z")).toBe(false);
      expect(isLocalDate(" 2026-11-29 ")).toBe(false);
      expect(isLocalDate("")).toBe(false);
    });

    it("validates IANA timezones and rejects blank or unknown strings", () => {
      expect(isValidTimeZone("UTC")).toBe(true);
      expect(isValidTimeZone("Europe/Budapest")).toBe(true);
      expect(isValidTimeZone("America/New_York")).toBe(true);
      expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
      expect(isValidTimeZone("Asia/Kathmandu")).toBe(true);
      expect(isValidTimeZone("Pacific/Honolulu")).toBe(true);

      expect(isValidTimeZone("")).toBe(false);
      expect(isValidTimeZone("   ")).toBe(false);
      expect(isValidTimeZone("Not/AZone")).toBe(false);
      expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    });
  });

  describe("getTodayLocal across IANA timezones", () => {
    it("resolves the same UTC instant across UTC, positive, negative, and fractional offsets", () => {
      // 2026-06-15 18:45:00 UTC:
      // - Pacific/Honolulu (UTC-10): 2026-06-15 08:45
      // - America/New_York (UTC-4 EDT): 2026-06-15 14:45
      // - America/St_Johns (UTC-2:30 NDT): 2026-06-15 16:15
      // - UTC (UTC+0): 2026-06-15 18:45
      // - Asia/Kolkata (UTC+5:30): 2026-06-16 00:15 (already next day!)
      // - Asia/Kathmandu (UTC+5:45): 2026-06-16 00:30 (already next day!)
      // - Asia/Tokyo (UTC+9): 2026-06-16 03:45 (already next day!)
      const instant = new Date("2026-06-15T18:45:00Z");

      expect(getTodayLocal("Pacific/Honolulu", instant)).toBe("2026-06-15");
      expect(getTodayLocal("America/New_York", instant)).toBe("2026-06-15");
      expect(getTodayLocal("America/St_Johns", instant)).toBe("2026-06-15");
      expect(getTodayLocal("UTC", instant)).toBe("2026-06-15");
      expect(getTodayLocal("Asia/Kolkata", instant)).toBe("2026-06-16");
      expect(getTodayLocal("Asia/Kathmandu", instant)).toBe("2026-06-16");
      expect(getTodayLocal("Asia/Tokyo", instant)).toBe("2026-06-16");
    });

    it("handles negative offsets straddling midnight behind UTC", () => {
      // 2026-01-01 02:30:00 UTC:
      // - UTC: 2026-01-01
      // - America/St_Johns (UTC-3:30 NST): 2025-12-31 23:00
      // - America/Los_Angeles (UTC-8 PST): 2025-12-31 18:30
      // - Pacific/Kiritimati (UTC+14): 2026-01-01 16:30
      const instant = new Date("2026-01-01T02:30:00Z");

      expect(getTodayLocal("UTC", instant)).toBe("2026-01-01");
      expect(getTodayLocal("America/St_Johns", instant)).toBe("2025-12-31");
      expect(getTodayLocal("America/Los_Angeles", instant)).toBe("2025-12-31");
      expect(getTodayLocal("Pacific/Kiritimati", instant)).toBe("2026-01-01");
    });

    it("handles half-hour offset midnight boundary precisely (Asia/Kolkata UTC+5:30)", () => {
      expect(getTodayLocal("Asia/Kolkata", new Date("2026-07-10T18:29:59Z"))).toBe("2026-07-10");
      expect(getTodayLocal("Asia/Kolkata", new Date("2026-07-10T18:30:00Z"))).toBe("2026-07-11");
    });

    it("throws RangeError for an unknown timezone or invalid Date instant", () => {
      expect(() => getTodayLocal("Invalid/Zone", new Date("2026-06-15T12:00:00Z"))).toThrow(RangeError);
      expect(() => getTodayLocal("", new Date("2026-06-15T12:00:00Z"))).toThrow(RangeError);
      expect(() => getTodayLocal("UTC", new Date(Number.NaN))).toThrow(RangeError);
    });
  });

  describe("getTodayLocal across spring-forward and fall-back DST transitions", () => {
    it("handles Europe/Budapest spring-forward (2026-03-29, 23-hour day)", () => {
      // CET (UTC+1) -> CEST (UTC+2) at 2026-03-29T01:00:00Z
      expect(getTodayLocal("Europe/Budapest", new Date("2026-03-28T22:59:59Z"))).toBe("2026-03-28");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-03-28T23:00:00Z"))).toBe("2026-03-29");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-03-29T00:59:59Z"))).toBe("2026-03-29");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-03-29T01:00:00Z"))).toBe("2026-03-29");
      // Next midnight occurs 23 hours after 2026-03-28T23:00:00Z -> 2026-03-29T22:00:00Z
      expect(getTodayLocal("Europe/Budapest", new Date("2026-03-29T21:59:59Z"))).toBe("2026-03-29");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-03-29T22:00:00Z"))).toBe("2026-03-30");
    });

    it("handles Europe/Budapest fall-back (2026-10-25, 25-hour day)", () => {
      // CEST (UTC+2) -> CET (UTC+1) at 2026-10-25T01:00:00Z
      expect(getTodayLocal("Europe/Budapest", new Date("2026-10-24T21:59:59Z"))).toBe("2026-10-24");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-10-24T22:00:00Z"))).toBe("2026-10-25");
      // Repeated 02:30 local hour (both CEST and CET instants)
      expect(getTodayLocal("Europe/Budapest", new Date("2026-10-25T00:30:00Z"))).toBe("2026-10-25");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-10-25T01:30:00Z"))).toBe("2026-10-25");
      // Next midnight occurs 25 hours after 2026-10-24T22:00:00Z -> 2026-10-25T23:00:00Z
      expect(getTodayLocal("Europe/Budapest", new Date("2026-10-25T22:59:59Z"))).toBe("2026-10-25");
      expect(getTodayLocal("Europe/Budapest", new Date("2026-10-25T23:00:00Z"))).toBe("2026-10-26");
    });

    it("handles America/New_York spring-forward (2026-03-08) and fall-back (2026-11-01)", () => {
      // Spring-forward: EST (UTC-5) -> EDT (UTC-4) at 2026-03-08T07:00:00Z
      expect(getTodayLocal("America/New_York", new Date("2026-03-08T04:59:59Z"))).toBe("2026-03-07");
      expect(getTodayLocal("America/New_York", new Date("2026-03-08T05:00:00Z"))).toBe("2026-03-08");
      expect(getTodayLocal("America/New_York", new Date("2026-03-08T07:00:00Z"))).toBe("2026-03-08");
      expect(getTodayLocal("America/New_York", new Date("2026-03-09T03:59:59Z"))).toBe("2026-03-08");
      expect(getTodayLocal("America/New_York", new Date("2026-03-09T04:00:00Z"))).toBe("2026-03-09");

      // Fall-back: EDT (UTC-4) -> EST (UTC-5) at 2026-11-01T06:00:00Z
      expect(getTodayLocal("America/New_York", new Date("2026-11-01T03:59:59Z"))).toBe("2026-10-31");
      expect(getTodayLocal("America/New_York", new Date("2026-11-01T04:00:00Z"))).toBe("2026-11-01");
      expect(getTodayLocal("America/New_York", new Date("2026-11-01T05:30:00Z"))).toBe("2026-11-01");
      expect(getTodayLocal("America/New_York", new Date("2026-11-01T06:30:00Z"))).toBe("2026-11-01");
      expect(getTodayLocal("America/New_York", new Date("2026-11-02T04:59:59Z"))).toBe("2026-11-01");
      expect(getTodayLocal("America/New_York", new Date("2026-11-02T05:00:00Z"))).toBe("2026-11-02");
    });

    it("handles southern hemisphere spring-forward (Australia/Sydney, 2026-10-04)", () => {
      // AEST (UTC+10) -> AEDT (UTC+11) at 2026-10-03T16:00:00Z
      expect(getTodayLocal("Australia/Sydney", new Date("2026-10-03T13:59:59Z"))).toBe("2026-10-03");
      expect(getTodayLocal("Australia/Sydney", new Date("2026-10-03T14:00:00Z"))).toBe("2026-10-04");
      expect(getTodayLocal("Australia/Sydney", new Date("2026-10-04T12:59:59Z"))).toBe("2026-10-04");
      expect(getTodayLocal("Australia/Sydney", new Date("2026-10-04T13:00:00Z"))).toBe("2026-10-05");
    });
  });

  describe("YYYY-MM-DD arithmetic", () => {
    it("addDays and subtractDays handle zero, month/year rollovers, and leap years", () => {
      expect(addDays("2026-11-29", 0)).toBe("2026-11-29");
      expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
      expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
      expect(subtractDays("2027-01-01", 1)).toBe("2026-12-31");
      expect(subtractDays("2026-11-29", 7)).toBe("2026-11-22");
      expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
      expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
      expect(subtractDays("2028-03-01", 1)).toBe("2028-02-29");
    });

    it("addDays throws RangeError on non-integer offsets, invalid dates, or out-of-range years", () => {
      expect(() => addDays("2026-11-29", 1.5)).toThrow(RangeError);
      expect(() => addDays("2026-11-29", Number.NaN)).toThrow(RangeError);
      expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
      expect(() => addDays("9999-12-31", 1)).toThrow(RangeError);
      expect(() => addDays("0001-01-01", -1)).toThrow(RangeError);
    });

    it("differenceInDays returns signed calendar-day differences across DST and leap years", () => {
      expect(differenceInDays("2026-11-29", "2026-11-29")).toBe(0);
      expect(differenceInDays("2026-12-05", "2026-11-29")).toBe(6);
      expect(differenceInDays("2026-11-29", "2026-12-05")).toBe(-6);
      expect(differenceInDays("2026-03-30", "2026-03-28")).toBe(2);
      expect(differenceInDays("2026-10-26", "2026-10-24")).toBe(2);
      expect(differenceInDays("2027-01-01", "2026-01-01")).toBe(365);
      expect(differenceInDays("2029-01-01", "2028-01-01")).toBe(366);
    });

    it("compareDates returns -1, 0, 1 and sorts YYYY-MM-DD arrays ascending", () => {
      expect(compareDates("2026-11-28", "2026-11-29")).toBe(-1);
      expect(compareDates("2026-11-29", "2026-11-29")).toBe(0);
      expect(compareDates("2026-11-30", "2026-11-29")).toBe(1);

      const unsorted = ["2027-01-02", "2026-03-29", "2026-11-29", "2025-12-31"];
      expect([...unsorted].sort(compareDates)).toEqual([
        "2025-12-31",
        "2026-03-29",
        "2026-11-29",
        "2027-01-02",
      ]);
    });

    it("eachDayOfRange enumerates inclusive ranges and returns empty when end < start", () => {
      expect(eachDayOfRange("2026-11-29", "2026-11-29")).toEqual(["2026-11-29"]);
      expect(eachDayOfRange("2026-11-30", "2026-11-29")).toEqual([]);
      expect(eachDayOfRange("2028-02-28", "2028-03-01")).toEqual([
        "2028-02-28",
        "2028-02-29",
        "2028-03-01",
      ]);
      expect(eachDayOfRange("2026-03-28", "2026-03-30")).toEqual([
        "2026-03-28",
        "2026-03-29",
        "2026-03-30",
      ]);
    });
  });

  describe("weekday helpers and Mon vs. Sun week boundaries", () => {
    it("getWeekday maps every day of the week (0 = Sun .. 6 = Sat) including pre-1970 dates", () => {
      expect(getWeekday("2026-11-22")).toBe(0); // Sunday
      expect(getWeekday("2026-11-23")).toBe(1); // Monday
      expect(getWeekday("2026-11-24")).toBe(2); // Tuesday
      expect(getWeekday("2026-11-25")).toBe(3); // Wednesday
      expect(getWeekday("2026-11-26")).toBe(4); // Thursday
      expect(getWeekday("2026-11-27")).toBe(5); // Friday
      expect(getWeekday("2026-11-28")).toBe(6); // Saturday
      expect(getWeekday("1970-01-01")).toBe(4); // Thursday (epoch)
      expect(getWeekday("1969-12-31")).toBe(3); // Wednesday (negative dayNumber)
      expect(getWeekday("1969-12-28")).toBe(0); // Sunday (negative dayNumber)
    });

    it("getOrderedWeekdays returns Sunday-first or Monday-first display order", () => {
      expect(getOrderedWeekdays(0)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(getOrderedWeekdays(1)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    });

    it("getWeekStart and getWeekRange compute Monday-start and Sunday-start boundaries accurately", () => {
      // 2026-11-23 (Mon) .. 2026-11-29 (Sun)
      for (const date of eachDayOfRange("2026-11-23", "2026-11-29")) {
        expect(getWeekStart(date, 1)).toBe("2026-11-23");
        expect(getWeekRange(date, 1)).toEqual({ start: "2026-11-23", end: "2026-11-29" });
      }

      // 2026-11-22 (Sun) .. 2026-11-28 (Sat)
      for (const date of eachDayOfRange("2026-11-22", "2026-11-28")) {
        expect(getWeekStart(date, 0)).toBe("2026-11-22");
        expect(getWeekRange(date, 0)).toEqual({ start: "2026-11-22", end: "2026-11-28" });
      }

      // Sunday 2026-11-29 ends a Mon-start week, but starts a Sun-start week
      expect(getWeekRange("2026-11-29", 1)).toEqual({ start: "2026-11-23", end: "2026-11-29" });
      expect(getWeekRange("2026-11-29", 0)).toEqual({ start: "2026-11-29", end: "2026-12-05" });
    });

    it("getWeekRange spans month and year boundaries cleanly", () => {
      // 2026-12-31 is a Thursday
      expect(getWeekRange("2026-12-31", 1)).toEqual({ start: "2026-12-28", end: "2027-01-03" });
      expect(getWeekRange("2026-12-31", 0)).toEqual({ start: "2026-12-27", end: "2027-01-02" });
    });
  });
});

// ============================================================================
// 2. habit-streaks.ts — fixed_days, weekly_target & 7-day consistency
// ============================================================================

// Reference calendar:
// 2026-11-16 Mon, 18 Wed, 20 Fri, 22 Sun
// 2026-11-23 Mon, 24 Tue, 25 Wed, 26 Thu, 27 Fri, 28 Sat, 29 Sun
const MON_WED_FRI = [1, 3, 5] as const;
const DAILY = [0, 1, 2, 3, 4, 5, 6] as const;

describe("habit-streaks.ts", () => {
  describe("getFixedDaysStreak", () => {
    it("skips unscheduled days and counts consecutive scheduled days across weekends", () => {
      const result = getFixedDaysStreak({
        daysOfWeek: MON_WED_FRI,
        logs: ["2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25", "2026-11-27"],
        today: "2026-11-27", // Friday, logged
      });
      expect(result).toEqual({
        scheduleType: "fixed_days",
        streak: 5,
        todayScheduled: true,
        todayLogged: true,
      });
    });

    it("applies mid-day grace when today is scheduled but not yet logged", () => {
      const result = getFixedDaysStreak({
        daysOfWeek: MON_WED_FRI,
        logs: ["2026-11-20", "2026-11-23", "2026-11-25"],
        today: "2026-11-27", // Friday, scheduled & pending
      });
      expect(result).toEqual({
        scheduleType: "fixed_days",
        streak: 3,
        todayScheduled: true,
        todayLogged: false,
      });
    });

    it("handles unscheduled today (both unlogged and bonus-logged) without inflating streak", () => {
      const baseLogs = ["2026-11-23", "2026-11-25", "2026-11-27"];

      expect(
        getFixedDaysStreak({
          daysOfWeek: MON_WED_FRI,
          logs: baseLogs,
          today: "2026-11-28", // Saturday, unscheduled
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 3,
        todayScheduled: false,
        todayLogged: false,
      });

      // Bonus log on Saturday neither adds to nor breaks the streak
      expect(
        getFixedDaysStreak({
          daysOfWeek: MON_WED_FRI,
          logs: [...baseLogs, "2026-11-28"],
          today: "2026-11-28",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 3,
        todayScheduled: false,
        todayLogged: true,
      });
    });

    it("breaks the streak on a missed scheduled day", () => {
      // Missed Friday 2026-11-27; today is Saturday 2026-11-28 -> streak 0
      expect(
        getFixedDaysStreak({
          daysOfWeek: MON_WED_FRI,
          logs: ["2026-11-23", "2026-11-25"],
          today: "2026-11-28",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 0,
        todayScheduled: false,
        todayLogged: false,
      });

      // Missed Wednesday 2026-11-25, logged Friday 2026-11-27 -> streak 1
      expect(
        getFixedDaysStreak({
          daysOfWeek: MON_WED_FRI,
          logs: ["2026-11-20", "2026-11-23", "2026-11-27"],
          today: "2026-11-27",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 1,
        todayScheduled: true,
        todayLogged: true,
      });
    });

    it("computes a single-day streak both when today is logged and via mid-day grace", () => {
      expect(
        getFixedDaysStreak({
          daysOfWeek: DAILY,
          logs: ["2026-11-29"],
          today: "2026-11-29",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 1,
        todayScheduled: true,
        todayLogged: true,
      });

      expect(
        getFixedDaysStreak({
          daysOfWeek: DAILY,
          logs: ["2026-11-28"],
          today: "2026-11-29",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 1,
        todayScheduled: true,
        todayLogged: false,
      });
    });

    it("returns streak 0 for empty logs or empty schedule", () => {
      expect(
        getFixedDaysStreak({
          daysOfWeek: MON_WED_FRI,
          logs: [],
          today: "2026-11-27",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 0,
        todayScheduled: true,
        todayLogged: false,
      });

      expect(
        getFixedDaysStreak({
          daysOfWeek: [],
          logs: ["2026-11-27"],
          today: "2026-11-27",
        }),
      ).toEqual({
        scheduleType: "fixed_days",
        streak: 0,
        todayScheduled: false,
        todayLogged: true,
      });
    });

    it("deduplicates unsorted logs, ignores future logs, and throws on malformed dates", () => {
      const result = getFixedDaysStreak({
        daysOfWeek: MON_WED_FRI,
        logs: ["2026-11-27", "2026-11-23", "2026-11-25", "2026-11-25", "2026-11-30"],
        today: "2026-11-27",
      });
      expect(result.streak).toBe(3);

      expect(() =>
        getFixedDaysStreak({
          daysOfWeek: MON_WED_FRI,
          logs: ["2026-02-30"],
          today: "2026-11-27",
        }),
      ).toThrow(RangeError);
    });
  });

  describe("getWeeklyTargetStreak", () => {
    it("reports mid-week 2/3 progress without breaking past consecutive weeks", () => {
      const result = getWeeklyTargetStreak({
        targetPerWeek: 3,
        logs: [
          // Week of Nov 9 (3 logs)
          "2026-11-09",
          "2026-11-11",
          "2026-11-14",
          // Week of Nov 16 (3 logs)
          "2026-11-16",
          "2026-11-18",
          "2026-11-21",
          // Current week of Nov 23 (2 logs so far)
          "2026-11-23",
          "2026-11-25",
        ],
        today: "2026-11-26", // Thursday
        weekStartsOn: 1,
      });

      expect(result).toEqual({
        scheduleType: "weekly_target",
        currentWeek: { start: "2026-11-23", end: "2026-11-29" },
        currentWeekCount: 2,
        target: 3,
        currentWeekMet: false,
        completedPastWeeks: 2,
        streak: 2,
      });
    });

    it("increments streak by 1 once the current week meets or exceeds target", () => {
      const baseLogs = [
        "2026-11-16",
        "2026-11-18",
        "2026-11-20",
        "2026-11-23",
        "2026-11-24",
        "2026-11-25",
      ];

      const exact = getWeeklyTargetStreak({
        targetPerWeek: 3,
        logs: baseLogs,
        today: "2026-11-26",
        weekStartsOn: 1,
      });
      expect(exact.currentWeekCount).toBe(3);
      expect(exact.currentWeekMet).toBe(true);
      expect(exact.completedPastWeeks).toBe(1);
      expect(exact.streak).toBe(2);

      // Exceeding target (5/3) still only adds 1 to the streak
      const exceeded = getWeeklyTargetStreak({
        targetPerWeek: 3,
        logs: [...baseLogs, "2026-11-26", "2026-11-27"],
        today: "2026-11-27",
        weekStartsOn: 1,
      });
      expect(exceeded.currentWeekCount).toBe(5);
      expect(exceeded.currentWeekMet).toBe(true);
      expect(exceeded.completedPastWeeks).toBe(1);
      expect(exceeded.streak).toBe(2);
    });

    it("resets completedPastWeeks when a past week missed the target", () => {
      // Week of Nov 9: 3/3 (met), Week of Nov 16: 2/3 (missed), Week of Nov 23: 3/3 (met)
      const logs = [
        "2026-11-09",
        "2026-11-11",
        "2026-11-13",
        "2026-11-16",
        "2026-11-18",
        "2026-11-23",
        "2026-11-25",
        "2026-11-27",
      ];

      const result = getWeeklyTargetStreak({
        targetPerWeek: 3,
        logs,
        today: "2026-11-28",
        weekStartsOn: 1,
      });
      expect(result.completedPastWeeks).toBe(0);
      expect(result.currentWeekMet).toBe(true);
      expect(result.streak).toBe(1);
    });

    it("groups boundary logs differently for Monday vs. Sunday week starts", () => {
      // Sunday Nov 22 + Saturday Nov 28:
      // - Sunday start: both fall in past week 2026-11-22..2026-11-28 (2/2 met);
      //   current week is 2026-11-29..2026-12-05 (0/2).
      // - Monday start: Nov 22 falls in 2026-11-16..2026-11-22 (1/2 missed);
      //   Nov 28 falls in current week 2026-11-23..2026-11-29 (1/2).
      const logs = ["2026-11-22", "2026-11-28"];

      const sundayStart = getWeeklyTargetStreak({
        targetPerWeek: 2,
        logs,
        today: "2026-11-29",
        weekStartsOn: 0,
      });
      expect(sundayStart).toEqual({
        scheduleType: "weekly_target",
        currentWeek: { start: "2026-11-29", end: "2026-12-05" },
        currentWeekCount: 0,
        target: 2,
        currentWeekMet: false,
        completedPastWeeks: 1,
        streak: 1,
      });

      const mondayStart = getWeeklyTargetStreak({
        targetPerWeek: 2,
        logs,
        today: "2026-11-29",
        weekStartsOn: 1,
      });
      expect(mondayStart).toEqual({
        scheduleType: "weekly_target",
        currentWeek: { start: "2026-11-23", end: "2026-11-29" },
        currentWeekCount: 1,
        target: 2,
        currentWeekMet: false,
        completedPastWeeks: 0,
        streak: 0,
      });
    });

    it("handles empty logs, duplicate/future logs, year-boundary weeks, and invalid targets", () => {
      expect(
        getWeeklyTargetStreak({
          targetPerWeek: 3,
          logs: [],
          today: "2026-11-29",
          weekStartsOn: 1,
        }),
      ).toEqual({
        scheduleType: "weekly_target",
        currentWeek: { start: "2026-11-23", end: "2026-11-29" },
        currentWeekCount: 0,
        target: 3,
        currentWeekMet: false,
        completedPastWeeks: 0,
        streak: 0,
      });

      // Duplicate on same day counts once; future log ignored; crosses 2026 -> 2027 week
      const crossYear = getWeeklyTargetStreak({
        targetPerWeek: 2,
        logs: ["2026-12-30", "2026-12-30", "2027-01-01", "2027-01-03"],
        today: "2027-01-02",
        weekStartsOn: 1,
      });
      expect(crossYear.currentWeek).toEqual({ start: "2026-12-28", end: "2027-01-03" });
      expect(crossYear.currentWeekCount).toBe(2);
      expect(crossYear.currentWeekMet).toBe(true);
      expect(crossYear.streak).toBe(1);

      for (const badTarget of [0, 8, -1, 2.5, Number.NaN]) {
        expect(() =>
          getWeeklyTargetStreak({
            targetPerWeek: badTarget,
            logs: [],
            today: "2026-11-29",
            weekStartsOn: 1,
          }),
        ).toThrow(RangeError);
      }
    });
  });

  describe("getHabitStreak dispatcher", () => {
    it("dispatches both fixed_days and weekly_target schedules", () => {
      const fixed = getHabitStreak(
        { scheduleType: "fixed_days", daysOfWeek: MON_WED_FRI },
        ["2026-11-23", "2026-11-25"],
        "2026-11-27",
        1,
      );
      expect(fixed.scheduleType).toBe("fixed_days");
      expect(fixed.streak).toBe(2);

      const weekly = getHabitStreak(
        { scheduleType: "weekly_target", targetPerWeek: 2 },
        ["2026-11-23", "2026-11-25"],
        "2026-11-27",
        1,
      );
      expect(weekly.scheduleType).toBe("weekly_target");
      expect(weekly.streak).toBe(1);
    });
  });

  describe("getSevenDayConsistency", () => {
    it("computes fixed_days consistency over today-6..today and omits a pending today", () => {
      // Window: Nov 21 (Sat) .. Nov 27 (Fri). Scheduled M/W/F: Nov 23, Nov 25, Nov 27.
      // Nov 20 (Fri) is outside the 7-day window; Nov 27 is pending -> possible = 2.
      expect(
        getSevenDayConsistency(
          { scheduleType: "fixed_days", daysOfWeek: MON_WED_FRI },
          ["2026-11-20", "2026-11-23", "2026-11-24"], // Tue 24 unscheduled
          "2026-11-27",
        ),
      ).toEqual({ percent: 50, completed: 1, possible: 2 });

      // Once Friday Nov 27 is logged, it enters both numerator and denominator -> 2/3 = 67%
      expect(
        getSevenDayConsistency(
          { scheduleType: "fixed_days", daysOfWeek: MON_WED_FRI },
          ["2026-11-23", "2026-11-27"],
          "2026-11-27",
        ),
      ).toEqual({ percent: 67, completed: 2, possible: 3 });
    });

    it("returns null percent when there are no measurable scheduled days in the 7-day window", () => {
      // Friday-only habit checked on Friday before logging: only scheduled day in Nov 21..27 is pending today.
      expect(
        getSevenDayConsistency({ scheduleType: "fixed_days", daysOfWeek: [5] }, [], "2026-11-27"),
      ).toEqual({ percent: null, completed: 0, possible: 0 });

      expect(
        getSevenDayConsistency({ scheduleType: "fixed_days", daysOfWeek: [] }, ["2026-11-27"], "2026-11-27"),
      ).toEqual({ percent: null, completed: 0, possible: 0 });
    });

    it("computes weekly_target 7-day consistency and caps percent at 100", () => {
      // Window Nov 21..27; Nov 20 excluded, Nov 28 future excluded, duplicate Nov 23 deduped.
      expect(
        getSevenDayConsistency(
          { scheduleType: "weekly_target", targetPerWeek: 3 },
          ["2026-11-20", "2026-11-23", "2026-11-23", "2026-11-25", "2026-11-28"],
          "2026-11-27",
        ),
      ).toEqual({ percent: 67, completed: 2, possible: 3 });

      expect(
        getSevenDayConsistency(
          { scheduleType: "weekly_target", targetPerWeek: 2 },
          ["2026-11-22", "2026-11-24", "2026-11-26", "2026-11-27"],
          "2026-11-27",
        ),
      ).toEqual({ percent: 100, completed: 4, possible: 2 });

      expect(
        getSevenDayConsistency({ scheduleType: "weekly_target", targetPerWeek: 4 }, [], "2026-11-27"),
      ).toEqual({ percent: 0, completed: 0, possible: 4 });
    });
  });
});

// ============================================================================
// 3. goal-progress.ts — auto roll-ups, archived exclusion, manual & projects
// ============================================================================

describe("goal-progress.ts", () => {
  describe("getProjectCompletion", () => {
    it("computes rounded done / non-archived percentage for active projects", () => {
      expect(getProjectCompletion({ status: "active", tasks: [] })).toBe(0);
      expect(getProjectCompletion({ status: "active", tasks: [{ status: "archived" }] })).toBe(0);
      expect(
        getProjectCompletion({
          status: "active",
          tasks: [{ status: "done" }, { status: "in_progress" }, { status: "todo" }],
        }),
      ).toBe(33);
      expect(
        getProjectCompletion({
          status: "active",
          tasks: [{ status: "done" }, { status: "done" }, { status: "todo" }, { status: "archived" }],
        }),
      ).toBe(67);
      expect(
        getProjectCompletion({
          status: "active",
          tasks: [{ status: "done" }, { status: "done" }],
        }),
      ).toBe(100);
    });

    it("returns 100 for completed projects regardless of tasks, and computes display % for archived projects", () => {
      expect(getProjectCompletion({ status: "completed", tasks: [] })).toBe(100);
      expect(getProjectCompletion({ status: "completed", tasks: [{ status: "todo" }] })).toBe(100);
      expect(
        getProjectCompletion({
          status: "archived",
          tasks: [{ status: "done" }, { status: "todo" }],
        }),
      ).toBe(50);
    });
  });

  describe("getGoalProgress (auto mode)", () => {
    it("calculates progress from direct tasks only", () => {
      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: 90, // ignored in auto mode
          tasks: [{ status: "done" }, { status: "in_progress" }, { status: "todo" }],
          projects: [],
        }),
      ).toBe(33);

      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: null,
          tasks: [{ status: "done" }, { status: "done" }],
          projects: [],
        }),
      ).toBe(100);
    });

    it("calculates progress from linked projects only", () => {
      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: null,
          tasks: [],
          projects: [
            { id: "p1", status: "completed", tasks: [] }, // 100
            { id: "p2", status: "active", tasks: [{ status: "done" }, { status: "todo" }] }, // 50
            { id: "p3", status: "active", tasks: [] }, // 0
          ],
        }),
      ).toBe(50);
    });

    it("calculates mixed direct tasks + projects and rounds once at the end", () => {
      // Two projects at 1/3 (33.333...%) + one direct done task (100%):
      // Unrounded average: (33.333... + 33.333... + 100) / 3 = 55.555... -> 56
      // (Rounding projects first to 33 would have yielded 166 / 3 = 55.333 -> 55.)
      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: null,
          tasks: [{ status: "done" }],
          projects: [
            { id: "p1", status: "active", tasks: [{ status: "done" }, { status: "todo" }, { status: "todo" }] },
            { id: "p2", status: "active", tasks: [{ status: "done" }, { status: "todo" }, { status: "todo" }] },
          ],
        }),
      ).toBe(56);
    });

    it("excludes archived tasks and archived projects, and avoids double-counting project tasks", () => {
      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: null,
          tasks: [
            { status: "done" }, // 100
            { status: "archived" }, // excluded
            { status: "done", projectId: "p1" }, // counted through p1 only
            { status: "done", projectId: "p-archived" }, // belongs to archived project -> excluded
            { status: "todo", projectId: "p-other-goal" }, // project not in this goal -> counted directly (0)
          ],
          projects: [
            {
              id: "p1",
              status: "active",
              tasks: [{ status: "done" }, { status: "todo" }, { status: "archived" }], // 50
            },
            {
              id: "p-archived",
              status: "archived",
              tasks: [{ status: "done" }], // excluded
            },
          ],
        }),
      ).toBe(50); // (100 + 0 + 50) / 3
    });

    it("falls back to 0% when there are no countable tasks or projects", () => {
      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: 75,
          tasks: [],
          projects: [],
        }),
      ).toBe(0);

      expect(
        getGoalProgress({
          progressMode: "auto",
          manualProgress: null,
          tasks: [{ status: "archived" }],
          projects: [{ id: "p1", status: "archived", tasks: [{ status: "done" }] }],
        }),
      ).toBe(0);
    });
  });

  describe("getGoalProgress (manual slider override)", () => {
    it("uses manualProgress, clamping to 0..100, rounding decimals, and falling back to 0 on null/non-finite", () => {
      const doneTask = [{ status: "done" as const }];
      const doneProject = [{ id: "p1", status: "completed" as const, tasks: [] }];

      expect(
        getGoalProgress({ progressMode: "manual", manualProgress: 42, tasks: doneTask, projects: doneProject }),
      ).toBe(42);
      expect(
        getGoalProgress({ progressMode: "manual", manualProgress: 42.6, tasks: [], projects: [] }),
      ).toBe(43);
      expect(
        getGoalProgress({ progressMode: "manual", manualProgress: -10, tasks: doneTask, projects: [] }),
      ).toBe(0);
      expect(
        getGoalProgress({ progressMode: "manual", manualProgress: 120, tasks: [], projects: [] }),
      ).toBe(100);
      expect(
        getGoalProgress({ progressMode: "manual", manualProgress: null, tasks: doneTask, projects: doneProject }),
      ).toBe(0);
      expect(
        getGoalProgress({ progressMode: "manual", manualProgress: Number.NaN, tasks: doneTask, projects: [] }),
      ).toBe(0);
      expect(
        getGoalProgress({
          progressMode: "manual",
          manualProgress: Number.POSITIVE_INFINITY,
          tasks: doneTask,
          projects: [],
        }),
      ).toBe(0);
    });
  });
});
