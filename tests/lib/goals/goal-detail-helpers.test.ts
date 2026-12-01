import { describe, expect, it } from "vitest";

import {
  buildGoalDetailSnapshot,
  computeLinkedHabitMetrics,
  computeProjectTaskRollup,
  detectGoalMove,
  partitionGoalHabits,
  partitionGoalProjects,
  partitionGoalTasks,
} from "@/lib/goals/goal-detail-helpers";
import type { GoalRecord } from "@/lib/goals/progress-summary";
import type {
  HabitGoalRecord,
  HabitLogRecord,
  HabitRecord,
} from "@/lib/habits/habit-metrics";
import type { ProjectRecord, TaskRecord } from "@/lib/projects/project-helpers";

const AREA_ID = "00000000-0000-4000-8000-000000000001";
const GOAL_A = "11111111-1111-4111-8111-111111111111";
const GOAL_B = "22222222-2222-4222-8222-222222222222";
const GOAL_C = "33333333-3333-4333-8333-333333333333";
const GOAL_UNKNOWN = "99999999-9999-4999-8999-999999999999";

function makeGoal(
  overrides: Partial<GoalRecord> & { id: string },
): GoalRecord {
  return {
    id: overrides.id,
    life_area_id: overrides.life_area_id ?? AREA_ID,
    title: overrides.title ?? `Goal ${overrides.id.slice(0, 4)}`,
    status: overrides.status ?? "active",
    target_date: overrides.target_date ?? null,
    progress_mode: overrides.progress_mode ?? "auto",
    manual_progress: overrides.manual_progress ?? null,
    created_at: overrides.created_at ?? "2026-11-01T00:00:00Z",
    updated_at: overrides.updated_at ?? "2026-11-01T00:00:00Z",
  };
}

function makeProject(
  overrides: Partial<ProjectRecord> & { id: string },
): ProjectRecord {
  return {
    id: overrides.id,
    title: overrides.title ?? `Project ${overrides.id}`,
    status: overrides.status ?? "active",
    target_date: overrides.target_date ?? null,
    goal_id: overrides.goal_id ?? null,
    life_area_id: overrides.life_area_id ?? null,
    created_at: overrides.created_at ?? "2026-11-01T00:00:00Z",
    updated_at: overrides.updated_at ?? "2026-11-01T00:00:00Z",
  };
}

function makeTask(
  overrides: Partial<TaskRecord> & { id: string },
): TaskRecord {
  return {
    id: overrides.id,
    title: overrides.title ?? `Task ${overrides.id}`,
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "medium",
    due_date: overrides.due_date ?? null,
    completed_at: overrides.completed_at ?? null,
    goal_id: overrides.goal_id ?? null,
    project_id: overrides.project_id ?? null,
    milestone_label: overrides.milestone_label ?? null,
    created_at: overrides.created_at ?? "2026-11-01T00:00:00Z",
    updated_at: overrides.updated_at ?? "2026-11-01T00:00:00Z",
  };
}

function makeHabit(
  overrides: Partial<HabitRecord> & { id: string },
): HabitRecord {
  const scheduleType = overrides.schedule_type ?? "fixed_days";
  return {
    id: overrides.id,
    title: overrides.title ?? `Habit ${overrides.id}`,
    schedule_type: scheduleType,
    days_of_week:
      overrides.days_of_week !== undefined
        ? overrides.days_of_week
        : scheduleType === "fixed_days"
          ? [1, 3, 5]
          : null,
    target_per_week:
      overrides.target_per_week !== undefined
        ? overrides.target_per_week
        : scheduleType === "weekly_target"
          ? 3
          : null,
    archived_at: overrides.archived_at ?? null,
    created_at: overrides.created_at ?? "2026-11-01T00:00:00Z",
    updated_at: overrides.updated_at ?? "2026-11-01T00:00:00Z",
  };
}

