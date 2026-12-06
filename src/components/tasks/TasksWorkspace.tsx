"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  FolderKanban,
  ListTodo,
  Plus,
  RefreshCw,
  RotateCcw,
  WifiOff,
} from "lucide-react";

import { DeleteTaskDialog } from "@/components/tasks/DeleteTaskDialog";
import { TaskModal } from "@/components/tasks/TaskModal";
import { TaskRow } from "@/components/tasks/TaskRow";
import type { LocalDate } from "@/lib/domain/dates";
import {
  extractMilestoneLabels,
  filterTasks,
  groupTasksByProject,
  isOpenTaskStatus,
  normalizeTaskRecord,
  sortTasks,
  type GoalOption,
  type ProjectOption,
  type TaskFilterState,
  type TaskRecord,
  type TaskStatusFilter,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  buildQuickToggleUpdate,
  mapTaskError,
  type TaskPriority,
} from "@/lib/validation/tasks";

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface TasksWorkspaceProps {
  readonly initialTasks: readonly TaskRecord[];
  readonly goals: readonly GoalOption[];
  readonly projects: readonly ProjectOption[];
  readonly today: LocalDate;
  readonly loadError: string | null;
  readonly secondaryWarning: string | null;
}

const DEFAULT_FILTERS: TaskFilterState = {
  status: "open",
  priority: "all",
  goalId: "all",
  projectId: "all",
};

const STATUS_TABS: readonly {
  readonly value: TaskStatusFilter;
  readonly label: string;
}[] = [
  { value: "open", label: "Open" },
  { value: "all", label: "All" },
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "archived", label: "Archived" },
];

const TASK_SELECT_COLUMNS =
  "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at";

