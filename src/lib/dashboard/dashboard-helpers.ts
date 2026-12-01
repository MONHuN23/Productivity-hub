import {
  compareDates,
  isLocalDate,
  type LocalDate,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import { getSevenDayConsistency } from "@/lib/domain/habit-streaks";
import {
  EMPTY_GOAL_PROGRESS_SUMMARY,
  type GoalProgressSummary,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import {
  computeHabitMetrics,
  toHabitSchedule,
  type HabitLogRecord,
  type HabitMetrics,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  computeProjectCompletionStats,
  sortProjects,
  type ProjectCompletionStats,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import type { HabitScheduleType } from "@/lib/validation/habits";
import type { TaskPriority } from "@/lib/validation/tasks";

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export interface DashboardTodayTasks {
  readonly overdue: readonly TaskRecord[];
  readonly dueToday: readonly TaskRecord[];
  /** Number of incomplete overdue tasks (excludes recently completed in-session). */
  readonly overdueCount: number;
  /** Number of incomplete tasks due today. */
  readonly dueTodayIncompleteCount: number;
  /** Number of tasks in the Today panel currently marked done. */
  readonly completedCount: number;
  readonly totalCount: number;
}

export interface DashboardTodayHabitItem {
  readonly habit: HabitRecord;
  readonly metrics: HabitMetrics;
}

export interface DashboardTodayHabits {
  readonly items: readonly DashboardTodayHabitItem[];
  readonly totalCount: number;
  readonly completedTodayCount: number;
  readonly remainingCount: number;
  readonly activeHabitCount: number;
}

export interface HabitConsistencyBreakdownItem {
  readonly habitId: string;
  readonly title: string;
  readonly scheduleType: HabitScheduleType;
  readonly percent: number | null;
  readonly completed: number;
  readonly possible: number;
}

export interface DashboardHabitConsistency {
  /** Rounded average 7-day consistency across measurable active habits, or null if none are measurable. */
  readonly averagePercent: number | null;
  readonly measurableHabitCount: number;
  readonly activeHabitCount: number;
  readonly totalCompleted: number;
  readonly totalPossible: number;
  readonly perHabit: readonly HabitConsistencyBreakdownItem[];
}

export interface DashboardGoalItem {
  readonly goal: GoalRecord;
  readonly summary: GoalProgressSummary;
}

export interface DashboardLifeAreaGroup {
  readonly lifeArea: LifeAreaRecord;
  readonly goals: readonly DashboardGoalItem[];
  /** Rounded average effective progress across active goals in this life area. */
  readonly averagePercent: number;
}

export interface DashboardGoalOverview {
  readonly groups: readonly DashboardLifeAreaGroup[];
  readonly activeGoalCount: number;
  readonly completedGoalCount: number;
  readonly averagePercent: number | null;
}

export interface DashboardActiveProjectItem {
  readonly project: ProjectRecord;
  readonly stats: ProjectCompletionStats;
  readonly goalTitle: string | null;
  readonly lifeAreaName: string | null;
  readonly lifeAreaColor: string | null;
  readonly overdueTaskCount: number;
}

function comparePriorityAndCreatedAt(a: TaskRecord, b: TaskRecord): number {
  const priorityDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (priorityDiff !== 0) return priorityDiff;
  return a.created_at.localeCompare(b.created_at);
}

/**
 * Selects overdue and due-today tasks for the Dashboard Today panel using
 * strictly local `YYYY-MM-DD` date comparison (`compareDates`).
 *
 * - Archived tasks are always excluded.
 * - Overdue includes incomplete tasks with `due_date < today`, plus any overdue
 *   tasks completed during the current session (`recentlyCompletedIds`) so the
 *   user sees immediate confirmation and can undo cleanly.
 * - Due today includes all non-archived tasks with `due_date === today` (both
 *   incomplete and done).
 */
export function selectDashboardTodayTasks(
  tasks: readonly TaskRecord[],
  today: LocalDate,
  recentlyCompletedIds?: ReadonlySet<string>,
): DashboardTodayTasks {
  const overdue: TaskRecord[] = [];
  const dueToday: TaskRecord[] = [];

  for (const task of tasks) {
    if (task.status === "archived") continue;
    if (!task.due_date || !isLocalDate(task.due_date)) continue;

    const cmp = compareDates(task.due_date, today);
    if (cmp < 0) {
      if (task.status !== "done" || recentlyCompletedIds?.has(task.id)) {
        overdue.push(task);
      }
    } else if (cmp === 0) {
      dueToday.push(task);
    }
  }

  overdue.sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    if (
      a.due_date &&
      b.due_date &&
      isLocalDate(a.due_date) &&
      isLocalDate(b.due_date)
    ) {
      const dateDiff = compareDates(a.due_date, b.due_date);
      if (dateDiff !== 0) return dateDiff;
    }

    return comparePriorityAndCreatedAt(a, b);
  });

  dueToday.sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    if (a.status !== b.status && a.status !== "done" && b.status !== "done") {
      return a.status === "in_progress" ? -1 : 1;
    }

    return comparePriorityAndCreatedAt(a, b);
  });

  const overdueCount = overdue.filter((t) => t.status !== "done").length;
  const dueTodayIncompleteCount = dueToday.filter(
    (t) => t.status !== "done",
  ).length;
  const totalCount = overdue.length + dueToday.length;
  const completedCount =
    totalCount - overdueCount - dueTodayIncompleteCount;

  return {
    overdue,
    dueToday,
    overdueCount,
    dueTodayIncompleteCount,
    completedCount,
    totalCount,
  };
}