describe("detectGoalMove", () => {
  const goalsById = new Map<string, GoalRecord>([
    [GOAL_A, makeGoal({ id: GOAL_A, title: "Launch Beta" })],
    [GOAL_B, makeGoal({ id: GOAL_B, title: "Run Marathon" })],
  ]);

  it("reports no move when item is unlinked or already linked to target goal", () => {
    expect(detectGoalMove(null, GOAL_A, goalsById)).toEqual({
      willMove: false,
      fromGoalId: null,
      fromGoalTitle: null,
    });

    expect(detectGoalMove(GOAL_A, GOAL_A, goalsById)).toEqual({
      willMove: false,
      fromGoalId: null,
      fromGoalTitle: null,
    });
  });

  it("reports move with known source goal title", () => {
    expect(detectGoalMove(GOAL_B, GOAL_A, goalsById)).toEqual({
      willMove: true,
      fromGoalId: GOAL_B,
      fromGoalTitle: "Run Marathon",
    });
  });

  it("reports move with null title when source goal is not in goalsById", () => {
    expect(detectGoalMove(GOAL_UNKNOWN, GOAL_A, goalsById)).toEqual({
      willMove: true,
      fromGoalId: GOAL_UNKNOWN,
      fromGoalTitle: null,
    });
  });
});

describe("partitionGoalProjects", () => {
  const goalsById = new Map<string, GoalRecord>([
    [GOAL_A, makeGoal({ id: GOAL_A, title: "Launch Beta" })],
    [GOAL_B, makeGoal({ id: GOAL_B, title: "Run Marathon" })],
  ]);

  it("partitions linked vs linkable projects, retains archived linked IDs, and orders unlinked before other-goal", () => {
    const projects: ProjectRecord[] = [
      makeProject({
        id: "p-linked-archived",
        goal_id: GOAL_A,
        status: "archived",
        created_at: "2026-11-01T00:00:00Z",
      }),
      makeProject({
        id: "p-linked-completed",
        goal_id: GOAL_A,
        status: "completed",
        created_at: "2026-11-02T00:00:00Z",
      }),
      makeProject({
        id: "p-linked-active",
        goal_id: GOAL_A,
        status: "active",
        target_date: "2026-12-10",
        created_at: "2026-11-03T00:00:00Z",
      }),
      makeProject({
        id: "p-unlinked-archived",
        goal_id: null,
        status: "archived",
      }),
      makeProject({
        id: "p-other-archived",
        goal_id: GOAL_B,
        status: "archived",
      }),
      makeProject({
        id: "p-other-known",
        goal_id: GOAL_B,
        status: "active",
        target_date: "2026-12-01",
      }),
      makeProject({
        id: "p-other-unknown",
        goal_id: GOAL_UNKNOWN,
        status: "completed",
      }),
      makeProject({
        id: "p-unlinked-later",
        goal_id: null,
        status: "active",
        target_date: "2026-12-20",
      }),
      makeProject({
        id: "p-unlinked-earlier",
        goal_id: null,
        status: "active",
        target_date: "2026-12-05",
      }),
    ];

    const result = partitionGoalProjects({
      goalId: GOAL_A,
      projects,
      goalsById,
    });

    // Linked sorted: active -> completed -> archived
    expect(result.linkedProjects.map((p) => p.id)).toEqual([
      "p-linked-active",
      "p-linked-completed",
      "p-linked-archived",
    ]);

    // Archived linked project MUST remain in linkedProjectIds for double-count guard
    expect(result.linkedProjectIds.has("p-linked-active")).toBe(true);
    expect(result.linkedProjectIds.has("p-linked-completed")).toBe(true);
    expect(result.linkedProjectIds.has("p-linked-archived")).toBe(true);
    expect(result.linkedProjectIds.size).toBe(3);

    // Linkable excludes archived projects and GOAL_A projects; unlinked first (sorted), then other-goal (sorted)
    expect(result.linkableProjects.map((opt) => opt.project.id)).toEqual([
      "p-unlinked-earlier",
      "p-unlinked-later",
      "p-other-known",
      "p-other-unknown",
    ]);

    expect(result.linkableProjects[0]).toMatchObject({
      currentGoalId: null,
      currentGoalTitle: null,
      willMoveFromOtherGoal: false,
    });
    expect(result.linkableProjects[2]).toMatchObject({
      currentGoalId: GOAL_B,
      currentGoalTitle: "Run Marathon",
      willMoveFromOtherGoal: true,
    });
    expect(result.linkableProjects[3]).toMatchObject({
      currentGoalId: GOAL_UNKNOWN,
      currentGoalTitle: null,
      willMoveFromOtherGoal: true,
    });
  });
});

