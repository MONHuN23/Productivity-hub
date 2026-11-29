import { describe, expect, it } from "vitest";

import {
  buildGoalProgressSummaries,
  formatLocalDateDisplay,
  resolveEffectiveGoalPercent,
  type GoalRecord,
} from "@/lib/goals/progress-summary";

const AREA_ID = "00000000-0000-0000-0000-000000000001";

function makeGoal(overrides: Partial<GoalRecord> & { id: string }): GoalRecord {
  return {
    id: overrides.id,
    life_area_id: AREA_ID,
    title: overrides.title ?? "Sample Goal",
    status: overrides.status ?? "active",
    target_date: overrides.target_date ?? null,
    progress_mode: overrides.progress_mode ?? "auto",
    manual_progress: overrides.manual_progress ?? null,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  };
}

describe("buildGoalProgressSummaries", () => {
  it("computes auto progress from direct tasks + linked projects without double-counting project tasks", () => {
    const goal = makeGoal({ id: "g1", progress_mode: "auto" });
    const summaries = buildGoalProgressSummaries({
      goals: [goal],
      projects: [
        { id: "p1", goal_id: "g1", status: "active" },
        { id: "p2", goal_id: "g1", status: "archived" },
      ],
      tasks: [
        // Direct task (done = 100)
        { id: "t1", goal_id: "g1", project_id: null, status: "done" },
        // Direct task (todo = 0)
        { id: "t2", goal_id: "g1", project_id: null, status: "todo" },
        // Archived direct task (ignored)
        { id: "t3", goal_id: "g1", project_id: null, status: "archived" },
        // Task linked to BOTH goal and project p1 -> counts only through p1 (1/2 = 50)
        { id: "t4", goal_id: "g1", project_id: "p1", status: "done" },
        // Task linked only to p1
        { id: "t5", goal_id: null, project_id: "p1", status: "in_progress" },
      ],
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: "2026-11-29",
    });

    const summary = summaries["g1"];
    expect(summary).toBeDefined();
    // Average of [100 (t1), 0 (t2), 50 (p1)] = 50%
    expect(summary?.percent).toBe(50);
    expect(summary?.autoPercent).toBe(50);
    expect(summary?.directTasksDone).toBe(1);
    expect(summary?.directTasksTotal).toBe(2);
    expect(summary?.projectsTotal).toBe(1);
    expect(summary?.projectsCompleted).toBe(0);
    expect(summary?.linkedHabitsCount).toBe(0);
    expect(summary?.habitConsistency7d).toBeNull();
  });

  it("honors manual progress override while preserving autoPercent for mode toggles", () => {
    const goal = makeGoal({
      id: "g-manual",
      progress_mode: "manual",
      manual_progress: 80,
    });
    const summaries = buildGoalProgressSummaries({
      goals: [goal],
      projects: [],
      tasks: [
        { id: "t1", goal_id: "g-manual", project_id: null, status: "done" },
        { id: "t2", goal_id: "g-manual", project_id: null, status: "todo" },
        { id: "t3", goal_id: "g-manual", project_id: null, status: "todo" },
        { id: "t4", goal_id: "g-manual", project_id: null, status: "todo" },
      ],
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: "2026-11-29",
    });

    const summary = summaries["g-manual"];
    expect(summary?.percent).toBe(80);
    expect(summary?.autoPercent).toBe(25);

    expect(
      resolveEffectiveGoalPercent(
        { progress_mode: "auto", manual_progress: 80 },
        summary,
      ),
    ).toBe(25);
    expect(
      resolveEffectiveGoalPercent(
        { progress_mode: "manual", manual_progress: 64 },
        summary,
      ),
    ).toBe(64);
  });

  it("computes 7-day habit consistency across active linked habits only", () => {
    const goal = makeGoal({ id: "g-habits" });
    // 2026-11-29 is Sunday (weekday 0). Window: 2026-11-23 (Mon) .. 2026-11-29 (Sun).
    const summaries = buildGoalProgressSummaries({
      goals: [goal],
      projects: [],
      tasks: [],
      habits: [
        {
          id: "h1",
          schedule_type: "weekly_target",
          days_of_week: null,
          target_per_week: 4,
          archived_at: null,
        },
        {
          id: "h2",
          schedule_type: "fixed_days",
          days_of_week: [1, 3, 5], // Mon, Wed, Fri -> 3 scheduled days in window
          target_per_week: null,
          archived_at: null,
        },
        {
          id: "h3",
          schedule_type: "weekly_target",
          days_of_week: null,
          target_per_week: 7,
          archived_at: "2026-11-01T00:00:00Z", // archived -> ignored
        },
      ],
      habitGoals: [
        { habit_id: "h1", goal_id: "g-habits" },
        { habit_id: "h2", goal_id: "g-habits" },
        { habit_id: "h3", goal_id: "g-habits" },
      ],
      habitLogs: [
        // h1: 2 / 4 = 50%
        { habit_id: "h1", completed_date: "2026-11-24" },
        { habit_id: "h1", completed_date: "2026-11-27" },
        // h2: Mon + Wed + Fri = 3 / 3 = 100%
        { habit_id: "h2", completed_date: "2026-11-23" },
        { habit_id: "h2", completed_date: "2026-11-25" },
        { habit_id: "h2", completed_date: "2026-11-27" },
      ],
      today: "2026-11-29",
    });

    const summary = summaries["g-habits"];
    expect(summary?.percent).toBe(0); // no tasks/projects
    expect(summary?.linkedHabitsCount).toBe(2); // h3 excluded
    // Average of 50% and 100% = 75%
    expect(summary?.habitConsistency7d).toBe(75);
  });
});

describe("formatLocalDateDisplay", () => {
  it("formats calendar dates stably using UTC so host timezone cannot shift the day", () => {
    expect(formatLocalDateDisplay("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatLocalDateDisplay("2026-12-31")).toBe("Dec 31, 2026");
  });
});