export function TasksWorkspace({
  initialTasks,
  goals,
  projects,
  today,
  loadError,
  secondaryWarning,
}: TasksWorkspaceProps) {
  const router = useRouter();
  const [tasks, setTasks] = useState<TaskRecord[]>(() =>
    sortTasks(initialTasks),
  );
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);

  const [filters, setFilters] = useState<TaskFilterState>(DEFAULT_FILTERS);
  const [expandedProjectIds, setExpandedProjectIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });
  const [togglingTaskIds, setTogglingTaskIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

  const [taskModal, setTaskModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    task: TaskRecord | null;
  }>({ open: false, mode: "create", task: null });

  const [deleteTaskTarget, setDeleteTaskTarget] = useState<TaskRecord | null>(
    null,
  );

  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(sortTasks(initialTasks));
  }

  useEffect(() => {
    const syncOnline = () => setIsOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const goalsById = useMemo(
    () => new Map(goals.map((goal) => [goal.id, goal])),
    [goals],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<TaskStatusFilter, number> = {
      open: 0,
      all: tasks.length,
      todo: 0,
      in_progress: 0,
      done: 0,
      archived: 0,
    };
    for (const task of tasks) {
      counts[task.status] += 1;
      if (isOpenTaskStatus(task.status)) {
        counts.open += 1;
      }
    }
    return counts;
  }, [tasks]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.status !== DEFAULT_FILTERS.status) count += 1;
    if (filters.priority !== DEFAULT_FILTERS.priority) count += 1;
    if (filters.goalId !== DEFAULT_FILTERS.goalId) count += 1;
    if (filters.projectId !== DEFAULT_FILTERS.projectId) count += 1;
    return count;
  }, [filters]);

  const filteredTasks = useMemo(
    () => filterTasks(tasks, filters),
    [tasks, filters],
  );

  const { projectGroups, standaloneTasks } = useMemo(
    () => groupTasksByProject(filteredTasks, projects, tasks),
    [filteredTasks, projects, tasks],
  );

  const milestoneSuggestions = useMemo(
    () => extractMilestoneLabels(tasks),
    [tasks],
  );

  const allProjectGroupsExpanded =
    projectGroups.length > 0 &&
    projectGroups.every((group) => Boolean(expandedProjectIds[group.projectId]));

  const hasSubFilter =
    filters.status !== "open" ||
    filters.priority !== "all" ||
    filters.goalId !== "all";

  function toggleProjectExpanded(projectId: string) {
    setExpandedProjectIds((prev) => ({
      ...prev,
      [projectId]: !prev[projectId],
    }));
  }

  function handleToggleAllProjects() {
    if (allProjectGroupsExpanded) {
      setExpandedProjectIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const group of projectGroups) {
      next[group.projectId] = true;
    }
    setExpandedProjectIds(next);
  }

  async function handleQuickToggle(task: TaskRecord) {
    if (togglingTaskIds[task.id]) return;
    setFeedback({ kind: "idle" });

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to update task status.",
      });
      return;
    }

    const payload = buildQuickToggleUpdate(task.status, task.completed_at);

    setTogglingTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("tasks")
        .update({
          status: payload.status,
          completed_at: payload.completed_at,
        })
        .eq("id", task.id)
        .select(TASK_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapTaskError(error, "toggle", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setTogglingTaskIds((prev) => ({ ...prev, [task.id]: false }));
        return;
      }

      const updated = normalizeTaskRecord(data);
      setTasks((prev) =>
        sortTasks(prev.map((item) => (item.id === updated.id ? updated : item))),
      );
      setTogglingTaskIds((prev) => ({ ...prev, [task.id]: false }));
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "toggle", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setTogglingTaskIds((prev) => ({ ...prev, [task.id]: false }));
    }
  }

  function handleTaskSaved(savedTask: TaskRecord, mode: "create" | "edit") {
    setTasks((prev) => {
      if (mode === "edit") {
        return sortTasks(
          prev.map((item) => (item.id === savedTask.id ? savedTask : item)),
        );
      }
      return sortTasks([...prev, savedTask]);
    });
    if (savedTask.project_id) {
      setExpandedProjectIds((prev) => ({
        ...prev,
        [savedTask.project_id!]: true,
      }));
    }
    setFeedback({
      kind: "success",
      message:
        mode === "edit"
          ? `Updated task "${savedTask.title}".`
          : `Created task "${savedTask.title}".`,
    });
    router.refresh();
  }

  function handleTaskDeleted(taskId: string) {
    const removed = tasks.find((item) => item.id === taskId);
    setTasks((prev) => prev.filter((item) => item.id !== taskId));
    setFeedback({
      kind: "success",
      message: removed ? `Deleted task "${removed.title}".` : "Task deleted.",
    });
    router.refresh();
  }

  const showOfflineBanner = isOffline || feedback.kind === "offline";

  return (
    <section aria-labelledby="tasks-heading" className="space-y-7">
      <header className="flex items-start justify-between gap-6 border-b border-border pb-6">
        <div className="space-y-2">
          <h1
            id="tasks-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Tasks
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Focus on open work across projects and standalone tasks. Completed
            tasks automatically roll up into project and goal progress.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            setTaskModal({ open: true, mode: "create", task: null })
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Task</span>
        </button>
      </header>

      {loadError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium">Could not load your tasks</p>
              <p className="text-muted-foreground">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      {secondaryWarning && !loadError ? (
        <div
          role="status"
          className="flex items-start justify-between gap-4 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-muted-foreground">{secondaryWarning}</p>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Reload</span>
          </button>
        </div>
      ) : null}

      {showOfflineBanner ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-lg border border-border bg-secondary/70 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-3">
            <WifiOff
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium">No internet connection</p>
              <p className="text-muted-foreground">
                {feedback.kind === "offline"
                  ? feedback.message
                  : "You are currently offline. Task changes cannot be saved until you reconnect."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setFeedback({ kind: "idle" });
              router.refresh();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      {feedback.kind === "error" ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            className="text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {feedback.kind === "success" ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-foreground"
              aria-hidden="true"
            />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            className="text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {tasks.length === 0 && !loadError ? (
        <div className="rounded-xl border border-border bg-card px-8 py-12 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
            <CheckSquare className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
            No tasks yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            Create your first task to track day-to-day actions, link directly to
            a goal, or organize work inside a project.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() =>
                setTaskModal({ open: true, mode: "create", task: null })
              }
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create your first task</span>
            </button>
          </div>
        </div>
      ) : null}

      {tasks.length > 0 ? (
        <div className="space-y-6">
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1"
                role="group"
                aria-label="Filter tasks by status"
              >
                {STATUS_TABS.map((tab) => {
                  const active = filters.status === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, status: tab.value }))
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className="rounded-full bg-card px-1.5 py-0.2 text-[11px] tabular-nums text-muted-foreground">
                        {statusCounts[tab.value]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3">
                <p className="text-xs text-muted-foreground">
                  Showing {filteredTasks.length} of {tasks.length}{" "}
                  {tasks.length === 1 ? "task" : "tasks"}
                  {activeFilterCount > 0
                    ? ` · ${activeFilterCount} ${activeFilterCount === 1 ? "filter" : "filters"} active`
                    : ""}
                </p>

                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setFilters(DEFAULT_FILTERS)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Reset filters</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label
                  htmlFor="tasks-filter-priority"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Priority
                </label>
                <select
                  id="tasks-filter-priority"
                  value={filters.priority}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      priority: event.target.value as "all" | TaskPriority,
                    }))
                  }
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All priorities</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="tasks-filter-goal"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Goal
                </label>
                <select
                  id="tasks-filter-goal"
                  value={filters.goalId}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      goalId: event.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All goals</option>
                  <option value="none">No direct goal</option>
                  {goals.map((goal) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="tasks-filter-project"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Project
                </label>
                <select
                  id="tasks-filter-project"
                  value={filters.projectId}
                  onChange={(event) => {
                    const nextProjectId = event.target.value;
                    setFilters((prev) => ({
                      ...prev,
                      projectId: nextProjectId,
                    }));
                    if (
                      nextProjectId !== "all" &&
                      nextProjectId !== "standalone"
                    ) {
                      setExpandedProjectIds((prev) => ({
                        ...prev,
                        [nextProjectId]: true,
                      }));
                    }
                  }}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All projects</option>
                  <option value="standalone">Standalone (no project)</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            activeFilterCount === 0 && filters.status === "open" ? (
              <div className="rounded-xl border border-border bg-card px-6 py-10 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-foreground">
                  {statusCounts.done > 0
                    ? "All caught up — no open tasks"
                    : "No open tasks right now"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {statusCounts.done > 0
                    ? "Every task is completed or archived. View all tasks or create a new one."
                    : "Switch to All to see archived tasks, or create a new task."}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, status: "all" }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span>Show all tasks ({statusCounts.all})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTaskModal({ open: true, mode: "create", task: null })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>New Task</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-card px-6 py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  No tasks match your current filters
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Adjust or reset your filters to see the rest of your tasks.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFilters(DEFAULT_FILTERS)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset filters</span>
                  </button>
                  {filters.status !== "all" ? (
                    <button
                      type="button"
                      onClick={() =>
                        setFilters({ ...DEFAULT_FILTERS, status: "all" })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <span>Show all tasks</span>
                    </button>
                  ) : null}
                </div>
              </div>
            )
          ) : (
            <div className="space-y-8" aria-label="Grouped task lists">
              {projectGroups.length > 0 ? (
                <section
                  aria-labelledby="project-tasks-heading"
                  className="space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <FolderKanban
                        className="h-4 w-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <h2
                        id="project-tasks-heading"
                        className="text-sm font-semibold text-foreground"
                      >
                        Projects
                      </h2>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {projectGroups.length}{" "}
                        {projectGroups.length === 1 ? "project" : "projects"}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleAllProjects}
                      className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {allProjectGroupsExpanded ? "Collapse all" : "Expand all"}
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {projectGroups.map((group) => {
                      const isExpanded = Boolean(
                        expandedProjectIds[group.projectId],
                      );
                      const panelId = `project-tasks-panel-${group.projectId}`;

                      return (
                        <article
                          key={group.projectId}
                          className="overflow-hidden rounded-xl border border-border bg-card"
                        >
                          <div className="flex items-center justify-between gap-3 px-4 py-3">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-controls={panelId}
                              onClick={() =>
                                toggleProjectExpanded(group.projectId)
                              }
                              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-0.5 text-left transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                              <ChevronRight
                                className={cn(
                                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
                                  isExpanded && "rotate-90",
                                )}
                                aria-hidden="true"
                              />
                              <span className="truncate text-sm font-semibold text-foreground">
                                {group.projectTitle}
                              </span>
                              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                {hasSubFilter
                                  ? `${group.tasks.length} ${group.tasks.length === 1 ? "task" : "tasks"} · ${group.openCount} open · ${group.percent}% done`
                                  : `${group.openCount} open · ${group.doneCount}/${group.totalCount} done (${group.percent}%)`}
                              </span>
                            </button>

                            {group.project ? (
                              <Link
                                href={`/projects/${group.project.id}`}
                                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              >
                                <span>Open project</span>
                                <ArrowUpRight
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </Link>
                            ) : null}
                          </div>

                          {isExpanded ? (
                            <div
                              id={panelId}
                              className="space-y-2 border-t border-border bg-background/40 p-3"
                            >
                              {group.tasks.map((task) => (
                                <TaskRow
                                  key={task.id}
                                  task={task}
                                  today={today}
                                  goal={
                                    task.goal_id
                                      ? (goalsById.get(task.goal_id) ?? null)
                                      : null
                                  }
                                  showProjectLink={false}
                                  showMilestoneBadge={true}
                                  isToggling={Boolean(togglingTaskIds[task.id])}
                                  onQuickToggle={handleQuickToggle}
                                  onEdit={(item) =>
                                    setTaskModal({
                                      open: true,
                                      mode: "edit",
                                      task: item,
                                    })
                                  }
                                  onDelete={(item) => setDeleteTaskTarget(item)}
                                />
                              ))}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {standaloneTasks.length > 0 ? (
                <section
                  aria-labelledby="standalone-tasks-heading"
                  className="space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <ListTodo
                      className="h-4 w-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <h2
                      id="standalone-tasks-heading"
                      className="text-sm font-semibold text-foreground"
                    >
                      Standalone Tasks
                    </h2>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {standaloneTasks.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {standaloneTasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        today={today}
                        goal={
                          task.goal_id
                            ? (goalsById.get(task.goal_id) ?? null)
                            : null
                        }
                        showProjectLink={false}
                        showMilestoneBadge={true}
                        isToggling={Boolean(togglingTaskIds[task.id])}
                        onQuickToggle={handleQuickToggle}
                        onEdit={(item) =>
                          setTaskModal({
                            open: true,
                            mode: "edit",
                            task: item,
                          })
                        }
                        onDelete={(item) => setDeleteTaskTarget(item)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {taskModal.open ? (
        <TaskModal
          key={`${taskModal.mode}-${taskModal.task?.id ?? "new"}`}
          open={taskModal.open}
          onClose={() =>
            setTaskModal({ open: false, mode: "create", task: null })
          }
          mode={taskModal.mode}
          goals={goals}
          projects={projects}
          initialTask={taskModal.task}
          milestoneSuggestions={milestoneSuggestions}
          onSaved={handleTaskSaved}
          onRequestDelete={(item) => setDeleteTaskTarget(item)}
        />
      ) : null}

      {deleteTaskTarget ? (
        <DeleteTaskDialog
          key={deleteTaskTarget.id}
          open={Boolean(deleteTaskTarget)}
          task={deleteTaskTarget}
          onClose={() => setDeleteTaskTarget(null)}
          onDeleted={handleTaskDeleted}
        />
      ) : null}
    </section>
  );
}