describe("partitionGoalTasks", () => {
  const goalsById = new Map<string, GoalRecord>([
    [GOAL_A, makeGoal({ id: GOAL_A, title: "Launch Beta" })],
    [GOAL_B, makeGoal({ id: GOAL_B, title: "Run Marathon" })],
  ]);

  it("applies the double-count guard for active AND archived linked projects, allows unrelated project tasks, and orders linkable tasks", () => {
    const linkedProjectIds = new Set<string>([
      "p-active-linked",
      "p-archived-linked",
    ]);

    const tasks: TaskRecord[] = [
      // Standalone task directly linked to GOAL_A
      makeTask({
        id: "t-direct-todo",
        goal_id: GOAL_A,
        project_id: null,
        status: "todo",
        due_date: "2026-12-08",
      }),
      // Direct task on GOAL_A that belongs to an UNRELATED project (counts as direct per goal-progress.ts)
      makeTask({
        id: "t-direct-unrelated-proj",
        goal_id: GOAL_A,
        project_id: "p-unrelated",
        status: "in_progress",
        due_date: "2026-12-05",
      }),
      // Archived direct task on GOAL_A (kept in linkedStandaloneTasks, sorted last)
      makeTask({
        id: "t-direct-archived",
        goal_id: GOAL_A,
        project_id: null,
        status: "archived",
      }),
      // Double-linked task in ACTIVE linked project -> excluded from BOTH lists
      makeTask({
        id: "t-in-active-linked-proj",
        goal_id: GOAL_A,
        project_id: "p-active-linked",
        status: "done",
      }),
      // Double-linked task in ARCHIVED linked project -> excluded from BOTH lists
      makeTask({
        id: "t-in-archived-linked-proj",
        goal_id: GOAL_A,
        project_id: "p-archived-linked",
        status: "todo",
      }),
      // Unlinked task inside ACTIVE linked project -> excluded from linkableTasks
      makeTask({
        id: "t-unlinked-in-active-linked-proj",
        goal_id: null,
        project_id: "p-active-linked",
        status: "todo",
      }),
      // Other-goal task inside ARCHIVED linked project -> excluded from linkableTasks
      makeTask({
        id: "t-other-in-archived-linked-proj",
        goal_id: GOAL_B,
        project_id: "p-archived-linked",
        status: "todo",
      }),
      // Archived unlinked task -> excluded from linkableTasks
      makeTask({
        id: "t-unlinked-archived",
        goal_id: null,
        project_id: null,
        status: "archived",
      }),
      // Linkable unlinked standalone task (lower priority / later)
      makeTask({
        id: "t-unlinked-2",
        goal_id: null,
        project_id: null,
        status: "todo",
        priority: "low",
        due_date: "2026-12-15",
      }),
      // Linkable unlinked task in unrelated project (earlier due date)
      makeTask({
        id: "t-unlinked-1",
        goal_id: null,
        project_id: "p-unrelated",
        status: "in_progress",
        priority: "high",
        due_date: "2026-12-02",
      }),
      // Linkable task on GOAL_B
      makeTask({
        id: "t-other-goal",
        goal_id: GOAL_B,
        project_id: null,
        status: "todo",
        due_date: "2026-12-01",
      }),
      // Linkable task on unknown goal in unrelated project
      makeTask({
        id: "t-unknown-goal",
        goal_id: GOAL_UNKNOWN,
        project_id: "p-unrelated",
        status: "done",
      }),
    ];

    const result = partitionGoalTasks({
      goalId: GOAL_A,
      tasks,
      linkedProjectIds,
      goalsById,
    });

    expect(result.linkedStandaloneTasks.map((t) => t.id)).toEqual([
      "t-direct-unrelated-proj",
      "t-direct-todo",
      "t-direct-archived",
    ]);

    expect(result.linkableTasks.map((opt) => opt.task.id)).toEqual([
      "t-unlinked-1",
      "t-unlinked-2",
      "t-other-goal",
      "t-unknown-goal",
    ]);

    expect(result.linkableTasks[0]).toMatchObject({
      currentGoalId: null,
      currentGoalTitle: null,
      willMoveFromOtherGoal: false,
    });
    expect(result.linkableTasks[2]).toMatchObject({
      currentGoalId: GOAL_B,
      currentGoalTitle: "Run Marathon",
      willMoveFromOtherGoal: true,
    });
    expect(result.linkableTasks[3]).toMatchObject({
      currentGoalId: GOAL_UNKNOWN,
      currentGoalTitle: null,
      willMoveFromOtherGoal: true,
    });
  });
});

