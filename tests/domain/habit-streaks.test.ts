import { describe, expect, it } from "vitest";

import { getFixedDaysStreak, getSevenDayConsistency, getWeeklyTargetStreak } from "@/lib/domain/habit-streaks";

// 2026-11-23 is a Monday; 2026-11-27 a Friday; 2026-11-29 a Sunday.
const MON_WED_FRI = [1, 3, 5] as const;

describe("fixed_days streak", () => {
  it("keeps the streak through yesterday when today is scheduled but not logged yet (mid-day grace)", () => {
    const result = getFixedDaysStreak({
      daysOfWeek: MON_WED_FRI,
      logs: ["2026-11-23", "2026-11-25"],
      today: "2026-11-27", // Friday, not logged yet
    });
    expect(result).toEqual({ scheduleType: "fixed_days", streak: 2, todayScheduled: true, todayLogged: false });
  });

  it("skips unscheduled days, ignores off-schedule and future logs, and breaks on a missed scheduled day", () => {
    const logs = ["2026-11-18", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-27", "2026-12-02"];
    // Fri 27, Wed 25, Mon 23 logged; Fri 20 missed → streak 3. Tue 24 (unscheduled) and Dec 2 (future) ignored.
    expect(getFixedDaysStreak({ daysOfWeek: MON_WED_FRI, logs, today: "2026-11-29" }).streak).toBe(3);
  });
});

describe("weekly_target streak", () => {
  it("reports x/N for the current week and does not break on an unfinished week (Monday start)", () => {
    const result = getWeeklyTargetStreak({
      targetPerWeek: 2,
      // Week of Nov 9: 2 logs; week of Nov 16: 2 logs; week of Nov 23: 1 log so far.
      logs: ["2026-11-09", "2026-11-12", "2026-11-16", "2026-11-20", "2026-11-24"],
      today: "2026-11-26",
      weekStartsOn: 1,
    });
    expect(result.currentWeek).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect([result.currentWeekCount, result.target, result.currentWeekMet]).toEqual([1, 2, false]);
    expect([result.completedPastWeeks, result.streak]).toEqual([2, 2]);
  });

  it("groups the same logs differently for Sunday-start weeks", () => {
    // Sun Nov 22 + Sat Nov 28 share a Sunday-start week, but sit in two Monday-start weeks.
    const logs = ["2026-11-22", "2026-11-28"];
    const sunday = getWeeklyTargetStreak({ targetPerWeek: 2, logs, today: "2026-11-29", weekStartsOn: 0 });
    const monday = getWeeklyTargetStreak({ targetPerWeek: 2, logs, today: "2026-11-29", weekStartsOn: 1 });
    expect([sunday.currentWeekCount, sunday.completedPastWeeks]).toEqual([0, 1]);
    expect([monday.currentWeekCount, monday.completedPastWeeks]).toEqual([1, 0]);
  });
});

describe("7-day consistency", () => {
  it("counts scheduled days only and leaves a pending today out of the denominator", () => {
    // Window Nov 21–27: scheduled Mon 23, Wed 25, Fri 27 (today, pending).
    const result = getSevenDayConsistency({ scheduleType: "fixed_days", daysOfWeek: MON_WED_FRI }, ["2026-11-23"], "2026-11-27");
    expect(result).toEqual({ percent: 50, completed: 1, possible: 2 });
  });

  it("caps weekly_target consistency at 100%", () => {
    const logs = ["2026-11-23", "2026-11-24", "2026-11-25"];
    const result = getSevenDayConsistency({ scheduleType: "weekly_target", targetPerWeek: 2 }, logs, "2026-11-25");
    expect(result).toEqual({ percent: 100, completed: 3, possible: 2 });
  });
});