/**
 * Selects today's active habits for the Dashboard Today panel:
 * - Active (`archived_at === null`) `fixed_days` habits scheduled for `today`
 * - Active `weekly_target` habits (always actionable today with weekly progress)
 *
 * Orders incomplete habits before completed habits, then `fixed_days` before
 * `weekly_target`, then by `created_at`.
 */
export function selectDashboardTodayHabits(params: {
  readonly habits: readonly HabitRecord[];
  readonly habitLogs: readonly HabitLogRecord[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
}): DashboardTodayHabits {
  const { habits, habitLogs, today, weekStartsOn } = params;

  const logsByHabitId = new Map<string, LocalDate[]>();
  for (const log of habitLogs) {
    if (!isLocalDate(log.completed_date)) continue;
    const list = logsByHabitId.get(log.habit_id) ?? [];
    list.push(log.completed_date);
    logsByHabitId.set(log.habit_id, list);
  }

  const activeHabits = habits.filter((h) => h.archived_at === null);
  const items: DashboardTodayHabitItem[] = [];

  for (const habit of activeHabits) {
    const metrics = computeHabitMetrics({
      habit,
      logDates: logsByHabitId.get(habit.id) ?? [],
      today,
      weekStartsOn,
    });

    if (
      habit.schedule_type === "weekly_target" ||
      (habit.schedule_type === "fixed_days" && metrics.isScheduledToday)
    ) {
      items.push({ habit, metrics });
    }
  }

  items.sort((a, b) => {
    const aDone = a.metrics.isCompletedToday ? 1 : 0;
    const bDone = b.metrics.isCompletedToday ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    const aType = a.habit.schedule_type === "fixed_days" ? 0 : 1;
    const bType = b.habit.schedule_type === "fixed_days" ? 0 : 1;
    if (aType !== bType) return aType - bType;

    return a.habit.created_at.localeCompare(b.habit.created_at);
  });

  const completedTodayCount = items.filter(
    (item) => item.metrics.isCompletedToday,
  ).length;

  return {
    items,
    totalCount: items.length,
    completedTodayCount,
    remainingCount: items.length - completedTodayCount,
    activeHabitCount: activeHabits.length,
  };
}

/**
 * Computes the overall 7-day habit consistency metric across all active,
 * measurable habits using `getSevenDayConsistency`.
 */
export function computeOverallHabitConsistency7d(params: {
  readonly habits: readonly HabitRecord[];
  readonly habitLogs: readonly HabitLogRecord[];
  readonly today: LocalDate;
}): DashboardHabitConsistency {
  const { habits, habitLogs, today } = params;

  const logsByHabitId = new Map<string, LocalDate[]>();
  for (const log of habitLogs) {
    if (!isLocalDate(log.completed_date)) continue;
    const list = logsByHabitId.get(log.habit_id) ?? [];
    list.push(log.completed_date);
    logsByHabitId.set(log.habit_id, list);
  }

  const activeHabits = habits
    .filter((h) => h.archived_at === null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const perHabit: HabitConsistencyBreakdownItem[] = [];
  const measurablePercents: number[] = [];
  let totalCompleted = 0;
  let totalPossible = 0;

  for (const habit of activeHabits) {
    const schedule = toHabitSchedule(habit);
    if (!schedule) continue;

    const result = getSevenDayConsistency(
      schedule,
      logsByHabitId.get(habit.id) ?? [],
      today,
    );

    perHabit.push({
      habitId: habit.id,
      title: habit.title,
      scheduleType: habit.schedule_type,
      percent: result.percent,
      completed: result.completed,
      possible: result.possible,
    });

    if (result.percent !== null) {
      measurablePercents.push(result.percent);
      totalCompleted += result.completed;
      totalPossible += result.possible;
    }
  }

  const averagePercent =
    measurablePercents.length > 0
      ? Math.round(
          measurablePercents.reduce((sum, value) => sum + value, 0) /
            measurablePercents.length,
        )
      : null;

  return {
    averagePercent,
    measurableHabitCount: measurablePercents.length,
    activeHabitCount: activeHabits.length,
    totalCompleted,
    totalPossible,
    perHabit,
  };
}

/**
 * Groups active goals by Life Area (ordered by `sort_order`, then `name`) with
 * live progress summaries from `buildGoalProgressSummaries`.
 */
export function buildDashboardGoalOverview(params: {
  readonly lifeAreas: readonly LifeAreaRecord[];
  readonly goals: readonly GoalRecord[];
  readonly goalSummaries: Readonly<Record<string, GoalProgressSummary>>;
}): DashboardGoalOverview {
  const { lifeAreas, goals, goalSummaries } = params;

  const activeGoals = goals.filter((goal) => goal.status === "active");
  const completedGoalCount = goals.filter(
    (goal) => goal.status === "completed",
  ).length;

  const goalsByAreaId = new Map<string, DashboardGoalItem[]>();
  for (const goal of activeGoals) {
    const list = goalsByAreaId.get(goal.life_area_id) ?? [];
    list.push({
      goal,
      summary: goalSummaries[goal.id] ?? EMPTY_GOAL_PROGRESS_SUMMARY,
    });
    goalsByAreaId.set(goal.life_area_id, list);
  }

  const sortedAreas = [...lifeAreas].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.name.localeCompare(b.name);
  });

  const groups: DashboardLifeAreaGroup[] = [];
  for (const lifeArea of sortedAreas) {
    const areaGoals = goalsByAreaId.get(lifeArea.id);
    if (!areaGoals || areaGoals.length === 0) continue;

    areaGoals.sort((a, b) =>
      a.goal.created_at.localeCompare(b.goal.created_at),
    );

    const averagePercent = Math.round(
      areaGoals.reduce((sum, item) => sum + item.summary.percent, 0) /
        areaGoals.length,
    );

    groups.push({
      lifeArea,
      goals: areaGoals,
      averagePercent,
    });
  }

  const averagePercent =
    activeGoals.length > 0
      ? Math.round(
          activeGoals.reduce(
            (sum, goal) =>
              sum + (goalSummaries[goal.id]?.percent ?? 0),
            0,
          ) / activeGoals.length,
        )
      : null;

  return {
    groups,
    activeGoalCount: activeGoals.length,
    completedGoalCount,
    averagePercent,
  };
}