describe("computeProjectTaskRollup", () => {
  it("counts non-archived tasks across active and completed linked projects while excluding archived projects and archived tasks", () => {
    const linkedProjects: ProjectRecord[] = [
      makeProject({ id: "p-active", goal_id: GOAL_A, status: "active" }),
      makeProject({ id: "p-completed", goal_id: GOAL_A, status: "completed" }),
      makeProject({ id: "p-empty", goal_id: GOAL_A, status: "active" }),
      makeProject({
        id: "p-only-archived-tasks",
        goal_id: GOAL_A,
        status: "active",
      }),
      makeProject({ id: "p-archived", goal_id: GOAL_A, status: "archived" }),
    ];

    const tasks: TaskRecord[] = [
      // Active linked project: 1 done, 1 todo, 1 archived (excluded)
      makeTask({ id: "t1", project_id: "p-active", status: "done" }),
      makeTask({ id: "t2", project_id: "p-active", status: "todo" }),
      makeTask({ id: "t3", project_id: "p-active", status: "archived" }),
      // Completed linked project: 2 done
      makeTask({ id: "t4", project_id: "p-completed", status: "done" }),
      makeTask({ id: "t5", project_id: "p-completed", status: "done" }),
      // Only archived task -> should NOT increment projectCount
      makeTask({
        id: "t6",
        project_id: "p-only-archived-tasks",
        status: "archived",
      }),
      // Archived project -> excluded completely
      makeTask({ id: "t7", project_id: "p-archived", status: "done" }),
      makeTask({ id: "t8", project_id: "p-archived", status: "todo" }),
      // Standalone & unrelated project tasks -> excluded
      makeTask({ id: "t9", project_id: null, status: "done" }),
      makeTask({ id: "t10", project_id: "p-unrelated", status: "done" }),
    ];

    expect(computeProjectTaskRollup(linkedProjects, tasks)).toEqual({
      totalCount: 4,
      doneCount: 3,
      projectCount: 2,
    });
  });

  it("returns zeros when no non-archived linked projects have non-archived tasks", () => {
    expect(computeProjectTaskRollup([], [])).toEqual({
      totalCount: 0,
      doneCount: 0,
      projectCount: 0,
    });
  });
});

