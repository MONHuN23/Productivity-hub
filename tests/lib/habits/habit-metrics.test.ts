import { describe, expect, it } from "vitest";

import {
  computeHabitMetrics,
  formatHabitSchedule,
  formatLongLocalDate,
  normalizeHabitRecord,
} from "@/lib/habits/habit-metrics";

describe("computeHabitMetrics", () => {
  it("computes fixed_days streak, mid-day grace, weekly counter, and live toggle update", () => {
    // 2026-11-29 is Sunday; 2026-11-27 is Friday; 2026-11-25 is Wednesday; 2026-11-23 is Monday
    const habit = {
      schedule_type: "fixed_days" as const,
      days_of_week: [1, 3, 5] as const, // Mon, Wed, Fri
      target_per_week: null,
    };

    // Today is Wednesday 2026-11-25 (scheduled), not logged yet -> mid-day grace keeps Mon's streak alive!
    const beforeCheckIn = computeHabitMetrics({
      habit,
      logDates: ["2026-11-20", "2026-11-23"], // Fri + Mon
      today: "2026-11-25",
      weekStartsOn: 1, // Mon 2026-11-23 .. Sun 2026-11-29
    });

    expect(beforeCheckIn.isScheduledToday).toBe(true);
    expect(beforeCheckIn.isCompletedToday).toBe(false);
    expect(beforeCheckIn.currentStreak).toBe(2);
    expect(beforeCheckIn.streakLabel).toBe("2 day streak");
    expect(beforeCheckIn.weeklyCompleted).toBe(1);
    expect(beforeCheckIn.weeklyTarget).toBe(3);
    expect(beforeCheckIn.weeklyMet).toBe(false);
    expect(beforeCheckIn.scheduleSummary).toBe("Mon, Wed, Fri");

    // Toggle today (2026-11-25) ON -> streak jumps to 3, weekly counter becomes 2/3
    const afterCheckIn = computeHabitMetrics({
      habit,
      logDates: ["2026-11-20", "2026-11-23", "2026-11-25"],
      today: "2026-11-25",
      weekStartsOn: 1,
    });

    expect(afterCheckIn.isCompletedToday).toBe(true);
    expect(afterCheckIn.currentStreak).toBe(3);
    expect(afterCheckIn.streakLabel).toBe("3 day streak");
    expect(afterCheckIn.weeklyCompleted).toBe(2);
    expect(afterCheckIn.weeklyTarget).toBe(3);
    expect(afterCheckIn.weeklyPercent).toBe(67);
    expect(afterCheckIn.consistency7d.percent).toBe(100);
  });

  it("marks unscheduled days as rest days for fixed_days and ignores rest-day logs in scheduled weekly count", () => {
    const habit = {
      schedule_type: "fixed_days" as const,
      days_of_week: [1, 3, 5] as const,
      target_per_week: null,
    };

    // 2026-11-24 is Tuesday (rest day), logged anyway
    const metrics = computeHabitMetrics({
      habit,
      logDates: ["2026-11-23", "2026-11-24"], // Mon (scheduled) + Tue (rest day)
      today: "2026-11-24",
      weekStartsOn: 1,
    });

    expect(metrics.isScheduledToday).toBe(false);
    expect(metrics.isCompletedToday).toBe(true);
    expect(metrics.currentStreak).toBe(1);
    expect(metrics.weeklyCompleted).toBe(1);
    expect(metrics.weeklyTarget).toBe(3);
  });

  it("respects weekStartsOn (0 = Sunday vs 1 = Monday) for weekly_target habits", () => {
    const habit = {
      schedule_type: "weekly_target" as const,
      days_of_week: null,
      target_per_week: 3,
    };

    // 2026-11-29 is Sunday.
    // Under Monday-start (1): week is Mon 2026-11-23 .. Sun 2026-11-29 -> logs on Nov 24, 26, 29 are ALL in current week (3/3 met!).
    // Under Sunday-start (0): week is Sun 2026-11-29 .. Sat 2026-12-05 -> Nov 24, 26 belong to LAST week (2/3 missed), and Nov 29 is 1/3 in current week!
    const logs = ["2026-11-24", "2026-11-26", "2026-11-29"];

    const mondayStart = computeHabitMetrics({
      habit,
      logDates: logs,
      today: "2026-11-29",
      weekStartsOn: 1,
    });
    expect(mondayStart.weekRange).toEqual({
      start: "2026-11-23",
      end: "2026-11-29",
    });
    expect(mondayStart.weeklyCompleted).toBe(3);
    expect(mondayStart.weeklyTarget).toBe(3);
    expect(mondayStart.weeklyMet).toBe(true);
    expect(mondayStart.currentStreak).toBe(1);
    expect(mondayStart.streakUnit).toBe("week");
    expect(mondayStart.streakLabel).toBe("1 week streak");

    const sundayStart = computeHabitMetrics({
      habit,
      logDates: logs,
      today: "2026-11-29",
      weekStartsOn: 0,
    });
    expect(sundayStart.weekRange).toEqual({
      start: "2026-11-29",
      end: "2026-12-05",
    });
    expect(sundayStart.weeklyCompleted).toBe(1);
    expect(sundayStart.weeklyTarget).toBe(3);
    expect(sundayStart.weeklyMet).toBe(false);
    expect(sundayStart.currentStreak).toBe(0);
    expect(sundayStart.streakLabel).toBe("0 week streak");
  });
});

