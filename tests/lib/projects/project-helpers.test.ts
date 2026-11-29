import { describe, expect, it } from "vitest";

import { buildGoalProgressSummaries } from "@/lib/goals/progress-summary";
import {
  buildProjectCompletionMap,
  computeProjectCompletionStats,
  extractMilestoneLabels,
  filterTasks,
  groupTasksByMilestone,
  sortProjects,
  sortTasks,
  UNGROUPED_MILESTONE_KEY,
  UNGROUPED_MILESTONE_LABEL,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: overrides.id ?? "task-1",
    title: overrides.title ?? "Task",
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "medium",
    due_date: overrides.due_date ?? null,
    completed_at: overrides.completed_at ?? null,
    goal_id: overrides.goal_id ?? null,
    project_id: overrides.project_id ?? null,
    milestone_label: overrides.milestone_label ?? null,
    created_at: overrides.created_at ?? "2026-11-29T10:00:00Z",
    updated_at: overrides.updated_at ?? "2026-11-29T10:00:00Z",
  };
}

function makeProject(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: overrides.id ?? "proj-1",
    title: overrides.title ?? "Project",
    status: overrides.status ?? "active",
    target_date: overrides.target_date ?? null,
    goal_id: overrides.goal_id ?? null,
    life_area_id: overrides.life_area_id ?? null,
    created_at: overrides.created_at ?? "2026-11-29T10:00:00Z",
    updated_at: overrides.updated_at ?? "2026-11-29T10:00:00Z",
  };
}

describe("groupTasksByMilestone", () => {
  it("groups tasks by trimmed milestone label in natural order and places ungrouped tasks last", () => {
    const tasks: TaskRecord[] = [
      makeTask({
        id: "t1",
        title: "Launch polish",
        milestone_label: "M10: Launch",
        status: "todo",
      }),
      makeTask({
        id: "t2",
        title: "No milestone yet",
        milestone_label: null,
        status: "done",
      }),
      makeTask({
        id: "t3",
        title: "Kickoff",
        milestone_label: "  M1: Setup  ",
        status: "done",
      }),
      makeTask({
        id: "t4",
        title: "Provision DB",
        milestone_label: "M1: Setup",
        status: "in_progress",
      }),
      makeTask({
        id: "t5",
        title: "Dropped spike",
        milestone_label: "M1: Setup",
        status: "archived",
      }),
      makeTask({
        id: "t6",
        title: "Build UI",
        milestone_label: "M2: Build",
        status: "todo",
      }),
      makeTask({
        id: "t7",
        title: "Blank label",
        milestone_label: "   ",
        status: "todo",
      }),
    ];

    const groups = groupTasksByMilestone(tasks);

    expect(groups.map((g) => g.label)).toEqual([
      "M1: Setup",
      "M2: Build",
      "M10: Launch",
      UNGROUPED_MILESTONE_LABEL,
    ]);

    const m1 = groups[0]!;
    expect(m1.isUngrouped).toBe(false);
    expect(m1.doneCount).toBe(1);
    expect(m1.totalCount).toBe(2); // excludes archived task t5
    expect(m1.archivedCount).toBe(1);
    expect(m1.percent).toBe(50);
    // In-progress before done before archived
    expect(m1.tasks.map((t) => t.id)).toEqual(["t4", "t3", "t5"]);

    const ungrouped = groups[3]!;
    expect(ungrouped.key).toBe(UNGROUPED_MILESTONE_KEY);
    expect(ungrouped.isUngrouped).toBe(true);
    expect(ungrouped.doneCount).toBe(1);
    expect(ungrouped.totalCount).toBe(2);
    expect(ungrouped.percent).toBe(50);
  });

  it("returns an empty array when there are no tasks", () => {
    expect(groupTasksByMilestone([])).toEqual([]);
  });
});

describe("extractMilestoneLabels", () => {
  it("returns deduplicated, trimmed, naturally sorted milestone suggestions", () => {
    const labels = extractMilestoneLabels([
      { milestone_label: "M10: QA" },
      { milestone_label: " M2: Build " },
      { milestone_label: "M2: Build" },
      { milestone_label: null },
      { milestone_label: "   " },
      { milestone_label: "M1: Plan" },
    ]);

    expect(labels).toEqual(["M1: Plan", "M2: Build", "M10: QA"]);
  });
});