describe("partitionGoalHabits", () => {
  it("sorts active linked habits before archived, excludes archived unlinked habits, deduplicates goal links, and counts other goals", () => {
    const habits: HabitRecord[] = [
      makeHabit({
        id: "h-linked-archived-late",
        title: "Old Stretch",
        archived_at: "2026-11-10T00:00:00Z",
        created_at: "2026-10-05T00:00:00Z",
      }),
      makeHabit({
        id: "h-linked-active-2",
        title: "Evening Review",
        archived_at: null,
        created_at: "2026-11-05T00:00:00Z",
      }),
      makeHabit({
        id: "h-linked-active-1",
        title: "Morning Run",
        archived_at: null,
        created_at: "2026-11-01T00:00:00Z",
      }),
      makeHabit({
        id: "h-linked-archived-early",
        title: "Archived Walk",
        archived_at: "2026-11-09T00:00:00Z",
        created_at: "2026-10-01T00:00:00Z",
      }),
      makeHabit({
        id: "h-unlinked-archived",
        title: "Retired Habit",
        archived_at: "2026-11-08T00:00:00Z",
      }),
      makeHabit({
        id: "h-linkable-b",
        title: "meditate",
        archived_at: null,
        created_at: "2026-11-03T00:00:00Z",
      }),
      makeHabit({
        id: "h-linkable-a-later",
        title: "Alpha",
        archived_at: null,
        created_at: "2026-11-04T00:00:00Z",
      }),
      makeHabit({
        id: "h-linkable-a-earlier",
        title: "alpha",
        archived_at: null,
        created_at: "2026-11-02T00:00:00Z",
      }),
    ];

    const habitGoals: HabitGoalRecord[] = [
      { habit_id: "h-linked-active-1", goal_id: GOAL_A },
      { habit_id: "h-linked-active-1", goal_id: GOAL_B },
      // Duplicate link should be deduplicated while preserving insertion order
      { habit_id: "h-linked-active-1", goal_id: GOAL_A },
      { habit_id: "h-linked-active-2", goal_id: GOAL_A },
      { habit_id: "h-linked-archived-late", goal_id: GOAL_A },
      { habit_id: "h-linked-archived-early", goal_id: GOAL_A },
      // Linkable habit linked to two OTHER goals (plus a duplicate)
      { habit_id: "h-linkable-b", goal_id: GOAL_B },
      { habit_id: "h-linkable-b", goal_id: GOAL_C },
      { habit_id: "h-linkable-b", goal_id: GOAL_B },
      // Archived unlinked habit linked to another goal
      { habit_id: "h-unlinked-archived", goal_id: GOAL_B },
    ];

    const result = partitionGoalHabits({
      goalId: GOAL_A,
      habits,
      habitGoals,
    });

    expect(result.linkedHabits.map((h) => h.id)).toEqual([
      "h-linked-active-1",
      "h-linked-active-2",
      "h-linked-archived-early",
      "h-linked-archived-late",
    ]);

    expect(result.linkableHabits.map((opt) => opt.habit.id)).toEqual([
      "h-linkable-a-earlier",
      "h-linkable-a-later",
      "h-linkable-b",
    ]);

    expect(result.linkableHabits).toEqual([
      expect.objectContaining({
        habit: expect.objectContaining({ id: "h-linkable-a-earlier" }),
        otherLinkedGoalCount: 0,
      }),
      expect.objectContaining({
        habit: expect.objectContaining({ id: "h-linkable-a-later" }),
        otherLinkedGoalCount: 0,
      }),
      expect.objectContaining({
        habit: expect.objectContaining({ id: "h-linkable-b" }),
        otherLinkedGoalCount: 2,
      }),
    ]);

    expect(result.linkedGoalIdsByHabitId).toEqual({
      "h-linked-active-1": [GOAL_A, GOAL_B],
      "h-linked-active-2": [GOAL_A],
      "h-linked-archived-late": [GOAL_A],
      "h-linked-archived-early": [GOAL_A],
      "h-linkable-b": [GOAL_B, GOAL_C],
      "h-unlinked-archived": [GOAL_B],
    });
  });
});

