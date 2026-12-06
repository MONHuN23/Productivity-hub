import { compareDates, isLocalDate } from "@/lib/domain/dates";
import {
  getProjectCompletion,
  type ProjectStatus,
  type TaskStatus,
} from "@/lib/domain/goal-progress";
import { normalizeGoalStatus, type GoalStatus } from "@/lib/validation/goals";
import { normalizeProjectStatus } from "@/lib/validation/projects";
import {
  normalizeTaskPriority,
  normalizeTaskStatus,
  type TaskPriority,
} from "@/lib/validation/tasks";

export interface TaskRecord {
  readonly id: string;
  readonly title: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority;
  readonly due_date: string | null;
  readonly completed_at: string | null;
  readonly goal_id: string | null;
  readonly project_id: string | null;
  readonly milestone_label: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface ProjectRecord {
  readonly id: string;
  readonly title: string;
  readonly status: ProjectStatus;
  readonly target_date: string | null;
  readonly goal_id: string | null;
  readonly life_area_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface GoalOption {
  readonly id: string;
  readonly title: string;
  readonly life_area_id: string;
  readonly status: GoalStatus;
}

export interface ProjectOption {
  readonly id: string;
  readonly title: string;
  readonly goal_id: string | null;
  readonly status: ProjectStatus;
}

export interface LifeAreaOption {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly sort_order: number;
}

export interface ProjectCompletionStats {
  /** 0–100 integer computed via `getProjectCompletion`. */
  readonly percent: number;
  /** Count of non-archived tasks with status `done`. */
  readonly doneCount: number;
  /** Count of non-archived tasks (`todo`, `in_progress`, `done`). */
  readonly totalCount: number;
  /** Count of archived tasks (excluded from completion math). */
  readonly archivedCount: number;
}

export interface MilestoneTaskGroup {
  readonly key: string;
  readonly label: string;
  readonly isUngrouped: boolean;
  readonly tasks: readonly TaskRecord[];
  readonly doneCount: number;
  readonly totalCount: number;
  readonly archivedCount: number;
  readonly percent: number;
}

export type TaskStatusFilter = "open" | "all" | TaskStatus;

export interface TaskFilterState {
  readonly status: TaskStatusFilter;
  readonly priority: "all" | TaskPriority;
  /** `"all"`, `"none"` (no direct goal link), or a specific goal UUID. */
  readonly goalId: string;
  /** `"all"`, `"standalone"` (no project link), or a specific project UUID. */
  readonly projectId: string;
}

export interface SplitTasksByCompletion {
  readonly open: readonly TaskRecord[];
  readonly completed: readonly TaskRecord[];
  readonly archived: readonly TaskRecord[];
}

export interface ProjectTaskGroup {
  readonly projectId: string;
  readonly project: ProjectOption | null;
  readonly projectTitle: string;
  readonly tasks: readonly TaskRecord[];
  /** Count of open (`todo` or `in_progress`) tasks for this project. */
  readonly openCount: number;
  /** Count of completed (`done`) tasks for this project. */
  readonly doneCount: number;
  /** Count of non-archived (`todo`, `in_progress`, `done`) tasks for this project. */
  readonly totalCount: number;
  /** Count of archived tasks for this project. */
  readonly archivedCount: number;
  /** 0–100 completion percentage computed via `getProjectCompletion`. */
  readonly percent: number;
}

export interface GroupedTasksByProject {
  readonly projectGroups: readonly ProjectTaskGroup[];
  readonly standaloneTasks: readonly TaskRecord[];
}

export const UNGROUPED_MILESTONE_KEY = "__ungrouped__";
export const UNGROUPED_MILESTONE_LABEL = "Ungrouped";
export const UNKNOWN_PROJECT_LABEL = "Unknown project";

export function isOpenTaskStatus(status: TaskStatus): boolean {
  return status === "todo" || status === "in_progress";
}

const TASK_STATUS_RANK: Record<TaskStatus, number> = {
  in_progress: 0,
  todo: 1,
  done: 2,
  archived: 3,
};

const TASK_PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const PROJECT_STATUS_RANK: Record<ProjectStatus, number> = {
  active: 0,
  completed: 1,
  archived: 2,
};

export function normalizeTaskRecord(row: {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly priority: string;
  readonly due_date: string | null;
  readonly completed_at: string | null;
  readonly goal_id: string | null;
  readonly project_id: string | null;
  readonly milestone_label: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}): TaskRecord {
  const trimmedMilestone = row.milestone_label?.trim() ?? "";
  return {
    id: row.id,
    title: row.title,
    status: normalizeTaskStatus(row.status),
    priority: normalizeTaskPriority(row.priority),
    due_date: row.due_date,
    completed_at: row.completed_at,
    goal_id: row.goal_id,
    project_id: row.project_id,
    milestone_label: trimmedMilestone === "" ? null : trimmedMilestone,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function normalizeProjectRecord(row: {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly target_date: string | null;
  readonly goal_id: string | null;
  readonly life_area_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}): ProjectRecord {
  return {
    id: row.id,
    title: row.title,
    status: normalizeProjectStatus(row.status),
    target_date: row.target_date,
    goal_id: row.goal_id,
    life_area_id: row.life_area_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function normalizeGoalOption(row: {
  readonly id: string;
  readonly title: string;
  readonly life_area_id: string;
  readonly status: string;
}): GoalOption {
  return {
    id: row.id,
    title: row.title,
    life_area_id: row.life_area_id,
    status: normalizeGoalStatus(row.status),
  };
}

export function normalizeProjectOption(row: {
  readonly id: string;
  readonly title: string;
  readonly goal_id: string | null;
  readonly status: string;
}): ProjectOption {
  return {
    id: row.id,
    title: row.title,
    goal_id: row.goal_id,
    status: normalizeProjectStatus(row.status),
  };
}

function compareNullableLocalDates(a: string | null, b: string | null): number {
  const aValid = a !== null && isLocalDate(a);
  const bValid = b !== null && isLocalDate(b);
  if (aValid && bValid) return compareDates(a, b);
  if (aValid) return -1;
  if (bValid) return 1;
  return 0;
}

/**
 * Deterministic ordering for tasks: active (`in_progress`, `todo`) before `done`
 * and `archived`, then earliest due date first, then highest priority, then creation order.
 */
export function sortTasks(tasks: readonly TaskRecord[]): TaskRecord[] {
  return [...tasks].sort((a, b) => {
    const statusDiff = TASK_STATUS_RANK[a.status] - TASK_STATUS_RANK[b.status];
    if (statusDiff !== 0) return statusDiff;

    const dateDiff = compareNullableLocalDates(a.due_date, b.due_date);
    if (dateDiff !== 0) return dateDiff;

    const priorityDiff =
      TASK_PRIORITY_RANK[a.priority] - TASK_PRIORITY_RANK[b.priority];
    if (priorityDiff !== 0) return priorityDiff;

    return a.created_at.localeCompare(b.created_at);
  });
}

/**
 * Deterministic ordering for projects: active -> completed -> archived,
 * then earliest target date first, then creation order.
 */
export function sortProjects(
  projects: readonly ProjectRecord[],
): ProjectRecord[] {
  return [...projects].sort((a, b) => {
    const statusDiff =
      PROJECT_STATUS_RANK[a.status] - PROJECT_STATUS_RANK[b.status];
    if (statusDiff !== 0) return statusDiff;

    const dateDiff = compareNullableLocalDates(a.target_date, b.target_date);
    if (dateDiff !== 0) return dateDiff;

    return a.created_at.localeCompare(b.created_at);
  });
}

/**
 * Filters a task list by status (including `"open"` for `todo` + `in_progress`),
 * priority, direct goal link, and project link.
 */
export function filterTasks(
  tasks: readonly TaskRecord[],
  filters: TaskFilterState,
): TaskRecord[] {
  return tasks.filter((task) => {
    if (filters.status === "open") {
      if (!isOpenTaskStatus(task.status)) return false;
    } else if (filters.status !== "all" && task.status !== filters.status) {
      return false;
    }
    if (filters.priority !== "all" && task.priority !== filters.priority) {
      return false;
    }
    if (filters.goalId === "none") {
      if (task.goal_id !== null) return false;
    } else if (filters.goalId !== "all" && task.goal_id !== filters.goalId) {
      return false;
    }
    if (filters.projectId === "standalone") {
      if (task.project_id !== null) return false;
    } else if (
      filters.projectId !== "all" &&
      task.project_id !== filters.projectId
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Partitions tasks into `open` (`todo` + `in_progress`), `completed` (`done`),
 * and `archived` (`archived`) buckets while preserving the relative order of
 * the input array.
 */
export function splitTasksByCompletion(
  tasks: readonly TaskRecord[],
): SplitTasksByCompletion {
  const open: TaskRecord[] = [];
  const completed: TaskRecord[] = [];
  const archived: TaskRecord[] = [];

  for (const task of tasks) {
    if (task.status === "done") {
      completed.push(task);
    } else if (task.status === "archived") {
      archived.push(task);
    } else {
      open.push(task);
    }
  }

  return { open, completed, archived };
}

/**
 * Groups project-linked tasks by `project_id` with completion progress metadata
 * and separates standalone tasks (`project_id === null`).
 *
 * Pass `progressSourceTasks` (e.g. the full unfiltered task list) when `tasks`
 * is already status-filtered so each project header still reflects accurate
 * project-wide open/done/percent totals. When omitted, stats are computed from
 * the grouped `tasks` themselves.
 */
export function groupTasksByProject(
  tasks: readonly TaskRecord[],
  projects: readonly ProjectOption[],
  progressSourceTasks?: readonly Pick<TaskRecord, "project_id" | "status">[],
): GroupedTasksByProject {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const tasksByProjectId = new Map<string, TaskRecord[]>();
  const standalone: TaskRecord[] = [];

  for (const task of tasks) {
    if (task.project_id === null) {
      standalone.push(task);
    } else {
      const list = tasksByProjectId.get(task.project_id) ?? [];
      list.push(task);
      tasksByProjectId.set(task.project_id, list);
    }
  }

  const statsTasksByProjectId = new Map<
    string,
    { readonly status: TaskStatus }[]
  >();
  if (progressSourceTasks) {
    for (const task of progressSourceTasks) {
      if (!task.project_id) continue;
      const list = statsTasksByProjectId.get(task.project_id) ?? [];
      list.push({ status: task.status });
      statsTasksByProjectId.set(task.project_id, list);
    }
  }

  const projectGroups: ProjectTaskGroup[] = [];
  for (const [projectId, groupTasks] of tasksByProjectId.entries()) {
    const project = projectsById.get(projectId) ?? null;
    const sorted = sortTasks(groupTasks);
    const statsSource = progressSourceTasks
      ? (statsTasksByProjectId.get(projectId) ?? sorted)
      : sorted;

    const stats = computeProjectCompletionStats(
      project?.status ?? "active",
      statsSource,
    );
    let openCount = 0;
    for (const item of statsSource) {
      if (isOpenTaskStatus(item.status)) {
        openCount += 1;
      }
    }

    projectGroups.push({
      projectId,
      project,
      projectTitle: project?.title ?? UNKNOWN_PROJECT_LABEL,
      tasks: sorted,
      openCount,
      doneCount: stats.doneCount,
      totalCount: stats.totalCount,
      archivedCount: stats.archivedCount,
      percent: stats.percent,
    });
  }

  projectGroups.sort((a, b) => {
    const aKnown = a.project !== null;
    const bKnown = b.project !== null;
    if (aKnown !== bKnown) return aKnown ? -1 : 1;

    const titleDiff = a.projectTitle.localeCompare(b.projectTitle, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (titleDiff !== 0) return titleDiff;

    return a.projectId.localeCompare(b.projectId);
  });

  return {
    projectGroups,
    standaloneTasks: sortTasks(standalone),
  };
}

/**
 * Computes completion percentage and countable task totals for a single project
 * using the pure domain function `getProjectCompletion`.
 */
export function computeProjectCompletionStats(
  projectStatus: ProjectStatus,
  tasks: readonly Pick<TaskRecord, "status">[],
): ProjectCompletionStats {
  let doneCount = 0;
  let totalCount = 0;
  let archivedCount = 0;

  for (const task of tasks) {
    if (task.status === "archived") {
      archivedCount += 1;
      continue;
    }
    totalCount += 1;
    if (task.status === "done") {
      doneCount += 1;
    }
  }

  const percent = getProjectCompletion({
    status: projectStatus,
    tasks,
  });

  return {
    percent,
    doneCount,
    totalCount,
    archivedCount,
  };
}

/**
 * Builds a `projectId -> ProjectCompletionStats` lookup map for the `/projects` list.
 */
export function buildProjectCompletionMap(
  projects: readonly Pick<ProjectRecord, "id" | "status">[],
  tasks: readonly { readonly project_id: string | null; readonly status: string }[],
): Record<string, ProjectCompletionStats> {
  const tasksByProjectId = new Map<string, { readonly status: TaskStatus }[]>();

  for (const task of tasks) {
    if (!task.project_id) continue;
    const list = tasksByProjectId.get(task.project_id) ?? [];
    list.push({ status: normalizeTaskStatus(task.status) });
    tasksByProjectId.set(task.project_id, list);
  }

  const map: Record<string, ProjectCompletionStats> = {};
  for (const project of projects) {
    map[project.id] = computeProjectCompletionStats(
      project.status,
      tasksByProjectId.get(project.id) ?? [],
    );
  }

  return map;
}

/**
 * Groups project tasks by trimmed `milestone_label` in natural alphabetical order,
 * placing tasks without a milestone label into a trailing `Ungrouped` section.
 */
export function groupTasksByMilestone(
  tasks: readonly TaskRecord[],
): MilestoneTaskGroup[] {
  const namedGroups = new Map<string, TaskRecord[]>();
  const ungrouped: TaskRecord[] = [];

  for (const task of tasks) {
    const label = task.milestone_label?.trim() ?? "";
    if (label === "") {
      ungrouped.push(task);
    } else {
      const list = namedGroups.get(label) ?? [];
      list.push(task);
      namedGroups.set(label, list);
    }
  }

  const buildGroup = (
    key: string,
    label: string,
    isUngrouped: boolean,
    groupTasks: readonly TaskRecord[],
  ): MilestoneTaskGroup => {
    const sorted = sortTasks(groupTasks);
    let doneCount = 0;
    let totalCount = 0;
    let archivedCount = 0;

    for (const task of sorted) {
      if (task.status === "archived") {
        archivedCount += 1;
        continue;
      }
      totalCount += 1;
      if (task.status === "done") {
        doneCount += 1;
      }
    }

    const percent =
      totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

    return {
      key,
      label,
      isUngrouped,
      tasks: sorted,
      doneCount,
      totalCount,
      archivedCount,
      percent,
    };
  };

  const sortedLabels = [...namedGroups.keys()].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
  );

  const groups: MilestoneTaskGroup[] = sortedLabels.map((label) =>
    buildGroup(label, label, false, namedGroups.get(label) ?? []),
  );

  if (ungrouped.length > 0) {
    groups.push(
      buildGroup(
        UNGROUPED_MILESTONE_KEY,
        UNGROUPED_MILESTONE_LABEL,
        true,
        ungrouped,
      ),
    );
  }

  return groups;
}

/**
 * Extracts unique non-empty milestone labels sorted naturally for autocomplete suggestions.
 */
export function extractMilestoneLabels(
  tasks: readonly Pick<TaskRecord, "milestone_label">[],
): string[] {
  const unique = new Set<string>();
  for (const task of tasks) {
    const trimmed = task.milestone_label?.trim() ?? "";
    if (trimmed !== "") unique.add(trimmed);
  }
  return [...unique].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
  );
}
