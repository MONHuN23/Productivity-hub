/**
 * Goal and project progress roll-ups (pure; all results are 0–100 integers).
 *
 * Rules (confirmed with the user in M1.1):
 * - Archived tasks and archived projects never count.
 * - Project %: done / non-archived tasks. A `completed` project is 100. An active project with no tasks is 0.
 * - Goal auto %: the average of its direct tasks (done = 100, anything else = 0) and its linked projects' %.
 *   A task that also belongs to one of the passed projects counts only through that project (even an archived one).
 *   Nothing to average → 0.
 * - Goal manual %: `manualProgress`, or 0 when it is null.
 * - Rounding happens once, at the end, so the goal average uses unrounded project values.
 */

export type TaskStatus = "todo" | "in_progress" | "done" | "archived";
export type ProjectStatus = "active" | "completed" | "archived";
export type ProgressMode = "auto" | "manual";

export interface ProgressTask {
  status: TaskStatus;
  /** `tasks.project_id`; used to avoid counting a task twice. */
  projectId?: string | null;
}

export interface ProgressProject {
  id: string;
  status: ProjectStatus;
  tasks: readonly Pick<ProgressTask, "status">[];
}

export interface GoalProgressInput {
  progressMode: ProgressMode;
  manualProgress: number | null;
  /** Tasks whose `goal_id` is this goal. */
  tasks: readonly ProgressTask[];
  /** Projects whose `goal_id` is this goal, each with its own tasks. */
  projects: readonly ProgressProject[];
}

const clampPercent = (value: number) => Math.min(100, Math.max(0, value));

function projectCompletionRaw(project: Pick<ProgressProject, "status" | "tasks">): number {
  if (project.status === "completed") return 100;
  const counted = project.tasks.filter((task) => task.status !== "archived");
  if (counted.length === 0) return 0;
  return (counted.filter((task) => task.status === "done").length / counted.length) * 100;
}

/** A project's completion percentage (0–100 integer). Archived projects still get a value for display. */
export function getProjectCompletion(project: Pick<ProgressProject, "status" | "tasks">): number {
  return Math.round(projectCompletionRaw(project));
}

/** A goal's progress percentage (0–100 integer) for either progress mode. */
export function getGoalProgress({ progressMode, manualProgress, tasks, projects }: GoalProgressInput): number {
  if (progressMode === "manual") {
    if (manualProgress === null || !Number.isFinite(manualProgress)) return 0;
    return Math.round(clampPercent(manualProgress));
  }

  const projectIds = new Set(projects.map((project) => project.id));
  const values: number[] = [];
  for (const task of tasks) {
    if (task.status === "archived") continue;
    if (task.projectId != null && projectIds.has(task.projectId)) continue;
    values.push(task.status === "done" ? 100 : 0);
  }
  for (const project of projects) {
    if (project.status !== "archived") values.push(projectCompletionRaw(project));
  }

  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}
