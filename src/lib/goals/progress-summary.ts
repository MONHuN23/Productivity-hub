import type { LocalDate, Weekday } from "@/lib/domain/dates";
import { isLocalDate } from "@/lib/domain/dates";
import {
  getGoalProgress,
  type ProgressMode,
  type ProgressProject,
  type ProgressTask,
  type ProjectStatus,
  type TaskStatus,
} from "@/lib/domain/goal-progress";
import {
  getSevenDayConsistency,
  type HabitSchedule,
} from "@/lib/domain/habit-streaks";
import {
  normalizeGoalStatus,
  normalizeProgressMode,
  type GoalStatus,
} from "@/lib/validation/goals";

export interface LifeAreaRecord {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly sort_order: number;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface GoalRecord {
  readonly id: string;
  readonly life_area_id: string;
  readonly title: string;
  readonly status: GoalStatus;
  readonly target_date: string | null;
  readonly progress_mode: ProgressMode;
  readonly manual_progress: number | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface RawProjectRow {
  readonly id: string;
  readonly goal_id: string | null;
  readonly status: string;
}

export interface RawTaskRow {
  readonly id: string;
  readonly goal_id: string | null;
  readonly project_id: string | null;
  readonly status: string;
}

export interface RawHabitRow {
  readonly id: string;
  readonly schedule_type: string;
  readonly days_of_week: readonly number[] | null;
  readonly target_per_week: number | null;
  readonly archived_at: string | null;
}

export interface RawHabitGoalRow {
  readonly habit_id: string;
  readonly goal_id: string;
}

export interface RawHabitLogRow {
  readonly habit_id: string;
  readonly completed_date: string;
}

export interface GoalProgressSummary {
  /** Effective 0–100 integer progress for the goal's current mode (via `getGoalProgress`). */
  readonly percent: number;
  /** Automatic 0–100 integer progress from linked tasks & projects (always computed so toggling modes is instant). */
  readonly autoPercent: number;
  readonly directTasksDone: number;
  readonly directTasksTotal: number;
  readonly projectsCompleted: number;
  readonly projectsTotal: number;
  readonly linkedHabitsCount: number;
  /** Average 7-day consistency across measurable linked habits, or null when none are measurable yet. */
  readonly habitConsistency7d: number | null;
}

export const EMPTY_GOAL_PROGRESS_SUMMARY: GoalProgressSummary = {
  percent: 0,
  autoPercent: 0,
  directTasksDone: 0,
  directTasksTotal: 0,
  projectsCompleted: 0,
  projectsTotal: 0,
  linkedHabitsCount: 0,
  habitConsistency7d: null,
};

function normalizeTaskStatus(value: string): TaskStatus {
  if (value === "in_progress" || value === "done" || value === "archived") {
    return value;
  }
  return "todo";
}

function normalizeProjectStatus(value: string): ProjectStatus {
  if (value === "completed" || value === "archived") return value;
  return "active";
}

function toHabitSchedule(row: RawHabitRow): HabitSchedule | null {
  if (row.schedule_type === "fixed_days") {
    const days = (row.days_of_week ?? []).filter(
      (day): day is Weekday => Number.isInteger(day) && day >= 0 && day <= 6,
    );
    if (days.length === 0) return null;
    return { scheduleType: "fixed_days", daysOfWeek: days };
  }
  if (
    row.schedule_type === "weekly_target" &&
    row.target_per_week !== null &&
    Number.isInteger(row.target_per_week) &&
    row.target_per_week >= 1 &&
    row.target_per_week <= 7
  ) {
    return { scheduleType: "weekly_target", targetPerWeek: row.target_per_week };
  }
  return null;
}

/**
 * Normalizes a raw DB goal row into a typed GoalRecord.
 */
export function normalizeGoalRecord(row: {
  readonly id: string;
  readonly life_area_id: string;
  readonly title: string;
  readonly status: string;
  readonly target_date: string | null;
  readonly progress_mode: string;
  readonly manual_progress: number | null;
  readonly created_at: string;
  readonly updated_at: string;
}): GoalRecord {
  return {
    id: row.id,
    life_area_id: row.life_area_id,
    title: row.title,
    status: normalizeGoalStatus(row.status),
    target_date: row.target_date,
    progress_mode: normalizeProgressMode(row.progress_mode),
    manual_progress: row.manual_progress,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Computes per-goal progress summaries using the pure domain functions
 * `getGoalProgress` and `getSevenDayConsistency`.
 */
export function buildGoalProgressSummaries(params: {
  readonly goals: readonly GoalRecord[];
  readonly projects: readonly RawProjectRow[];
  readonly tasks: readonly RawTaskRow[];
  readonly habits: readonly RawHabitRow[];
  readonly habitGoals: readonly RawHabitGoalRow[];
  readonly habitLogs: readonly RawHabitLogRow[];
  readonly today: LocalDate;
}): Record<string, GoalProgressSummary> {
  const { goals, projects, tasks, habits, habitGoals, habitLogs, today } =
    params;

  const tasksByProjectId = new Map<string, Pick<ProgressTask, "status">[]>();
  const directTasksByGoalId = new Map<string, ProgressTask[]>();

  for (const task of tasks) {
    const status = normalizeTaskStatus(task.status);
    if (task.project_id) {
      const list = tasksByProjectId.get(task.project_id) ?? [];
      list.push({ status });
      tasksByProjectId.set(task.project_id, list);
    }
    if (task.goal_id) {
      const list = directTasksByGoalId.get(task.goal_id) ?? [];
      list.push({ status, projectId: task.project_id });
      directTasksByGoalId.set(task.goal_id, list);
    }
  }

  const projectsByGoalId = new Map<string, ProgressProject[]>();
  for (const project of projects) {
    if (!project.goal_id) continue;
    const list = projectsByGoalId.get(project.goal_id) ?? [];
    list.push({
      id: project.id,
      status: normalizeProjectStatus(project.status),
      tasks: tasksByProjectId.get(project.id) ?? [],
    });
    projectsByGoalId.set(project.goal_id, list);
  }

  const activeHabitsById = new Map<string, HabitSchedule>();
  for (const habit of habits) {
    if (habit.archived_at !== null) continue;
    const schedule = toHabitSchedule(habit);
    if (schedule) activeHabitsById.set(habit.id, schedule);
  }

  const logsByHabitId = new Map<string, LocalDate[]>();
  for (const log of habitLogs) {
    if (!isLocalDate(log.completed_date)) continue;
    const list = logsByHabitId.get(log.habit_id) ?? [];
    list.push(log.completed_date);
    logsByHabitId.set(log.habit_id, list);
  }

  const habitIdsByGoalId = new Map<string, string[]>();
  for (const link of habitGoals) {
    if (!activeHabitsById.has(link.habit_id)) continue;
    const list = habitIdsByGoalId.get(link.goal_id) ?? [];
    list.push(link.habit_id);
    habitIdsByGoalId.set(link.goal_id, list);
  }

  const summaries: Record<string, GoalProgressSummary> = {};

  for (const goal of goals) {
    const goalProjects = projectsByGoalId.get(goal.id) ?? [];
    const goalTasks = directTasksByGoalId.get(goal.id) ?? [];
    const projectIds = new Set(goalProjects.map((p) => p.id));

    const countableDirectTasks = goalTasks.filter(
      (task) =>
        task.status !== "archived" &&
        (task.projectId == null || !projectIds.has(task.projectId)),
    );
    const directTasksDone = countableDirectTasks.filter(
      (task) => task.status === "done",
    ).length;

    const countableProjects = goalProjects.filter(
      (project) => project.status !== "archived",
    );
    const projectsCompleted = countableProjects.filter(
      (project) => project.status === "completed",
    ).length;

    const autoPercent = getGoalProgress({
      progressMode: "auto",
      manualProgress: null,
      tasks: goalTasks,
      projects: goalProjects,
    });

    const percent = getGoalProgress({
      progressMode: goal.progress_mode,
      manualProgress: goal.manual_progress,
      tasks: goalTasks,
      projects: goalProjects,
    });

    const linkedHabitIds = habitIdsByGoalId.get(goal.id) ?? [];
    const measurableConsistencies: number[] = [];
    for (const habitId of linkedHabitIds) {
      const schedule = activeHabitsById.get(habitId);
      if (!schedule) continue;
      const consistency = getSevenDayConsistency(
        schedule,
        logsByHabitId.get(habitId) ?? [],
        today,
      );
      if (consistency.percent !== null) {
        measurableConsistencies.push(consistency.percent);
      }
    }

    const habitConsistency7d =
      measurableConsistencies.length > 0
        ? Math.round(
            measurableConsistencies.reduce((sum, value) => sum + value, 0) /
              measurableConsistencies.length,
          )
        : null;

    summaries[goal.id] = {
      percent,
      autoPercent,
      directTasksDone,
      directTasksTotal: countableDirectTasks.length,
      projectsCompleted,
      projectsTotal: countableProjects.length,
      linkedHabitsCount: linkedHabitIds.length,
      habitConsistency7d,
    };
  }

  return summaries;
}

/**
 * Recomputes a single goal's effective progress percentage when its
 * `progress_mode` or `manual_progress` changes client-side.
 */
export function resolveEffectiveGoalPercent(
  goal: Pick<GoalRecord, "progress_mode" | "manual_progress">,
  summary: GoalProgressSummary | undefined,
): number {
  const autoPercent = summary?.autoPercent ?? 0;
  if (goal.progress_mode === "manual") {
    return getGoalProgress({
      progressMode: "manual",
      manualProgress: goal.manual_progress,
      tasks: [],
      projects: [],
    });
  }
  return autoPercent;
}

/**
 * Formats a `YYYY-MM-DD` calendar date for display without letting the local
 * browser timezone shift the day boundary.
 */
export function formatLocalDateDisplay(value: LocalDate): string {
  if (!isLocalDate(value)) return value;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const date = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr)),
  );
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