describe("computeLinkedHabitMetrics", () => {
  it("computes live metrics for each linked habit including habits with no logs", () => {
    // 2026-11-29 is Sunday (weekday 0). Mon-Sun week is 2026-11-23..2026-11-29.
    const hFixed = makeHabit({
      id: "h-fixed",
      schedule_type: "fixed_days",
      days_of_week: [1, 3, 5, 0], // Mon, Wed, Fri, Sun
      target_per_week: null,
    });
    const hWeekly = makeHabit({
      id: "h-weekly",
      schedule_type: "weekly_target",
      days_of_week: null,
      target_per_week: 3,
    });

    const logs: HabitLogRecord[] = [
      { id: "l1", habit_id: "h-fixed", completed_date: "2026-11-25" },
      { id: "l2", habit_id: "h-fixed", completed_date: "2026-11-27" },
      { id: "l3", habit_id: "h-fixed", completed_date: "2026-11-29" },
    ];

    const metrics = computeLinkedHabitMetrics({
      linkedHabits: [hFixed, hWeekly],
      habitLogs: logs,
      today: "2026-11-29",
      weekStartsOn: 1,
    });

    expect(metrics["h-fixed"]?.isCompletedToday).toBe(true);
    expect(metrics["h-fixed"]?.currentStreak).toBe(3);
    expect(metrics["h-fixed"]?.weeklyCompleted).toBe(3);
    expect(metrics["h-fixed"]?.weeklyTarget).toBe(4);

    expect(metrics["h-weekly"]?.isCompletedToday).toBe(false);
    expect(metrics["h-weekly"]?.currentStreak).toBe(0);
    expect(metrics["h-weekly"]?.weeklyCompleted).toBe(0);
    expect(metrics["h-weekly"]?.weeklyTarget).toBe(3);
  });
});