describe("project completion stats and goal auto roll-up consistency", () => {
  it("computes project completion via getProjectCompletion rules", () => {
    expect(computeProjectCompletionStats("active", [])).toEqual({
      percent: 0,
      doneCount: 0,
      totalCount: 0,
      archivedCount: 0,
    });

    expect(
      computeProjectCompletionStats("active", [
        { status: "done" },
        { status: "done" },
        { status: "todo" },
        { status: "archived" },
      ]),
    ).toEqual({
      percent: 67,
      doneCount: 2,
      totalCount: 3,
      archivedCount: 1,
    });

    expect(
      computeProjectCompletionStats("completed", [{ status: "todo" }]),
    ).toEqual({
      percent: 100,
      doneCount: 0,
      totalCount: 1,
      archivedCount: 0,
    });
  });

  it("builds completion maps for /projects list", () => {
    const projects = [
      makeProject({ id: "p1", status: "active" }),
      makeProject({ id: "p2", status: "completed" }),
    ];
    const tasks = [
      { project_id: "p1", status: "done" },
      { project_id: "p1", status: "in_progress" },
      { project_id: null, status: "done" },
    ];

    const map = buildProjectCompletionMap(projects, tasks);
    expect(map.p1).toEqual({
      percent: 50,
      doneCount: 1,
      totalCount: 2,
      archivedCount: 0,
    });
    expect(map.p2).toEqual({
      percent: 100,
      doneCount: 0,
      totalCount: 0,
      archivedCount: 0,
    });
  });

  it("rolls up direct goal tasks and project tasks into Goal auto progress without double counting", () => {
    const summaries = buildGoalProgressSummaries({
      goals: [
        {
          id: "g1",
          life_area_id: "a1",
          title: "Ship MVP",
          status: "active",
          target_date: null,
          progress_mode: "auto",
          manual_progress: null,
          created_at: "2026-11-29T00:00:00Z",
          updated_at: "2026-11-29T00:00:00Z",
        },
      ],
      projects: [{ id: "p1", goal_id: "g1", status: "active" }],
      tasks: [
        // Direct goal task (100%)
        { id: "t1", goal_id: "g1", project_id: null, status: "done" },
        // Project task with both project_id and goal_id (must count only through project p1)
        { id: "t2", goal_id: "g1", project_id: "p1", status: "done" },
        // Project task without direct goal_id (counts through project p1 -> p1 is 50%)
        { id: "t3", goal_id: null, project_id: "p1", status: "todo" },
      ],
      habits: [],
      habitGoals: [],
      habitLogs: [],
      today: "2026-11-29",
    });

    // Average of direct task (100) and project p1 (50) = 75%
    expect(summaries.g1?.autoPercent).toBe(75);
    expect(summaries.g1?.percent).toBe(75);
    expect(summaries.g1?.directTasksDone).toBe(1);
    expect(summaries.g1?.directTasksTotal).toBe(1);
  });
});

describe("filterTasks, sortTasks, and sortProjects", () => {
  it("filters tasks by status, priority, goal, and standalone vs specific project", () => {
    const tasks = [
      makeTask({
        id: "standalone",
        status: "todo",
        priority: "high",
        goal_id: null,
        project_id: null,
      }),
      makeTask({
        id: "direct-goal",
        status: "in_progress",
        priority: "medium",
        goal_id: "g1",
        project_id: null,
      }),
      makeTask({
        id: "proj-task",
        status: "done",
        priority: "low",
        goal_id: "g1",
        project_id: "p1",
      }),
    ];

    expect(
      filterTasks(tasks, {
        status: "all",
        priority: "all",
        goalId: "all",
        projectId: "standalone",
      }).map((t) => t.id),
    ).toEqual(["standalone", "direct-goal"]);

    expect(
      filterTasks(tasks, {
        status: "all",
        priority: "all",
        goalId: "none",
        projectId: "all",
      }).map((t) => t.id),
    ).toEqual(["standalone"]);

    expect(
      filterTasks(tasks, {
        status: "done",
        priority: "low",
        goalId: "g1",
        projectId: "p1",
      }).map((t) => t.id),
    ).toEqual(["proj-task"]);
  });

  it("sorts tasks and projects deterministically", () => {
    const sortedTasks = sortTasks([
      makeTask({ id: "done", status: "done", due_date: "2026-11-01" }),
      makeTask({
        id: "todo-late",
        status: "todo",
        priority: "high",
        due_date: "2026-12-10",
      }),
      makeTask({
        id: "todo-early-low",
        status: "todo",
        priority: "low",
        due_date: "2026-12-01",
      }),
      makeTask({
        id: "todo-early-high",
        status: "todo",
        priority: "high",
        due_date: "2026-12-01",
      }),
      makeTask({ id: "in-prog", status: "in_progress", due_date: null }),
    ]);

    expect(sortedTasks.map((t) => t.id)).toEqual([
      "in-prog",
      "todo-early-high",
      "todo-early-low",
      "todo-late",
      "done",
    ]);

    const sortedProjects = sortProjects([
      makeProject({ id: "arch", status: "archived", target_date: "2026-11-01" }),
      makeProject({ id: "done", status: "completed", target_date: "2026-11-01" }),
      makeProject({ id: "act-none", status: "active", target_date: null }),
      makeProject({
        id: "act-early",
        status: "active",
        target_date: "2026-12-05",
      }),
    ]);

    expect(sortedProjects.map((p) => p.id)).toEqual([
      "act-early",
      "act-none",
      "done",
      "arch",
    ]);
  });
});