/**
 * Builds active project progress cards sorted by target date, reusing
 * `computeProjectCompletionStats` (`getProjectCompletion`).
 */
export function buildDashboardActiveProjects(params: {
  readonly projects: readonly ProjectRecord[];
  readonly tasks: readonly TaskRecord[];
  readonly goals: readonly GoalRecord[];
  readonly lifeAreas: readonly LifeAreaRecord[];
  readonly today: LocalDate;
}): DashboardActiveProjectItem[] {
  const { projects, tasks, goals, lifeAreas, today } = params;

  const goalsById = new Map(goals.map((g) => [g.id, g]));
  const lifeAreasById = new Map(lifeAreas.map((a) => [a.id, a]));
  const tasksByProjectId = new Map<string, TaskRecord[]>();

  for (const task of tasks) {
    if (!task.project_id) continue;
    const list = tasksByProjectId.get(task.project_id) ?? [];
    list.push(task);
    tasksByProjectId.set(task.project_id, list);
  }

  const activeProjects = sortProjects(
    projects.filter((project) => project.status === "active"),
  );

  return activeProjects.map((project) => {
    const projectTasks = tasksByProjectId.get(project.id) ?? [];
    const stats = computeProjectCompletionStats(project.status, projectTasks);
    const goal = project.goal_id ? goalsById.get(project.goal_id) ?? null : null;
    const lifeArea = project.life_area_id
      ? lifeAreasById.get(project.life_area_id) ?? null
      : goal
        ? lifeAreasById.get(goal.life_area_id) ?? null
        : null;

    const overdueTaskCount = projectTasks.filter(
      (task) =>
        task.status !== "done" &&
        task.status !== "archived" &&
        task.due_date !== null &&
        isLocalDate(task.due_date) &&
        compareDates(task.due_date, today) < 0,
    ).length;

    return {
      project,
      stats,
      goalTitle: goal?.title ?? null,
      lifeAreaName: lifeArea?.name ?? null,
      lifeAreaColor: lifeArea?.color ?? null,
      overdueTaskCount,
    };
  });
}

/**
 * Returns true when a user has not created any Life OS records yet (brand-new
 * workspace onboarding state).
 */
export function isDashboardEmpty(params: {
  readonly lifeAreas: readonly LifeAreaRecord[];
  readonly goals: readonly GoalRecord[];
  readonly projects: readonly ProjectRecord[];
  readonly tasks: readonly TaskRecord[];
  readonly habits: readonly HabitRecord[];
}): boolean {
  const activeHabits = params.habits.filter((h) => h.archived_at === null);
  return (
    params.lifeAreas.length === 0 &&
    params.goals.length === 0 &&
    params.projects.length === 0 &&
    params.tasks.length === 0 &&
    activeHabits.length === 0
  );
}