describe("buildGoalDetailSnapshot", () => {
  // 2026-11-29 is Sunday (weekday 0). 7-day window: 2026-11-23 (Mon) .. 2026-11-29 (Sun).
  const TODAY = "2026-11-29" as const;

  it("recomputes auto vs manual progress, task completion, project link/unlink, and double-count avoidance live", () => {
    const goalAuto = makeGoal({
      id: GOAL_A,
      title: "Launch Beta",
      progress_mode: "auto",
      manual_progress: 75,
    });
    const goalOther = makeGoal({ id: GOAL_B, title: "Run Marathon" });

    const projActive = makeProject({
      id: "p1",
      title: "Landing Page",
      status: "active",
      goal_id: GOAL_A,
    });
    const projArchived = makeProject({
      id: "p2",
      title: "Legacy Draft",
      status: "archived",
      goal_id: GOAL_A,
    });
    const projUnlinked = makeProject({
      id: "p3",
      title: "Onboarding Flow",
      status: "completed",
      goal_id: null,
    });

    const baseTasks: TaskRecord[] = [
      // Direct task 1 (todo = 0)
      makeTask({ id: "t-direct-1", goal_id: GOAL_A, project_id: null, status: "todo" }),
      // Direct task 2 (done = 100)
      makeTask({ id: "t-direct-2", goal_id: GOAL_A, project_id: null, status: "done" }),
      // Task in active linked project p1 ALSO tagged with goal_id = GOAL_A -> must NOT double count
      makeTask({ id: "t-p1-done", goal_id: GOAL_A, project_id: "p1", status: "done" }),
      // Second task in active linked project p1 -> p1 is 1/2 = 50%
      makeTask({ id: "t-p1-todo", goal_id: null, project_id: "p1", status: "todo" }),
      // Task in archived linked project p2 ALSO tagged with goal_id = GOAL_A -> excluded by double-count guard
      makeTask({ id: "t-p2-done", goal_id: GOAL_A, project_id: "p2", status: "done" }),
    ];

    const initial = buildGoalDetailSnapshot({
      goal: goalAuto,
      allGoals: [goalOther], // Intentionally omit goalAuto to verify it is still added to goalsById
      projects: [projActive, projArchived, projUnlinked],
      tasks: baseTasks,
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: TODAY,
      weekStartsOn: 1,
    });

    // Direct tasks: [t-direct-1 (0), t-direct-2 (100)]; Active linked project: [p1 (50)]
    // Average: (0 + 100 + 50) / 3 = 50%
    expect(initial.summary.autoPercent).toBe(50);
    expect(initial.summary.percent).toBe(50);
    expect(initial.summary.directTasksDone).toBe(1);
    expect(initial.summary.directTasksTotal).toBe(2);
    expect(initial.summary.projectsTotal).toBe(1);
    expect(initial.summary.projectsCompleted).toBe(0);
    expect(initial.linkedStandaloneTasks.map((t) => t.id)).toEqual([
      "t-direct-1",
      "t-direct-2",
    ]);
    expect(initial.projectStatsById["p1"]).toEqual({
      percent: 50,
      doneCount: 1,
      totalCount: 2,
      archivedCount: 0,
    });
    expect(initial.projectTaskRollup).toEqual({
      totalCount: 2,
      doneCount: 1,
      projectCount: 1,
    });

    // Switching to manual mode overrides percent while preserving autoPercent
    const manualSnapshot = buildGoalDetailSnapshot({
      goal: { ...goalAuto, progress_mode: "manual", manual_progress: 75 },
      allGoals: [goalAuto, goalOther],
      projects: [projActive, projArchived, projUnlinked],
      tasks: baseTasks,
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: TODAY,
      weekStartsOn: 1,
    });
    expect(manualSnapshot.summary.percent).toBe(75);
    expect(manualSnapshot.summary.autoPercent).toBe(50);

    // Completing t-direct-1 updates summary live: (100 + 100 + 50) / 3 = 83%
    const afterTaskDone = buildGoalDetailSnapshot({
      goal: goalAuto,
      allGoals: [goalAuto, goalOther],
      projects: [projActive, projArchived, projUnlinked],
      tasks: baseTasks.map((t) =>
        t.id === "t-direct-1" ? { ...t, status: "done" } : t,
      ),
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: TODAY,
      weekStartsOn: 1,
    });
    expect(afterTaskDone.summary.directTasksDone).toBe(2);
    expect(afterTaskDone.summary.autoPercent).toBe(83);
    expect(afterTaskDone.summary.percent).toBe(83);

    // Linking completed project p3 raises average: (0 + 100 + 50 + 100) / 4 = 63%
    const afterLinkProject = buildGoalDetailSnapshot({
      goal: goalAuto,
      allGoals: [goalAuto, goalOther],
      projects: [
        projActive,
        projArchived,
        { ...projUnlinked, goal_id: GOAL_A },
      ],
      tasks: baseTasks,
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: TODAY,
      weekStartsOn: 1,
    });
    expect(afterLinkProject.summary.projectsTotal).toBe(2);
    expect(afterLinkProject.summary.projectsCompleted).toBe(1);
    expect(afterLinkProject.summary.autoPercent).toBe(63);
    expect(afterLinkProject.linkableProjects).toHaveLength(0);

    // Unlinking p1 causes t-p1-done (which has goal_id = GOAL_A) to reappear as a direct task!
    // Direct tasks now: [t-direct-1 (0), t-direct-2 (100), t-p1-done (100)] -> avg = 67%
    const afterUnlinkProject = buildGoalDetailSnapshot({
      goal: goalAuto,
      allGoals: [goalAuto, goalOther],
      projects: [
        { ...projActive, goal_id: null },
        projArchived,
        projUnlinked,
      ],
      tasks: baseTasks,
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: TODAY,
      weekStartsOn: 1,
    });
    expect(afterUnlinkProject.summary.projectsTotal).toBe(0);
    expect(afterUnlinkProject.summary.directTasksTotal).toBe(3);
    expect(afterUnlinkProject.summary.directTasksDone).toBe(2);
    expect(afterUnlinkProject.summary.autoPercent).toBe(67);
    expect(afterUnlinkProject.linkedStandaloneTasks.map((t) => t.id)).toContain(
      "t-p1-done",
    );
    expect(afterUnlinkProject.projectTaskRollup).toEqual({
      totalCount: 0,
      doneCount: 0,
      projectCount: 0,
    });
  });

  it("recomputes linked habit streaks, weekly progress, and 7-day consistency on check-in toggles", () => {
    const goal = makeGoal({ id: GOAL_A, title: "Stay Healthy" });
    const hFixed = makeHabit({
      id: "h1",
      title: "Morning Run",
      schedule_type: "fixed_days",
      days_of_week: [1, 3, 5, 0], // Mon (23), Wed (25), Fri (27), Sun (29) -> 4 scheduled in window
      target_per_week: null,
    });
    const hWeekly = makeHabit({
      id: "h2",
      title: "Strength Session",
      schedule_type: "weekly_target",
      days_of_week: null,
      target_per_week: 2,
    });
    const habitGoals: HabitGoalRecord[] = [
      { habit_id: "h1", goal_id: GOAL_A },
      // Duplicate link shouldn't double-count in summary.linkedHabitsCount
      { habit_id: "h1", goal_id: GOAL_A },
      { habit_id: "h2", goal_id: GOAL_A },
    ];

    const logsBeforeToday: HabitLogRecord[] = [
      // h1: Mon (23) missed, Wed (25) & Fri (27) logged, Sun (29) pending (mid-day grace) -> 2/3 = 67%, streak = 2
      { id: "l2", habit_id: "h1", completed_date: "2026-11-25" },
      { id: "l3", habit_id: "h1", completed_date: "2026-11-27" },
      // h2: 1/2 = 50% consistency, weekly 1/2
      { id: "l4", habit_id: "h2", completed_date: "2026-11-24" },
    ];

    const before = buildGoalDetailSnapshot({
      goal,
      allGoals: [goal],
      projects: [],
      tasks: [],
      habits: [hFixed, hWeekly],
      habitGoals,
      habitLogs: logsBeforeToday,
      today: TODAY,
      weekStartsOn: 1,
    });

    expect(before.summary.linkedHabitsCount).toBe(2);
    // Average of 67% (h1) and 50% (h2) = 59%
    expect(before.summary.habitConsistency7d).toBe(59);
    expect(before.habitMetricsById["h1"]?.isCompletedToday).toBe(false);
    expect(before.habitMetricsById["h1"]?.currentStreak).toBe(2);
    expect(before.habitMetricsById["h1"]?.weeklyCompleted).toBe(2);
    expect(before.habitMetricsById["h1"]?.consistency7d).toEqual({
      percent: 67,
      completed: 2,
      possible: 3,
    });
    expect(before.habitMetricsById["h2"]?.isCompletedToday).toBe(false);
    expect(before.habitMetricsById["h2"]?.weeklyCompleted).toBe(1);
    expect(before.habitMetricsById["h2"]?.weeklyMet).toBe(false);

    // Toggle check-ins ON for today (2026-11-29) on both habits
    const logsAfterCheckIn: HabitLogRecord[] = [
      ...logsBeforeToday,
      { id: "l5", habit_id: "h1", completed_date: TODAY },
      { id: "l6", habit_id: "h2", completed_date: TODAY },
    ];

    const after = buildGoalDetailSnapshot({
      goal,
      allGoals: [goal],
      projects: [],
      tasks: [],
      habits: [hFixed, hWeekly],
      habitGoals,
      habitLogs: logsAfterCheckIn,
      today: TODAY,
      weekStartsOn: 1,
    });

    // h1: 3/4 = 75%, streak = 3; h2: 2/2 = 100%, weeklyMet = true, streak = 1 week
    // Average of 75% and 100% = 88%
    expect(after.summary.habitConsistency7d).toBe(88);
    expect(after.habitMetricsById["h1"]?.isCompletedToday).toBe(true);
    expect(after.habitMetricsById["h1"]?.currentStreak).toBe(3);
    expect(after.habitMetricsById["h1"]?.weeklyCompleted).toBe(3);
    expect(after.habitMetricsById["h1"]?.weeklyPercent).toBe(75);
    expect(after.habitMetricsById["h1"]?.consistency7d).toEqual({
      percent: 75,
      completed: 3,
      possible: 4,
    });
    expect(after.habitMetricsById["h2"]?.isCompletedToday).toBe(true);
    expect(after.habitMetricsById["h2"]?.currentStreak).toBe(1);
    expect(after.habitMetricsById["h2"]?.weeklyCompleted).toBe(2);
    expect(after.habitMetricsById["h2"]?.weeklyMet).toBe(true);
  });
});
