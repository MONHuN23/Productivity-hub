"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Layers,
  Loader2,
  Milestone,
  Pencil,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  WifiOff,
} from "lucide-react";

import { DeleteProjectDialog } from "@/components/projects/DeleteProjectDialog";
import { DocumentSyncPanel } from "@/components/projects/DocumentSyncPanel";
import { ProjectModal } from "@/components/projects/ProjectModal";
import { DeleteTaskDialog } from "@/components/tasks/DeleteTaskDialog";
import { TaskModal } from "@/components/tasks/TaskModal";
import { TaskRow } from "@/components/tasks/TaskRow";
import { compareDates, isLocalDate, type LocalDate } from "@/lib/domain/dates";
import type { ProjectStatus } from "@/lib/domain/goal-progress";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import {
  computeProjectCompletionStats,
  extractMilestoneLabels,
  groupTasksByMilestone,
  normalizeTaskRecord,
  sortTasks,
  splitTasksByCompletion,
  type GoalOption,
  type LifeAreaOption,
  type ProjectOption,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { normalizeHexColor } from "@/lib/validation/life-areas";
import {
  buildQuickToggleUpdate,
  mapTaskError,
  quickProjectTaskSchema,
  TASK_MILESTONE_LABEL_MAX,
  TASK_TITLE_MAX,
  type TaskPriority,
} from "@/lib/validation/tasks";

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface ProjectDetailWorkspaceProps {
  readonly initialProject: ProjectRecord;
  readonly initialTasks: readonly TaskRecord[];
  readonly goals: readonly GoalOption[];
  readonly projects: readonly ProjectOption[];
  readonly lifeAreas: readonly LifeAreaOption[];
  readonly today: LocalDate;
  readonly timezone: string;
  readonly tasksLoadError: string | null;
  readonly secondaryWarning: string | null;
}

const STATUS_META: Record<
  ProjectStatus,
  { readonly label: string; readonly badgeClass: string }
> = {
  active: {
    label: "Active",
    badgeClass: "border-border bg-secondary text-foreground",
  },
  completed: {
    label: "Completed",
    badgeClass: "border-primary/30 bg-primary/10 text-foreground",
  },
  archived: {
    label: "Archived",
    badgeClass: "border-border bg-muted text-muted-foreground",
  },
};

const TASK_SELECT_COLUMNS =
  "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at";

export function ProjectDetailWorkspace({
  initialProject,
  initialTasks,
  goals,
  projects,
  lifeAreas,
  today,
  timezone,
  tasksLoadError,
  secondaryWarning,
}: ProjectDetailWorkspaceProps) {
  const router = useRouter();
  const quickTitleRef = useRef<HTMLInputElement>(null);

  const [project, setProject] = useState<ProjectRecord>(initialProject);
  const [tasks, setTasks] = useState<TaskRecord[]>(() =>
    sortTasks(initialTasks),
  );
  const [prevInitialProject, setPrevInitialProject] = useState(initialProject);
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);

  // Quick-add form state
  const [quickTitle, setQuickTitle] = useState("");
  const [quickMilestone, setQuickMilestone] = useState("");
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("medium");
  const [quickDueDate, setQuickDueDate] = useState("");
  const [quickFieldError, setQuickFieldError] = useState<string | null>(null);
  const [isQuickAdding, setIsQuickAdding] = useState(false);

  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });
  const [togglingTaskIds, setTogglingTaskIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [showCompleted, setShowCompleted] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Modals
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [taskModal, setTaskModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    task: TaskRecord | null;
    defaultMilestone: string | null;
  }>({ open: false, mode: "create", task: null, defaultMilestone: null });
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<TaskRecord | null>(
    null,
  );

  if (prevInitialProject !== initialProject) {
    setPrevInitialProject(initialProject);
    setProject(initialProject);
  }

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
  const lifeAreasById = useMemo(
    () => new Map(lifeAreas.map((area) => [area.id, area])),
    [lifeAreas],
  );

  const linkedGoal = project.goal_id
    ? (goalsById.get(project.goal_id) ?? null)
    : null;
  const linkedLifeArea = project.life_area_id
    ? (lifeAreasById.get(project.life_area_id) ?? null)
    : null;
  const accentColor = normalizeHexColor(linkedLifeArea?.color);

  const stats = useMemo(
    () => computeProjectCompletionStats(project.status, tasks),
    [project.status, tasks],
  );

  const {
    open: openTasks,
    completed: completedTasks,
    archived: archivedTasks,
  } = useMemo(() => splitTasksByCompletion(tasks), [tasks]);

  const openMilestoneGroups = useMemo(
    () => groupTasksByMilestone(openTasks),
    [openTasks],
  );
  const allMilestoneGroupsByKey = useMemo(
    () =>
      new Map(groupTasksByMilestone(tasks).map((group) => [group.key, group])),
    [tasks],
  );
  const milestoneSuggestions = useMemo(
    () => extractMilestoneLabels(tasks),
    [tasks],
  );

  const statusMeta = STATUS_META[project.status];
  const hasValidTarget =
    project.target_date !== null && isLocalDate(project.target_date);
  const isOverdue =
    project.status === "active" &&
    hasValidTarget &&
    project.target_date !== null &&
    compareDates(project.target_date, today) < 0;

  async function handleQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuickFieldError(null);
    setFeedback({ kind: "idle" });

    const parsed = quickProjectTaskSchema.safeParse({
      title: quickTitle,
      priority: quickPriority,
      due_date: quickDueDate.trim() === "" ? null : quickDueDate.trim(),
      project_id: project.id,
      milestone_label:
        quickMilestone.trim() === "" ? null : quickMilestone.trim(),
    });

    if (!parsed.success) {
      setQuickFieldError(
        parsed.error.issues[0]?.message ?? "Check the task fields and try again.",
      );
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to add a task.",
      });
      return;
    }

    setIsQuickAdding(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("tasks")
        .insert({
          title: parsed.data.title,
          status: "todo",
          priority: parsed.data.priority,
          due_date: parsed.data.due_date,
          completed_at: null,
          project_id: parsed.data.project_id,
          goal_id: null,
          milestone_label: parsed.data.milestone_label,
        })
        .select(TASK_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapTaskError(error, "create", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setIsQuickAdding(false);
        return;
      }

      const created = normalizeTaskRecord(data);
      setTasks((prev) => sortTasks([...prev, created]));
      setQuickTitle("");
      setQuickDueDate("");
      setQuickPriority("medium");
      setIsQuickAdding(false);
      setFeedback({
        kind: "success",
        message: `Added task "${created.title}".`,
      });
      quickTitleRef.current?.focus();
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "create", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setIsQuickAdding(false);
    }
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
    if (savedTask.project_id !== project.id) {
      setTasks((prev) => prev.filter((item) => item.id !== savedTask.id));
      setFeedback({
        kind: "success",
        message: `Moved task "${savedTask.title}" out of this project.`,
      });
      router.refresh();
      return;
    }

    setTasks((prev) => {
      if (mode === "edit") {
        return sortTasks(
          prev.map((item) => (item.id === savedTask.id ? savedTask : item)),
        );
      }
      return sortTasks([...prev, savedTask]);
    });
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

  function handleProjectUpdated(updatedProject: ProjectRecord) {
    setProject(updatedProject);
    setFeedback({
      kind: "success",
      message: `Updated project "${updatedProject.title}".`,
    });
    router.refresh();
  }

  function handleProjectDeleted() {
    router.push("/projects");
    router.refresh();
  }

  async function handleRefreshTasksAfterSync() {
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("tasks")
        .select(TASK_SELECT_COLUMNS)
        .eq("project_id", project.id)
        .order("created_at", { ascending: true });

      if (!error && data) {
        setTasks(sortTasks(data.map(normalizeTaskRecord)));
      }
    } catch {
      // Fall back to router.refresh() below.
    }
    router.refresh();
  }

  const showOfflineBanner = isOffline || feedback.kind === "offline";

  return (
    <section aria-labelledby="project-detail-heading" className="space-y-7">
      <div className="space-y-4 border-b border-border pb-6">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {linkedGoal ? (
              <>
                <li>
                  <Link
                    href="/goals"
                    className="rounded-sm font-medium transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Goals
                  </Link>
                </li>
                <li aria-hidden="true">
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/70" />
                </li>
                <li className="min-w-0">
                  <Link
                    href={`/goals/${linkedGoal.id}`}
                    className="block max-w-[240px] truncate rounded-sm font-medium transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {linkedGoal.title}
                  </Link>
                </li>
              </>
            ) : (
              <li>
                <Link
                  href="/projects"
                  className="rounded-sm font-medium transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Projects
                </Link>
              </li>
            )}
            <li aria-hidden="true">
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/70" />
            </li>
            <li className="min-w-0">
              <span
                aria-current="page"
                className="block max-w-[280px] truncate font-medium text-foreground"
              >
                {project.title}
              </span>
            </li>
          </ol>
        </nav>

        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0 space-y-2.5">
            <h1
              id="project-detail-heading"
              className="text-2xl font-semibold tracking-tight text-foreground"
            >
              {project.title}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium",
                  statusMeta.badgeClass,
                )}
              >
                {project.status === "active" ? (
                  <CircleDot className="h-3 w-3" aria-hidden="true" />
                ) : project.status === "completed" ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Archive className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{statusMeta.label}</span>
              </span>

              {linkedLifeArea ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-foreground">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full border border-border/60"
                    style={
                      accentColor
                        ? { backgroundColor: accentColor }
                        : undefined
                    }
                    aria-hidden="true"
                  />
                  <span>{linkedLifeArea.name}</span>
                </span>
              ) : null}

              {linkedGoal ? (
                <Link
                  href={`/goals/${linkedGoal.id}`}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Target className="h-3 w-3" aria-hidden="true" />
                  <span>Goal: {linkedGoal.title}</span>
                </Link>
              ) : null}

              {hasValidTarget && project.target_date ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5",
                    isOverdue
                      ? "border-destructive/35 bg-destructive/10 font-medium text-foreground"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  <Calendar className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Target {formatLocalDateDisplay(project.target_date)}
                    {isOverdue ? " · Overdue" : ""}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setEditProjectOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Project</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteProjectOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Project</span>
            </button>
          </div>
        </header>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="space-y-0.5">
              <p className="font-medium text-foreground">Project completion</p>
              <p className="text-xs text-muted-foreground">
                {stats.totalCount > 0
                  ? `${stats.doneCount} of ${stats.totalCount} active ${
                      stats.totalCount === 1 ? "task" : "tasks"
                    } completed`
                  : project.status === "completed"
                    ? "Project is marked completed (100%)."
                    : "Add tasks below to start tracking progress."}
                {stats.archivedCount > 0
                  ? ` · ${stats.archivedCount} archived (excluded from progress)`
                  : ""}
              </p>
            </div>
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {stats.percent}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label={`${project.title} overall completion`}
            aria-valuenow={stats.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-secondary"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{
                width: `${stats.percent}%`,
                ...(accentColor ? { backgroundColor: accentColor } : {}),
              }}
            />
          </div>
        </div>
      </div>

      {tasksLoadError ? (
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
              <p className="font-medium">Could not load project tasks</p>
              <p className="text-muted-foreground">{tasksLoadError}</p>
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

      {secondaryWarning && !tasksLoadError ? (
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
                  : "You are currently offline. Changes cannot be saved until you reconnect."}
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <form
            onSubmit={(event) => void handleQuickAdd(event)}
            aria-label="Quick-add project task"
            className="space-y-4 rounded-xl border border-border bg-card p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">
                Quick-add task
              </h2>
              <button
                type="button"
                onClick={() =>
                  setTaskModal({
                    open: true,
                    mode: "create",
                    task: null,
                    defaultMilestone: null,
                  })
                }
                className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Open full task form
              </button>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1 space-y-1.5">
                <label
                  htmlFor="quick-task-title"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Task title
                </label>
                <input
                  ref={quickTitleRef}
                  id="quick-task-title"
                  type="text"
                  maxLength={TASK_TITLE_MAX}
                  value={quickTitle}
                  onChange={(event) => setQuickTitle(event.target.value)}
                  disabled={isQuickAdding}
                  placeholder="Add a task to this project…"
                  aria-invalid={quickFieldError ? true : undefined}
                  aria-describedby={
                    quickFieldError ? "quick-task-error" : undefined
                  }
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                />
              </div>

              <button
                type="submit"
                disabled={isQuickAdding}
                className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isQuickAdding ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Adding…</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Task</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="quick-task-milestone"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Milestone
                </label>
                <input
                  id="quick-task-milestone"
                  type="text"
                  list={
                    milestoneSuggestions.length > 0
                      ? "project-milestone-suggestions"
                      : undefined
                  }
                  maxLength={TASK_MILESTONE_LABEL_MAX}
                  value={quickMilestone}
                  onChange={(event) => setQuickMilestone(event.target.value)}
                  disabled={isQuickAdding}
                  placeholder="Optional (e.g. M1)"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                />
                {milestoneSuggestions.length > 0 ? (
                  <datalist id="project-milestone-suggestions">
                    {milestoneSuggestions.map((label) => (
                      <option key={label} value={label} />
                    ))}
                  </datalist>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="quick-task-priority"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Priority
                </label>
                <select
                  id="quick-task-priority"
                  value={quickPriority}
                  onChange={(event) =>
                    setQuickPriority(event.target.value as TaskPriority)
                  }
                  disabled={isQuickAdding}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="quick-task-due-date"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Due date
                </label>
                <input
                  id="quick-task-due-date"
                  type="date"
                  value={quickDueDate}
                  onChange={(event) => setQuickDueDate(event.target.value)}
                  disabled={isQuickAdding}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                />
              </div>
            </div>

            <div className="min-h-[1rem]">
              {quickFieldError ? (
                <p
                  id="quick-task-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {quickFieldError}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Leave milestone blank to place the task under Ungrouped.
                </p>
              )}
            </div>
          </form>

          {tasks.length === 0 && !tasksLoadError ? (
            <div className="rounded-xl border border-border bg-card px-8 py-12 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold tracking-tight text-foreground">
                No tasks in this project yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                Use the quick-add bar above to create tasks and group them by
                milestone label. Completed tasks update this project&apos;s
                progress bar automatically.
              </p>
              <button
                type="button"
                onClick={() => quickTitleRef.current?.focus()}
                className="mt-5 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add your first project task</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {openMilestoneGroups.length > 0 ? (
                <div className="space-y-6">
                  {openMilestoneGroups.map((group) => {
                    const allGroup = allMilestoneGroupsByKey.get(group.key);
                    const hasCompletedInMilestone =
                      allGroup !== undefined && allGroup.doneCount > 0;
                    return (
                      <section
                        key={group.key}
                        aria-label={
                          group.isUngrouped
                            ? "Ungrouped open tasks"
                            : `Milestone ${group.label}`
                        }
                        className="space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <Milestone
                              className="h-4 w-4 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <h2 className="truncate text-sm font-semibold text-foreground">
                              {group.label}
                            </h2>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {group.tasks.length} open
                              {hasCompletedInMilestone
                                ? ` · ${allGroup.doneCount}/${allGroup.totalCount} done`
                                : ""}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setTaskModal({
                                open: true,
                                mode: "create",
                                task: null,
                                defaultMilestone: group.isUngrouped
                                  ? null
                                  : group.label,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {group.isUngrouped
                                ? "Add task"
                                : "Add to milestone"}
                            </span>
                          </button>
                        </div>

                        <div className="space-y-2">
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
                              showMilestoneBadge={false}
                              isToggling={Boolean(togglingTaskIds[task.id])}
                              onQuickToggle={handleQuickToggle}
                              onEdit={(item) =>
                                setTaskModal({
                                  open: true,
                                  mode: "edit",
                                  task: item,
                                  defaultMilestone: null,
                                })
                              }
                              onDelete={(item) => setDeleteTaskTarget(item)}
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : tasks.length > 0 ? (
                <div className="rounded-xl border border-border bg-card px-6 py-8 text-center">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
                    {completedTasks.length > 0 ? (
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Archive className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-foreground">
                    {completedTasks.length > 0
                      ? "All tasks completed"
                      : "No open tasks"}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                    {completedTasks.length > 0
                      ? "Every active task in this project is done. Add a follow-up task above or expand Completed below to review finished work."
                      : "All tasks in this project are archived. Add a new task above or expand Archived below."}
                  </p>
                </div>
              ) : null}

              {completedTasks.length > 0 ? (
                <section
                  aria-label="Completed tasks"
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  <button
                    type="button"
                    aria-expanded={showCompleted}
                    aria-controls="project-completed-tasks-panel"
                    onClick={() => setShowCompleted((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
                          showCompleted && "rotate-90",
                        )}
                        aria-hidden="true"
                      />
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span>Completed ({completedTasks.length})</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {showCompleted ? "Hide" : "Show"}
                    </span>
                  </button>

                  {showCompleted ? (
                    <div
                      id="project-completed-tasks-panel"
                      className="space-y-2 border-t border-border bg-background/40 p-3"
                    >
                      {completedTasks.map((task) => (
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
                              defaultMilestone: null,
                            })
                          }
                          onDelete={(item) => setDeleteTaskTarget(item)}
                        />
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {archivedTasks.length > 0 ? (
                <section
                  aria-label="Archived tasks"
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  <button
                    type="button"
                    aria-expanded={showArchived}
                    aria-controls="project-archived-tasks-panel"
                    onClick={() => setShowArchived((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 shrink-0 transition-transform duration-150",
                          showArchived && "rotate-90",
                        )}
                        aria-hidden="true"
                      />
                      <Archive
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Archived ({archivedTasks.length})</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {showArchived ? "Hide" : "Show"}
                    </span>
                  </button>

                  {showArchived ? (
                    <div
                      id="project-archived-tasks-panel"
                      className="space-y-2 border-t border-border bg-background/40 p-3"
                    >
                      {archivedTasks.map((task) => (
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
                              defaultMilestone: null,
                            })
                          }
                          onDelete={(item) => setDeleteTaskTarget(item)}
                        />
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>
          )}
        </div>

        <DocumentSyncPanel
          projectId={project.id}
          timezone={timezone}
          isOffline={isOffline}
          onProjectTasksChanged={() => {
            void handleRefreshTasksAfterSync();
          }}
        />
      </div>

      {editProjectOpen ? (
        <ProjectModal
          key={`edit-project-${project.id}`}
          open={editProjectOpen}
          onClose={() => setEditProjectOpen(false)}
          mode="edit"
          goals={goals}
          lifeAreas={lifeAreas}
          initialProject={project}
          onSaved={(saved) => handleProjectUpdated(saved)}
          onRequestDelete={() => setDeleteProjectOpen(true)}
        />
      ) : null}

      {deleteProjectOpen ? (
        <DeleteProjectDialog
          key={`delete-project-${project.id}`}
          open={deleteProjectOpen}
          project={project}
          onClose={() => setDeleteProjectOpen(false)}
          onDeleted={handleProjectDeleted}
        />
      ) : null}

      {taskModal.open ? (
        <TaskModal
          key={`${taskModal.mode}-${taskModal.task?.id ?? "new"}-${taskModal.defaultMilestone ?? "none"}`}
          open={taskModal.open}
          onClose={() =>
            setTaskModal({
              open: false,
              mode: "create",
              task: null,
              defaultMilestone: null,
            })
          }
          mode={taskModal.mode}
          goals={goals}
          projects={projects}
          initialTask={taskModal.task}
          defaultProjectId={project.id}
          defaultMilestoneLabel={taskModal.defaultMilestone}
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
