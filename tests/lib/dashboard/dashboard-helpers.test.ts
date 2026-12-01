import { describe, expect, it } from "vitest";

import {
  buildDashboardActiveProjects,
  buildDashboardGoalOverview,
  computeOverallHabitConsistency7d,
  isDashboardEmpty,
  selectDashboardTodayHabits,
  selectDashboardTodayTasks,
} from "@/lib/dashboard/dashboard-helpers";
import type { LocalDate } from "@/lib/domain/dates";
import {
  buildGoalProgressSummaries,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import type { HabitLogRecord, HabitRecord } from "@/lib/habits/habit-metrics";
import type { ProjectRecord, TaskRecord } from "@/lib/projects/project-helpers";

const TODAY: LocalDate = "2026-12-01"; // Tuesday (weekday 2)

function makeTask(overrides: Partial<TaskRecord> & { id: string }): TaskRecord {
  return {
    title: `Task ${overrides.id}`,
    status: "todo",
    priority: "medium",
    due_date: TODAY,
    completed_at: null,
    goal_id: null,
    project_id: null,
    milestone_label: null,
    created_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    ...overrides,
  };
}

function makeHabit(
  overrides: Partial<HabitRecord> & { id: string },
): HabitRecord {
  return {
    title: `Habit ${overrides.id}`,
    schedule_type: "fixed_days",
    days_of_week: [1, 2, 3, 4, 5],
    target_per_week: null,
    archived_at: null,
    created_at: "2026-11-01T08:00:00Z",
    updated_at: "2026-11-01T08:00:00Z",
    ...overrides,
  };
}

function makeLog(habitId: string, completedDate: LocalDate): HabitLogRecord {
  return {
    id: `${habitId}-${completedDate}`,
    habit_id: habitId,
    completed_date: completedDate,
  };
}

const AREA_HEALTH: LifeAreaRecord = {
  id: "area-health",
  name: "Health",
  color: "#16a34a",
  sort_order: 1,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const AREA_CAREER: LifeAreaRecord = {
  id: "area-career",
  name: "Career",
  color: "#2563eb",
  sort_order: 2,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const GOAL_RUN: GoalRecord = {
  id: "goal-run",
  life_area_id: AREA_HEALTH.id,
  title: "Run 10K",
  status: "active",
  target_date: "2027-03-01",
  progress_mode: "auto",
  manual_progress: null,
  created_at: "2026-11-02T00:00:00Z",
  updated_at: "2026-11-02T00:00:00Z",
};

const GOAL_SHIP: GoalRecord = {
  id: "goal-ship",
  life_area_id: AREA_CAREER.id,
  title: "Ship Prototype",
  status: "active",
  target_date: "2026-12-15",
  progress_mode: "auto",
  manual_progress: null,
  created_at: "2026-11-03T00:00:00Z",
  updated_at: "2026-11-03T00:00:00Z",
};

describe("selectDashboardTodayTasks", () => {
  it("separates overdue incomplete tasks from due-today tasks and excludes future, undated, and archived tasks", () => {
    const tasks: TaskRecord[] = [
      makeTask({
        id: "overdue-old",
        due_date: "2026-11-28",
        priority: "low",
        status: "todo",
      }),
      makeTask({
        id: "overdue-recent",
        due_date: "2026-11-30",
        priority: "high",
        status: "in_progress",
      }),
      makeTask({
        id: "overdue-already-done",
        due_date: "2026-11-29",
        status: "done",
        completed_at: "2026-11-29T18:00:00Z",
      }),
      makeTask({
        id: "today-todo",
        due_date: TODAY,
        priority: "medium",
        status: "todo",
      }),
      makeTask({
        id: "today-in-progress",
        due_date: TODAY,
        priority: "low",
        status: "in_progress",
      }),
      makeTask({
        id: "today-done",
        due_date: TODAY,
        status: "done",
        completed_at: "2026-12-01T09:00:00Z",
      }),
      makeTask({
        id: "today-archived",
        due_date: TODAY,
        status: "archived",
      }),
      makeTask({ id: "future", due_date: "2026-12-02", status: "todo" }),
      makeTask({ id: "undated", due_date: null, status: "todo" }),
    ];

    const result = selectDashboardTodayTasks(tasks, TODAY);

    expect(result.overdue.map((t) => t.id)).toEqual([
      "overdue-old",
      "overdue-recent",
    ]);
    expect(result.dueToday.map((t) => t.id)).toEqual([
      "today-in-progress",
      "today-todo",
      "today-done",
    ]);
    expect(result.overdueCount).toBe(2);
    expect(result.dueTodayIncompleteCount).toBe(2);
    expect(result.completedCount).toBe(1);
    expect(result.totalCount).toBe(5);
  });

  it("retains recently completed overdue tasks in the Today panel so the user can undo", () => {
    const tasks: TaskRecord[] = [
      makeTask({
        id: "overdue-just-checked",
        due_date: "2026-11-30",
        status: "done",
        completed_at: "2026-12-01T10:00:00Z",
      }),
      makeTask({
        id: "overdue-still-open",
        due_date: "2026-11-29",
        status: "todo",
      }),
    ];

    const result = selectDashboardTodayTasks(
      tasks,
      TODAY,
      new Set(["overdue-just-checked"]),
    );

    expect(result.overdue.map((t) => t.id)).toEqual([
      "overdue-still-open",
      "overdue-just-checked",
    ]);
    expect(result.overdueCount).toBe(1);
    expect(result.completedCount).toBe(1);
  });
});

describe("selectDashboardTodayHabits", () => {
  it("includes fixed_days scheduled for today and weekly_target habits, excluding unscheduled and archived habits", () => {
    // 2026-12-01 is Tuesday (weekday 2)
    const habits: HabitRecord[] = [
      makeHabit({
        id: "fixed-tue",
        title: "Morning Run",
        schedule_type: "fixed_days",
        days_of_week: [2, 4],
      }),
      makeHabit({
        id: "fixed-wed-only",
        title: "Wednesday Yoga",
        schedule_type: "fixed_days",
        days_of_week: [3],
      }),
      makeHabit({
        id: "weekly-3x",
        title: "Strength Training",
        schedule_type: "weekly_target",
        days_of_week: null,
        target_per_week: 3,
      }),
      makeHabit({
        id: "archived-daily",
        title: "Old Habit",
        schedule_type: "fixed_days",
        days_of_week: [0, 1, 2, 3, 4, 5, 6],
        archived_at: "2026-11-25T00:00:00Z",
      }),
    ];

    const logs: HabitLogRecord[] = [
      makeLog("fixed-tue", TODAY),
      makeLog("weekly-3x", "2026-11-30"),
    ];

    const result = selectDashboardTodayHabits({
      habits,
      habitLogs: logs,
      today: TODAY,
      weekStartsOn: 1,
    });

    // Incomplete weekly-3x comes before completed fixed-tue
    expect(result.items.map((item) => item.habit.id)).toEqual([
      "weekly-3x",
      "fixed-tue",
    ]);
    expect(result.totalCount).toBe(2);
    expect(result.completedTodayCount).toBe(1);
    expect(result.remainingCount).toBe(1);
    expect(result.activeHabitCount).toBe(3);

    const weeklyItem = result.items[0];
    expect(weeklyItem?.metrics.weeklyCompleted).toBe(1);
    expect(weeklyItem?.metrics.weeklyTarget).toBe(3);
  });
});

describe("computeOverallHabitConsistency7d", () => {
  it("averages 7-day consistency across active measurable habits and ignores unmeasurable/archived habits", () => {
    // Window for TODAY (2026-12-01, Tue) is 2026-11-25 (Wed) .. 2026-12-01 (Tue).
    // Fixed Tue-only habit has 1 scheduled day (today); if unlogged, today is pending -> percent is null (unmeasurable).
    const habits: HabitRecord[] = [
      makeHabit({
        id: "daily",
        title: "Hydrate",
        schedule_type: "fixed_days",
        days_of_week: [0, 1, 2, 3, 4, 5, 6],
      }),
      makeHabit({
        id: "weekly",
        title: "Read",
        schedule_type: "weekly_target",
        days_of_week: null,
        target_per_week: 4,
      }),
      makeHabit({
        id: "tue-only-pending",
        title: "Weekly Review",
        schedule_type: "fixed_days",
        days_of_week: [2],
      }),
      makeHabit({
        id: "archived",
        title: "Archived",
        archived_at: "2026-11-20T00:00:00Z",
      }),
    ];

    const logs: HabitLogRecord[] = [
      // daily: 3 of 6 past days logged (today pending) => 50%
      makeLog("daily", "2026-11-25"),
      makeLog("daily", "2026-11-27"),
      makeLog("daily", "2026-11-30"),
      // weekly: 4 of 4 target => 100%
      makeLog("weekly", "2026-11-26"),
      makeLog("weekly", "2026-11-28"),
      makeLog("weekly", "2026-11-29"),
      makeLog("weekly", TODAY),
    ];

    const result = computeOverallHabitConsistency7d({
      habits,
      habitLogs: logs,
      today: TODAY,
    });

    expect(result.activeHabitCount).toBe(3);
    expect(result.measurableHabitCount).toBe(2);
    expect(result.averagePercent).toBe(75); // avg(50, 100)
    expect(result.totalCompleted).toBe(7); // 3 + 4
    expect(result.totalPossible).toBe(10); // 6 + 4
    expect(
      result.perHabit.find((h) => h.habitId === "tue-only-pending")?.percent,
    ).toBeNull();
  });

  it("returns null averagePercent when no active habits exist", () => {
    const result = computeOverallHabitConsistency7d({
      habits: [],
      habitLogs: [],
      today: TODAY,
    });
    expect(result.averagePercent).toBeNull();
    expect(result.activeHabitCount).toBe(0);
    expect(result.measurableHabitCount).toBe(0);
  });
});

describe("buildDashboardGoalOverview & buildDashboardActiveProjects", () => {
  it("groups active goals by Life Area and reflects immediate task completion updates", () => {
    const project: ProjectRecord = {
      id: "proj-1",
      title: "Dashboard MVP",
      status: "active",
      target_date: "2026-12-10",
      goal_id: GOAL_SHIP.id,
      life_area_id: AREA_CAREER.id,
      created_at: "2026-11-10T00:00:00Z",
      updated_at: "2026-11-10T00:00:00Z",
    };

    const tasks: TaskRecord[] = [
      makeTask({ id: "t1", project_id: project.id, status: "done" }),
      makeTask({
        id: "t2",
        project_id: project.id,
        status: "todo",
        due_date: "2026-11-29",
      }),
      makeTask({ id: "t3", goal_id: GOAL_RUN.id, status: "done" }),
    ];

    const completedGoal: GoalRecord = {
      ...GOAL_RUN,
      id: "goal-done",
      title: "Completed Goal",
      status: "completed",
    };

    const summaries = buildGoalProgressSummaries({
      goals: [GOAL_RUN, GOAL_SHIP, completedGoal],
      projects: [project],
      tasks,
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: TODAY,
    });

    const goalOverview = buildDashboardGoalOverview({
      lifeAreas: [AREA_CAREER, AREA_HEALTH],
      goals: [GOAL_RUN, GOAL_SHIP, completedGoal],
      goalSummaries: summaries,
    });

    // Life areas sorted by sort_order: Health (1) before Career (2)
    expect(goalOverview.groups.map((g) => g.lifeArea.id)).toEqual([
      AREA_HEALTH.id,
      AREA_CAREER.id,
    ]);
    expect(goalOverview.activeGoalCount).toBe(2);
    expect(goalOverview.completedGoalCount).toBe(1);
    expect(goalOverview.groups[0]?.averagePercent).toBe(100);
    expect(goalOverview.groups[1]?.averagePercent).toBe(50);
    expect(goalOverview.averagePercent).toBe(75);

    const activeProjects = buildDashboardActiveProjects({
      projects: [
        project,
        { ...project, id: "proj-completed", status: "completed" },
      ],
      tasks,
      goals: [GOAL_RUN, GOAL_SHIP],
      lifeAreas: [AREA_HEALTH, AREA_CAREER],
      today: TODAY,
    });

    expect(activeProjects).toHaveLength(1);
    expect(activeProjects[0]?.stats.percent).toBe(50);
    expect(activeProjects[0]?.stats.doneCount).toBe(1);
    expect(activeProjects[0]?.stats.totalCount).toBe(2);
    expect(activeProjects[0]?.overdueTaskCount).toBe(1);
    expect(activeProjects[0]?.goalTitle).toBe("Ship Prototype");
    expect(activeProjects[0]?.lifeAreaName).toBe("Career");
  });
});

describe("isDashboardEmpty", () => {
  it("returns true when all collections are empty or only archived habits exist", () => {
    expect(
      isDashboardEmpty({
        lifeAreas: [],
        goals: [],
        projects: [],
        tasks: [],
        habits: [makeHabit({ id: "h-arch", archived_at: "2026-11-01T00:00:00Z" })],
      }),
    ).toBe(true);

    expect(
      isDashboardEmpty({
        lifeAreas: [AREA_HEALTH],
        goals: [],
        projects: [],
        tasks: [],
        habits: [],
      }),
    ).toBe(false);
  });
});
