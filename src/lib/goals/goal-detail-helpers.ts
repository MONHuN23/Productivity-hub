import type { LocalDate, WeekStartsOn } from "@/lib/domain/dates";
import {
  buildGoalProgressSummaries,
  EMPTY_GOAL_PROGRESS_SUMMARY,
  type GoalProgressSummary,
  type GoalRecord,
} from "@/lib/goals/progress-summary";
import {
  computeHabitMetrics,
  type HabitGoalRecord,
  type HabitLogRecord,
  type HabitMetrics,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  buildProjectCompletionMap,
  sortProjects,
  sortTasks,
  type ProjectCompletionStats,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";

export interface GoalMoveWarning {
  readonly willMove: boolean;
  readonly fromGoalId: string | null;
  readonly fromGoalTitle: string | null;
}

export interface LinkableProjectOption {
  readonly project: ProjectRecord;
  readonly currentGoalId: string | null;
  readonly currentGoalTitle: string | null;
  readonly willMoveFromOtherGoal: boolean;
}

export interface LinkableTaskOption {
  readonly task: TaskRecord;
  readonly currentGoalId: string | null;
  readonly currentGoalTitle: string | null;
  readonly willMoveFromOtherGoal: boolean;
}

export interface LinkableHabitOption {
  readonly habit: HabitRecord;
  readonly otherLinkedGoalCount: number;
}

export interface ProjectTaskRollupNote {
  readonly totalCount: number;
  readonly doneCount: number;
  readonly projectCount: number;
}

export interface GoalDetailSnapshot {
  readonly summary: GoalProgressSummary;
  readonly linkedProjects: readonly ProjectRecord[];
  readonly linkedProjectIds: ReadonlySet<string>;
  readonly projectStatsById: Readonly<Record<string, ProjectCompletionStats>>;
  readonly linkableProjects: readonly LinkableProjectOption[];
  readonly linkedStandaloneTasks: readonly TaskRecord[];
  readonly linkableTasks: readonly LinkableTaskOption[];
  readonly projectTaskRollup: ProjectTaskRollupNote;
  readonly linkedHabits: readonly HabitRecord[];
  readonly linkableHabits: readonly LinkableHabitOption[];
  readonly habitMetricsById: Readonly<Record<string, HabitMetrics>>;
  readonly linkedGoalIdsByHabitId: Readonly<Record<string, readonly string[]>>;
}

/**
 * Determines whether linking an item to `targetGoalId` will move it off
 * another goal, returning the source goal's ID and title when applicable.
 */
export function detectGoalMove(
  currentGoalId: string | null,
  targetGoalId: string,
  goalsById: ReadonlyMap<string, Pick<GoalRecord, "title">>,
): GoalMoveWarning {
  if (currentGoalId === null || currentGoalId === targetGoalId) {
    return {
      willMove: false,
      fromGoalId: null,
      fromGoalTitle: null,
    };
  }

  return {
    willMove: true,
    fromGoalId: currentGoalId,
    fromGoalTitle: goalsById.get(currentGoalId)?.title ?? null,
  };
}

/**
 * Splits projects into those currently linked to `goalId` (including archived
 * projects so `linkedProjectIds` matches `goal-progress.ts`'s double-count
 * guard) and non-archived projects available to link (unlinked first, then
 * projects currently linked to a different goal).
 */
export function partitionGoalProjects(params: {
  readonly goalId: string;
  readonly projects: readonly ProjectRecord[];
  readonly goalsById: ReadonlyMap<string, Pick<GoalRecord, "title">>;
}): {
  readonly linkedProjects: ProjectRecord[];
  readonly linkedProjectIds: ReadonlySet<string>;
  readonly linkableProjects: LinkableProjectOption[];
} {
  const { goalId, projects, goalsById } = params;

  const linkedProjects = sortProjects(
    projects.filter((project) => project.goal_id === goalId),
  );
  const linkedProjectIds = new Set(linkedProjects.map((project) => project.id));

  const unlinked: ProjectRecord[] = [];
  const otherGoal: ProjectRecord[] = [];

  for (const project of projects) {
    if (project.status === "archived" || project.goal_id === goalId) {
      continue;
    }
    if (project.goal_id === null) {
      unlinked.push(project);
    } else {
      otherGoal.push(project);
    }
  }

  const orderedLinkable = [...sortProjects(unlinked), ...sortProjects(otherGoal)];
  const linkableProjects: LinkableProjectOption[] = orderedLinkable.map(
    (project) => {
      const move = detectGoalMove(project.goal_id, goalId, goalsById);
      return {
        project,
        currentGoalId: move.fromGoalId,
        currentGoalTitle: move.fromGoalTitle,
        willMoveFromOtherGoal: move.willMove,
      };
    },
  );

  return {
    linkedProjects,
    linkedProjectIds,
    linkableProjects,
  };
}

/**
 * Splits tasks into standalone/direct tasks linked to `goalId` and non-archived
 * tasks available to link, excluding any task belonging to a project in
 * `linkedProjectIds` (even archived ones) to mirror `goal-progress.ts`'s
 * double-count guard.
 */
export function partitionGoalTasks(params: {
  readonly goalId: string;
  readonly tasks: readonly TaskRecord[];
  readonly linkedProjectIds: ReadonlySet<string>;
  readonly goalsById: ReadonlyMap<string, Pick<GoalRecord, "title">>;
}): {
  readonly linkedStandaloneTasks: TaskRecord[];
  readonly linkableTasks: LinkableTaskOption[];
} {
  const { goalId, tasks, linkedProjectIds, goalsById } = params;

  const isInLinkedProject = (task: TaskRecord): boolean =>
    task.project_id !== null && linkedProjectIds.has(task.project_id);

  const linkedStandaloneTasks = sortTasks(
    tasks.filter(
      (task) => task.goal_id === goalId && !isInLinkedProject(task),
    ),
  );

  const unlinked: TaskRecord[] = [];
  const otherGoal: TaskRecord[] = [];

  for (const task of tasks) {
    if (
      task.status === "archived" ||
      task.goal_id === goalId ||
      isInLinkedProject(task)
    ) {
      continue;
    }
    if (task.goal_id === null) {
      unlinked.push(task);
    } else {
      otherGoal.push(task);
    }
  }

  const orderedLinkable = [...sortTasks(unlinked), ...sortTasks(otherGoal)];
  const linkableTasks: LinkableTaskOption[] = orderedLinkable.map((task) => {
    const move = detectGoalMove(task.goal_id, goalId, goalsById);
    return {
      task,
      currentGoalId: move.fromGoalId,
      currentGoalTitle: move.fromGoalTitle,
      willMoveFromOtherGoal: move.willMove,
    };
  });

  return {
    linkedStandaloneTasks,
    linkableTasks,
  };
}

/**
 * Summarizes non-archived tasks belonging to non-archived linked projects so
 * the Goal Detail Hub can explain how project tasks roll up through their
 * projects without duplicating them in the direct tasks list.
 */
export function computeProjectTaskRollup(
  linkedProjects: readonly Pick<ProjectRecord, "id" | "status">[],
  tasks: readonly Pick<TaskRecord, "project_id" | "status">[],
): ProjectTaskRollupNote {
  const activeProjectIds = new Set<string>();
  for (const project of linkedProjects) {
    if (project.status !== "archived") {
      activeProjectIds.add(project.id);
    }
  }

  let totalCount = 0;
  let doneCount = 0;
  const projectsWithTasks = new Set<string>();

  for (const task of tasks) {
    if (
      task.status === "archived" ||
      task.project_id === null ||
      !activeProjectIds.has(task.project_id)
    ) {
      continue;
    }
    totalCount += 1;
    if (task.status === "done") {
      doneCount += 1;
    }
    projectsWithTasks.add(task.project_id);
  }

  return {
    totalCount,
    doneCount,
    projectCount: projectsWithTasks.size,
  };
}

/**
 * Partitions habits for a goal into linked habits (active first, then archived,
 * tie-broken by `created_at`) and active unlinked habits sorted by title, while
 * exposing a deduplicated `habit_id -> goal_id[]` map across all goals.
 */
export function partitionGoalHabits(params: {
  readonly goalId: string;
  readonly habits: readonly HabitRecord[];
  readonly habitGoals: readonly HabitGoalRecord[];
}): {
  readonly linkedHabits: HabitRecord[];
  readonly linkableHabits: LinkableHabitOption[];
  readonly linkedGoalIdsByHabitId: Record<string, string[]>;
} {
  const { goalId, habits, habitGoals } = params;

  const goalSetsByHabitId = new Map<string, Set<string>>();
  for (const link of habitGoals) {
    let set = goalSetsByHabitId.get(link.habit_id);
    if (!set) {
      set = new Set<string>();
      goalSetsByHabitId.set(link.habit_id, set);
    }
    set.add(link.goal_id);
  }

  const linkedGoalIdsByHabitId: Record<string, string[]> = {};
  const linkedHabitIdSet = new Set<string>();
  for (const [habitId, goalSet] of goalSetsByHabitId.entries()) {
    const goalIds = Array.from(goalSet);
    linkedGoalIdsByHabitId[habitId] = goalIds;
    if (goalSet.has(goalId)) {
      linkedHabitIdSet.add(habitId);
    }
  }

  const linkedHabits = habits
    .filter((habit) => linkedHabitIdSet.has(habit.id))
    .sort((a, b) => {
      const aArchived = a.archived_at !== null ? 1 : 0;
      const bArchived = b.archived_at !== null ? 1 : 0;
      if (aArchived !== bArchived) return aArchived - bArchived;
      return a.created_at.localeCompare(b.created_at);
    });

  const linkableHabits: LinkableHabitOption[] = habits
    .filter(
      (habit) => habit.archived_at === null && !linkedHabitIdSet.has(habit.id),
    )
    .sort((a, b) => {
      const titleDiff = a.title.localeCompare(b.title, undefined, {
        sensitivity: "base",
      });
      if (titleDiff !== 0) return titleDiff;
      return a.created_at.localeCompare(b.created_at);
    })
    .map((habit) => ({
      habit,
      otherLinkedGoalCount: (linkedGoalIdsByHabitId[habit.id] ?? []).length,
    }));

  return {
    linkedHabits,
    linkableHabits,
    linkedGoalIdsByHabitId,
  };
}

/**
 * Computes live `HabitMetrics` (streak, weekly progress, today status, 7-day
 * consistency) for each habit linked to the goal.
 */
export function computeLinkedHabitMetrics(params: {
  readonly linkedHabits: readonly HabitRecord[];
  readonly habitLogs: readonly HabitLogRecord[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
}): Record<string, HabitMetrics> {
  const { linkedHabits, habitLogs, today, weekStartsOn } = params;

  const logsByHabitId = new Map<string, LocalDate[]>();
  for (const log of habitLogs) {
    const list = logsByHabitId.get(log.habit_id);
    if (list) {
      list.push(log.completed_date);
    } else {
      logsByHabitId.set(log.habit_id, [log.completed_date]);
    }
  }

  const metricsById: Record<string, HabitMetrics> = {};
  for (const habit of linkedHabits) {
    metricsById[habit.id] = computeHabitMetrics({
      habit,
      logDates: logsByHabitId.get(habit.id) ?? [],
      today,
      weekStartsOn,
    });
  }

  return metricsById;
}

/**
 * Builds the complete derived snapshot for the `/goals/[id]` Goal Detail Hub
 * from live client/server state, keeping progress math, double-count guards,
 * move warnings, and habit metrics strictly synchronized.
 */
export function buildGoalDetailSnapshot(params: {
  readonly goal: GoalRecord;
  readonly allGoals: readonly Pick<GoalRecord, "id" | "title">[];
  readonly projects: readonly ProjectRecord[];
  readonly tasks: readonly TaskRecord[];
  readonly habits: readonly HabitRecord[];
  readonly habitGoals: readonly HabitGoalRecord[];
  readonly habitLogs: readonly HabitLogRecord[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
}): GoalDetailSnapshot {
  const {
    goal,
    allGoals,
    projects,
    tasks,
    habits,
    habitGoals,
    habitLogs,
    today,
    weekStartsOn,
  } = params;

  const goalsById = new Map<string, Pick<GoalRecord, "id" | "title">>();
  for (const item of allGoals) {
    goalsById.set(item.id, item);
  }
  goalsById.set(goal.id, goal);

  const { linkedProjects, linkedProjectIds, linkableProjects } =
    partitionGoalProjects({
      goalId: goal.id,
      projects,
      goalsById,
    });

  const projectStatsById = buildProjectCompletionMap(linkedProjects, tasks);

  const { linkedStandaloneTasks, linkableTasks } = partitionGoalTasks({
    goalId: goal.id,
    tasks,
    linkedProjectIds,
    goalsById,
  });

  const projectTaskRollup = computeProjectTaskRollup(linkedProjects, tasks);

  const { linkedHabits, linkableHabits, linkedGoalIdsByHabitId } =
    partitionGoalHabits({
      goalId: goal.id,
      habits,
      habitGoals,
    });

  const deduplicatedHabitGoals: HabitGoalRecord[] = [];
  for (const [habit_id, goalIds] of Object.entries(linkedGoalIdsByHabitId)) {
    for (const goal_id of goalIds) {
      deduplicatedHabitGoals.push({ habit_id, goal_id });
    }
  }

  const summary =
    buildGoalProgressSummaries({
      goals: [goal],
      projects,
      tasks,
      habits,
      habitGoals: deduplicatedHabitGoals,
      habitLogs,
      today,
    })[goal.id] ?? EMPTY_GOAL_PROGRESS_SUMMARY;

  const habitMetricsById = computeLinkedHabitMetrics({
    linkedHabits,
    habitLogs,
    today,
    weekStartsOn,
  });

  return {
    summary,
    linkedProjects,
    linkedProjectIds,
    projectStatsById,
    linkableProjects,
    linkedStandaloneTasks,
    linkableTasks,
    projectTaskRollup,
    linkedHabits,
    linkableHabits,
    habitMetricsById,
    linkedGoalIdsByHabitId,
  };
}
