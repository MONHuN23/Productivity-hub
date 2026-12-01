import { describe, expect, it } from "vitest";

import {
  buildDaySummaries,
  buildLogKeySet,
  buildMonthMatrix,
  formatMonthLabel,
  formatShortLocalDate,
  getFixedDayHabitsForDate,
  getHabitStartDate,
  getMonthRange,
  getWeeklyTargetProgress,
  groupTasksByDueDate,
  isMonthKey,
  shiftMonth,
  toMonthKey,
} from "@/lib/calendar/calendar-helpers";
import { addDays, getWeekday } from "@/lib/domain/dates";
import type { HabitRecord } from "@/lib/habits/habit-metrics";

function habit(overrides: Partial<HabitRecord> & { id: string }): HabitRecord {
  return {
    title: "Habit",
    schedule_type: "fixed_days",
    days_of_week: [1, 3, 5],
    target_per_week: null,
    archived_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("month keys", () => {
  it("validates, converts and shifts across year boundaries", () => {
    expect(isMonthKey("2026-12")).toBe(true);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(isMonthKey("2026-1")).toBe(false);
    expect(toMonthKey("2026-12-31")).toBe("2026-12");
    expect(() => toMonthKey("2026-02-30")).toThrow(RangeError);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-03", -15)).toBe("2024-12");
    expect(() => shiftMonth("9999-12", 1)).toThrow(RangeError);
    expect(() => shiftMonth("2026-12", 0.5)).toThrow(RangeError);
  });

  it("returns month ranges including leap February", () => {
    expect(getMonthRange("2026-12")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(getMonthRange("2028-02").end).toBe("2028-02-29");
    expect(getMonthRange("2026-02").end).toBe("2026-02-28");
  });

  it("formats labels without host-zone shifts", () => {
    expect(formatMonthLabel("2026-12")).toBe("December 2026");
    expect(formatShortLocalDate("2026-03-29")).toBe("Mar 29");
    expect(formatShortLocalDate("nope")).toBe("nope");
  });
});

describe("buildMonthMatrix", () => {
  it("builds Monday-start weeks for December 2026 (Tue 1st → Thu 31st)", () => {
    const weeks = buildMonthMatrix("2026-12", 1);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.[0]).toEqual({ date: "2026-11-30", inMonth: false });
    expect(weeks[0]?.[1]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(weeks[4]?.[3]).toEqual({ date: "2026-12-31", inMonth: true });
    expect(weeks[4]?.[6]).toEqual({ date: "2027-01-03", inMonth: false });
  });

  it("builds Sunday-start weeks for the same month", () => {
    const weeks = buildMonthMatrix("2026-12", 0);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.[0]).toEqual({ date: "2026-11-29", inMonth: false });
    expect(weeks[0]?.[2]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(weeks[4]?.[6]).toEqual({ date: "2027-01-02", inMonth: false });
  });

  it("every row starts on the configured weekday and covers consecutive days", () => {
    for (const weekStartsOn of [0, 1] as const) {
      for (const key of ["2026-02", "2026-08", "2026-12", "2028-02"]) {
        const weeks = buildMonthMatrix(key, weekStartsOn);
        const flat = weeks.flat();
        expect(flat.length % 7).toBe(0);
        for (const week of weeks) {
          expect(week).toHaveLength(7);
          expect(getWeekday(week[0]!.date)).toBe(weekStartsOn);
        }
        flat.forEach((cell, index) => {
          if (index > 0) expect(cell.date).toBe(addDays(flat[index - 1]!.date, 1));
        });
        const inMonth = flat.filter((cell) => cell.inMonth).length;
        const range = getMonthRange(key);
        expect(inMonth).toBe(Number(range.end.slice(8, 10)));
      }
    }
  });

  it("handles a 4-week month and a 6-week month at the edges", () => {
    // Feb 2027 starts on Monday and has 28 days → exactly 4 Monday-start weeks.
    expect(buildMonthMatrix("2027-02", 1)).toHaveLength(4);
    // Aug 2026 starts on Saturday and has 31 days → 6 Monday-start weeks.
    expect(buildMonthMatrix("2026-08", 1)).toHaveLength(6);
  });

  it("never drops or repeats a day across DST months (spring and autumn)", () => {
    // EU DST: 2026-03-29 (23h day) and 2026-10-25 (25h day); US: 2026-03-08 and 2026-11-01.
    for (const [key, special] of [
      ["2026-03", ["2026-03-08", "2026-03-29"]],
      ["2026-10", ["2026-10-25"]],
      ["2026-11", ["2026-11-01"]],
    ] as const) {
      const flat = buildMonthMatrix(key, 1).flat().map((cell) => cell.date);
      expect(new Set(flat).size).toBe(flat.length);
      for (const date of special) {
        if (date.startsWith(key)) expect(flat).toContain(date);
      }
      expect(flat.filter((date) => date.startsWith(key))).toHaveLength(
        Number(getMonthRange(key).end.slice(8, 10)),
      );
    }
  });
});

describe("groupTasksByDueDate", () => {
  it("groups by valid due date and skips archived, undated and malformed rows", () => {
    const grouped = groupTasksByDueDate([
      { due_date: "2026-12-01", status: "todo" as const },
      { due_date: "2026-12-01", status: "done" as const },
      { due_date: "2026-12-01", status: "archived" as const },
      { due_date: null, status: "todo" as const },
      { due_date: "2026-12-02T10:00:00Z", status: "todo" as const },
      { due_date: "2026-12-03", status: "in_progress" as const },
    ]);
    expect(grouped.get("2026-12-01")).toHaveLength(2);
    expect(grouped.get("2026-12-03")).toHaveLength(1);
    expect(grouped.size).toBe(2);
  });
});

describe("habit start date (timezone-aware)", () => {
  it("maps the creation instant to the user's local date around DST", () => {
    // Budapest spring forward: 2026-03-28T23:30Z is 00:30 CET on 03-29 (+01:00).
    expect(getHabitStartDate("2026-03-28T23:30:00Z", "Europe/Budapest")).toBe("2026-03-29");
    // Autumn fall-back: 2026-10-24T22:30Z is 00:30 CEST on 10-25 (+02:00).
    expect(getHabitStartDate("2026-10-24T22:30:00Z", "Europe/Budapest")).toBe("2026-10-25");
    // After fall-back the offset is +01:00 so 23:30Z is already the next day.
    expect(getHabitStartDate("2026-10-25T23:30:00Z", "Europe/Budapest")).toBe("2026-10-26");
    expect(getHabitStartDate("2026-12-01T23:30:00Z", "America/Los_Angeles")).toBe("2026-12-01");
  });

  it("falls back to UTC for unknown zones and to the earliest date for bad instants", () => {
    expect(getHabitStartDate("2026-12-01T23:30:00Z", "Nope/Zone")).toBe("2026-12-01");
    expect(getHabitStartDate("not-a-date", "UTC")).toBe("0001-01-01");
  });
});

describe("getFixedDayHabitsForDate", () => {
  const monWedFri = habit({ id: "h1", days_of_week: [1, 3, 5] });
  const weekly = habit({ id: "h2", schedule_type: "weekly_target", days_of_week: null, target_per_week: 3 });
  const archived = habit({ id: "h3", archived_at: "2026-06-01T00:00:00Z" });

  it("lists only active fixed_days habits scheduled that weekday", () => {
    const keys = buildLogKeySet([]);
    const monday = getFixedDayHabitsForDate({
      habits: [monWedFri, weekly, archived],
      logKeys: keys,
      date: "2026-11-30",
      timeZone: "UTC",
    });
    expect(monday.map((entry) => entry.habit.id)).toEqual(["h1"]);
    expect(monday[0]).toMatchObject({ scheduled: true, done: false });

    const tuesday = getFixedDayHabitsForDate({
      habits: [monWedFri],
      logKeys: keys,
      date: "2026-12-01",
      timeZone: "UTC",
    });
    expect(tuesday).toEqual([]);
  });

  it("keeps an unscheduled-day check-in visible so it can be undone", () => {
    const keys = buildLogKeySet([{ habit_id: "h1", completed_date: "2026-12-01" }]);
    const result = getFixedDayHabitsForDate({
      habits: [monWedFri],
      logKeys: keys,
      date: "2026-12-01",
      timeZone: "UTC",
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ scheduled: false, done: true });
  });

  it("does not schedule a habit before the day it was created", () => {
    const young = habit({ id: "h4", days_of_week: [1], created_at: "2026-11-29T12:00:00Z" });
    const keys = buildLogKeySet([]);
    expect(
      getFixedDayHabitsForDate({ habits: [young], logKeys: keys, date: "2026-11-23", timeZone: "UTC" }),
    ).toEqual([]);
    expect(
      getFixedDayHabitsForDate({ habits: [young], logKeys: keys, date: "2026-11-30", timeZone: "UTC" }),
    ).toHaveLength(1);
  });
});

describe("getWeeklyTargetProgress", () => {
  const weekly = habit({ id: "w1", schedule_type: "weekly_target", days_of_week: null, target_per_week: 3 });
  const logs = [
    { habit_id: "w1", completed_date: "2026-11-29" }, // Sunday: previous week for Monday-start
    { habit_id: "w1", completed_date: "2026-11-30" },
    { habit_id: "w1", completed_date: "2026-12-02" },
    { habit_id: "other", completed_date: "2026-12-01" },
  ];

  it("counts the selected date's Monday-start week (Mon 11-30 .. Sun 12-06)", () => {
    const [progress] = getWeeklyTargetProgress({
      habits: [weekly],
      logs,
      date: "2026-12-03",
      weekStartsOn: 1,
    });
    expect(progress).toMatchObject({ completed: 2, target: 3, percent: 67, met: false });
    expect(progress?.range).toEqual({ start: "2026-11-30", end: "2026-12-06" });
  });

  it("counts the Sunday-start week (Sun 11-29 .. Sat 12-05) including the Sunday log", () => {
    const [progress] = getWeeklyTargetProgress({
      habits: [weekly],
      logs,
      date: "2026-12-03",
      weekStartsOn: 0,
    });
    expect(progress).toMatchObject({ completed: 3, target: 3, percent: 100, met: true });
    expect(progress?.range).toEqual({ start: "2026-11-29", end: "2026-12-05" });
  });

  it("skips archived and fixed_days habits and ignores duplicate dates", () => {
    const duplicate = [...logs, { habit_id: "w1", completed_date: "2026-12-02" }];
    const result = getWeeklyTargetProgress({
      habits: [weekly, habit({ id: "f1" }), habit({ ...weekly, id: "w2", archived_at: "2026-01-01T00:00:00Z" })],
      logs: duplicate,
      date: "2026-12-03",
      weekStartsOn: 1,
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.completed).toBe(2);
  });
});

describe("buildDaySummaries", () => {
  it("combines due tasks and fixed_days habit check-ins per date", () => {
    const habits = [habit({ id: "h1", days_of_week: [1, 3, 5] })];
    const keys = buildLogKeySet([{ habit_id: "h1", completed_date: "2026-11-30" }]);
    const summaries = buildDaySummaries({
      dates: ["2026-11-30", "2026-12-01", "2026-12-02"],
      tasks: [
        { due_date: "2026-11-30", status: "done" },
        { due_date: "2026-11-30", status: "todo" },
        { due_date: "2026-12-01", status: "archived" },
      ],
      habits,
      logKeys: keys,
      timeZone: "UTC",
    });
    expect(summaries.get("2026-11-30")).toEqual({
      date: "2026-11-30",
      tasksDue: 2,
      tasksOpen: 1,
      habitsScheduled: 1,
      habitsDone: 1,
    });
    expect(summaries.get("2026-12-01")).toMatchObject({ tasksDue: 0, habitsScheduled: 0 });
    expect(summaries.get("2026-12-02")).toMatchObject({ habitsScheduled: 1, habitsDone: 0 });
  });
});