describe("formatHabitSchedule, normalizeHabitRecord & formatLongLocalDate", () => {
  it("formats schedule summaries cleanly including presets and weekStartsOn ordering", () => {
    expect(
      formatHabitSchedule(
        {
          schedule_type: "fixed_days",
          days_of_week: [0, 1, 2, 3, 4, 5, 6],
          target_per_week: null,
        },
        1,
      ),
    ).toBe("Every day");

    expect(
      formatHabitSchedule(
        {
          schedule_type: "fixed_days",
          days_of_week: [1, 2, 3, 4, 5],
          target_per_week: null,
        },
        1,
      ),
    ).toBe("Weekdays");

    expect(
      formatHabitSchedule(
        {
          schedule_type: "fixed_days",
          days_of_week: [0, 6],
          target_per_week: null,
        },
        1,
      ),
    ).toBe("Weekends");

    expect(
      formatHabitSchedule(
        {
          schedule_type: "fixed_days",
          days_of_week: [0, 2, 4],
          target_per_week: null,
        },
        1,
      ),
    ).toBe("Tue, Thu, Sun");

    expect(
      formatHabitSchedule(
        {
          schedule_type: "fixed_days",
          days_of_week: [0, 2, 4],
          target_per_week: null,
        },
        0,
      ),
    ).toBe("Sun, Tue, Thu");

    expect(
      formatHabitSchedule(
        {
          schedule_type: "weekly_target",
          days_of_week: null,
          target_per_week: 4,
        },
        1,
      ),
    ).toBe("4x / week");
  });

  it("normalizes raw DB rows cleanly for both schedule types", () => {
    const fixed = normalizeHabitRecord({
      id: "h1",
      title: "Walk",
      schedule_type: "fixed_days",
      days_of_week: [5, 1, 5],
      target_per_week: 3, // should be cleared for fixed_days
      archived_at: null,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    });
    expect(fixed.days_of_week).toEqual([1, 5]);
    expect(fixed.target_per_week).toBeNull();

    const weekly = normalizeHabitRecord({
      id: "h2",
      title: "Run",
      schedule_type: "weekly_target",
      days_of_week: [1, 3], // should be cleared for weekly_target
      target_per_week: 3,
      archived_at: null,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    });
    expect(weekly.days_of_week).toBeNull();
    expect(weekly.target_per_week).toBe(3);
  });

  it("formats YYYY-MM-DD dates in UTC without host timezone drift", () => {
    expect(formatLongLocalDate("2026-11-29")).toBe("Sunday, November 29, 2026");
  });
});
