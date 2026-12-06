"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDot,
  Flame,
  FolderKanban,
  Info,
  Link2,
  ListTodo,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  WifiOff,
  X,
} from "lucide-react";

import { DeleteGoalDialog } from "@/components/goals/DeleteGoalDialog";
import { GoalModal } from "@/components/goals/GoalModal";
import { DeleteHabitDialog } from "@/components/habits/DeleteHabitDialog";
import { HabitModal } from "@/components/habits/HabitModal";
import { DeleteProjectDialog } from "@/components/projects/DeleteProjectDialog";
import { ProjectModal } from "@/components/projects/ProjectModal";
import { DeleteTaskDialog } from "@/components/tasks/DeleteTaskDialog";
import { TaskModal } from "@/components/tasks/TaskModal";
import { TaskRow } from "@/components/tasks/TaskRow";
import {
  ProgressRing,
  type ProgressRingTone,
} from "@/components/ui/ProgressRing";
import {
  compareDates,
  isLocalDate,
  type LocalDate,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import type { ProjectStatus } from "@/lib/domain/goal-progress";
import { buildGoalDetailSnapshot } from "@/lib/goals/goal-detail-helpers";
import {
  formatLocalDateDisplay,
  normalizeGoalRecord,
  resolveEffectiveGoalPercent,
  type GoalProgressSummary,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import {
  normalizeHabitRecord,
  type GoalOption as HabitGoalOption,
  type HabitGoalRecord,
  type HabitLogRecord,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  extractMilestoneLabels,
  normalizeProjectRecord,
  normalizeTaskRecord,
  type GoalOption as ProjectGoalOption,
  type LifeAreaOption,
  type ProjectCompletionStats,
  type ProjectOption,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  goalProgressUpdateSchema,
  goalSchema,
  mapGoalError,
  type GoalProgressMode,
  type GoalStatus,
} from "@/lib/validation/goals";
import {
  habitGoalLinkSchema,
  habitLogToggleSchema,
  isDuplicateKeyError,
  mapHabitError,
} from "@/lib/validation/habits";
import {
  normalizeHexColor,
  type MappedCrudError,
} from "@/lib/validation/life-areas";
import {
  mapProjectError,
  projectGoalLinkSchema,
} from "@/lib/validation/projects";
import {
  buildQuickToggleUpdate,
  mapTaskError,
  quickGoalTaskSchema,
  TASK_TITLE_MAX,
  taskGoalLinkSchema,
  type TaskPriority,
} from "@/lib/validation/tasks";

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface GoalDetailWorkspaceProps {
  readonly initialGoal: GoalRecord;
  readonly initialLifeAreas: readonly LifeAreaRecord[];
  readonly initialAllGoals: readonly GoalRecord[];
  readonly initialProjects: readonly ProjectRecord[];
  readonly initialTasks: readonly TaskRecord[];
  readonly initialHabits: readonly HabitRecord[];
  readonly initialHabitGoals: readonly HabitGoalRecord[];
  readonly initialHabitLogs: readonly HabitLogRecord[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
  readonly secondaryWarning: string | null;
}

const GOAL_SELECT_COLUMNS =
  "id, life_area_id, title, status, target_date, progress_mode, manual_progress, created_at, updated_at";

const PROJECT_SELECT_COLUMNS =
  "id, title, status, target_date, goal_id, life_area_id, created_at, updated_at";

const TASK_SELECT_COLUMNS =
  "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at";

const HABIT_SELECT_COLUMNS =
  "id, title, schedule_type, days_of_week, target_per_week, archived_at, created_at, updated_at";

const GOAL_STATUS_META: Record<
  GoalStatus,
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

const PROJECT_STATUS_META: Record<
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

const EMPTY_PROJECT_STATS: ProjectCompletionStats = {
  percent: 0,
  doneCount: 0,
  totalCount: 0,
  archivedCount: 0,
};

function buildDeliverableBreakdown(
  goal: GoalRecord,
  summary: GoalProgressSummary,
): string {
  if (goal.progress_mode === "manual") {
    return `Manual override (Auto: ${summary.autoPercent}%)`;
  }

  const parts: string[] = [];
  if (summary.projectsTotal > 0) {
    parts.push(
      `${summary.projectsCompleted}/${summary.projectsTotal} ${
        summary.projectsTotal === 1 ? "project" : "projects"
      } completed`,
    );
  }
  if (summary.directTasksTotal > 0) {
    parts.push(
      `${summary.directTasksDone}/${summary.directTasksTotal} standalone ${
        summary.directTasksTotal === 1 ? "task" : "tasks"
      } done`,
    );
  }

  if (parts.length === 0) {
    return "No active projects or standalone tasks yet. Link or create deliverables below to track progress automatically.";
  }

  return parts.join(" · ");
}

export function GoalDetailWorkspace({
  initialGoal,
  initialLifeAreas,
  initialAllGoals,
  initialProjects,
  initialTasks,
  initialHabits,
  initialHabitGoals,
  initialHabitLogs,
  today,
  weekStartsOn,
  secondaryWarning,
}: GoalDetailWorkspaceProps) {
  const router = useRouter();
  const quickTaskTitleRef = useRef<HTMLInputElement>(null);
  const projectLinkTriggerRef = useRef<HTMLButtonElement>(null);
  const projectLinkSelectRef = useRef<HTMLSelectElement>(null);
  const projectLinkCloseRef = useRef<HTMLButtonElement>(null);
  const taskLinkTriggerRef = useRef<HTMLButtonElement>(null);
  const taskLinkSelectRef = useRef<HTMLSelectElement>(null);
  const taskLinkCloseRef = useRef<HTMLButtonElement>(null);
  const habitLinkTriggerRef = useRef<HTMLButtonElement>(null);
  const habitLinkSelectRef = useRef<HTMLSelectElement>(null);
  const habitLinkCloseRef = useRef<HTMLButtonElement>(null);

  // Synced client state
  const [goal, setGoal] = useState<GoalRecord>(initialGoal);
  const [allGoals, setAllGoals] = useState<GoalRecord[]>(() => [
    ...initialAllGoals,
  ]);
  const [projects, setProjects] = useState<ProjectRecord[]>(() => [
    ...initialProjects,
  ]);
  const [tasks, setTasks] = useState<TaskRecord[]>(() => [...initialTasks]);
  const [habits, setHabits] = useState<HabitRecord[]>(() => [...initialHabits]);
  const [habitGoals, setHabitGoals] = useState<HabitGoalRecord[]>(() => [
    ...initialHabitGoals,
  ]);
  const [habitLogs, setHabitLogs] = useState<HabitLogRecord[]>(() => [
    ...initialHabitLogs,
  ]);

  const [prevInitialGoal, setPrevInitialGoal] = useState(initialGoal);
  const [prevInitialAllGoals, setPrevInitialAllGoals] =
    useState(initialAllGoals);
  const [prevInitialProjects, setPrevInitialProjects] =
    useState(initialProjects);
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  const [prevInitialHabits, setPrevInitialHabits] = useState(initialHabits);
  const [prevInitialHabitGoals, setPrevInitialHabitGoals] =
    useState(initialHabitGoals);
  const [prevInitialHabitLogs, setPrevInitialHabitLogs] =
    useState(initialHabitLogs);

  if (prevInitialGoal !== initialGoal) {
    setPrevInitialGoal(initialGoal);
    setGoal(initialGoal);
  }
  if (prevInitialAllGoals !== initialAllGoals) {
    setPrevInitialAllGoals(initialAllGoals);
    setAllGoals([...initialAllGoals]);
  }
  if (prevInitialProjects !== initialProjects) {
    setPrevInitialProjects(initialProjects);
    setProjects([...initialProjects]);
  }
  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks([...initialTasks]);
  }
  if (prevInitialHabits !== initialHabits) {
    setPrevInitialHabits(initialHabits);
    setHabits([...initialHabits]);
  }
  if (prevInitialHabitGoals !== initialHabitGoals) {
    setPrevInitialHabitGoals(initialHabitGoals);
    setHabitGoals([...initialHabitGoals]);
  }
  if (prevInitialHabitLogs !== initialHabitLogs) {
    setPrevInitialHabitLogs(initialHabitLogs);
    setHabitLogs([...initialHabitLogs]);
  }

  // Network & feedback
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });

  // Goal actions & progress state
  const [isArchivingGoal, setIsArchivingGoal] = useState(false);
  const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);
  const [manualDraftState, setManualDraftState] = useState<{
    readonly base: number;
    readonly value: number;
  } | null>(null);

  // Quick-link select state
  const [isProjectLinkOpen, setIsProjectLinkOpen] = useState(false);
  const [selectedLinkProjectId, setSelectedLinkProjectId] = useState("");
  const [isLinkingProject, setIsLinkingProject] = useState(false);
  const [unlinkingProjectIds, setUnlinkingProjectIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

  const [isTaskLinkOpen, setIsTaskLinkOpen] = useState(false);
  const [selectedLinkTaskId, setSelectedLinkTaskId] = useState("");
  const [isLinkingTask, setIsLinkingTask] = useState(false);
  const [togglingTaskIds, setTogglingTaskIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [unlinkingTaskIds, setUnlinkingTaskIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

  // Quick-add standalone task form state
  const [quickTaskTitle, setQuickTaskTitle] = useState("");
  const [quickTaskPriority, setQuickTaskPriority] =
    useState<TaskPriority>("medium");
  const [quickTaskDueDate, setQuickTaskDueDate] = useState("");
  const [quickTaskFieldError, setQuickTaskFieldError] = useState<string | null>(
    null,
  );
  const [isQuickAddingTask, setIsQuickAddingTask] = useState(false);

  // Habit linking & check-in state
  const [isHabitLinkOpen, setIsHabitLinkOpen] = useState(false);
  const [selectedLinkHabitId, setSelectedLinkHabitId] = useState("");
  const [isLinkingHabit, setIsLinkingHabit] = useState(false);
  const [togglingHabitIds, setTogglingHabitIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [unlinkingHabitIds, setUnlinkingHabitIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

  // Modals
  const [editGoalOpen, setEditGoalOpen] = useState(false);
  const [deleteGoalOpen, setDeleteGoalOpen] = useState(false);

  const [projectModal, setProjectModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    project: ProjectRecord | null;
    openKey: number;
  }>({ open: false, mode: "create", project: null, openKey: 0 });
  const [deleteProjectTarget, setDeleteProjectTarget] =
    useState<ProjectRecord | null>(null);

  const [taskModal, setTaskModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    task: TaskRecord | null;
    openKey: number;
  }>({ open: false, mode: "create", task: null, openKey: 0 });
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<TaskRecord | null>(
    null,
  );

  const [habitModal, setHabitModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    habit: HabitRecord | null;
    openKey: number;
  }>({ open: false, mode: "create", habit: null, openKey: 0 });
  const [deleteHabitTarget, setDeleteHabitTarget] =
    useState<HabitRecord | null>(null);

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

  useEffect(() => {
    if (!isProjectLinkOpen) return;
    (projectLinkSelectRef.current ?? projectLinkCloseRef.current)?.focus();
  }, [isProjectLinkOpen]);

  useEffect(() => {
    if (!isTaskLinkOpen) return;
    (taskLinkSelectRef.current ?? taskLinkCloseRef.current)?.focus();
  }, [isTaskLinkOpen]);

  useEffect(() => {
    if (!isHabitLinkOpen) return;
    (habitLinkSelectRef.current ?? habitLinkCloseRef.current)?.focus();
  }, [isHabitLinkOpen]);

  // Derived snapshot & lookup maps
  const snapshot = useMemo(
    () =>
      buildGoalDetailSnapshot({
        goal,
        allGoals,
        projects,
        tasks,
        habits,
        habitGoals,
        habitLogs,
        today,
        weekStartsOn,
      }),
    [
      goal,
      allGoals,
      projects,
      tasks,
      habits,
      habitGoals,
      habitLogs,
      today,
      weekStartsOn,
    ],
  );

  const lifeAreasById = useMemo(
    () => new Map(initialLifeAreas.map((area) => [area.id, area])),
    [initialLifeAreas],
  );

  const allGoalsById = useMemo(() => {
    const map = new Map<string, GoalRecord>();
    for (const item of allGoals) {
      map.set(item.id, item);
    }
    map.set(goal.id, goal);
    return map;
  }, [allGoals, goal]);

  const projectsById = useMemo(
    () => new Map(projects.map((item) => [item.id, item])),
    [projects],
  );

  const projectGoalOptions = useMemo<ProjectGoalOption[]>(
    () =>
      allGoals.map((item) => ({
        id: item.id,
        title: item.title,
        life_area_id: item.life_area_id,
        status: item.status,
      })),
    [allGoals],
  );

  const projectOptions = useMemo<ProjectOption[]>(
    () =>
      projects.map((item) => ({
        id: item.id,
        title: item.title,
        goal_id: item.goal_id,
        status: item.status,
      })),
    [projects],
  );

  const lifeAreaOptions = useMemo<LifeAreaOption[]>(
    () =>
      initialLifeAreas.map((area) => ({
        id: area.id,
        name: area.name,
        color: area.color,
        sort_order: area.sort_order,
      })),
    [initialLifeAreas],
  );

  const habitGoalOptions = useMemo<HabitGoalOption[]>(
    () =>
      allGoals.map((item) => {
        const area = lifeAreasById.get(item.life_area_id);
        return {
          id: item.id,
          life_area_id: item.life_area_id,
          title: item.title,
          status: item.status,
          life_area_name: area?.name ?? "Life Area",
          life_area_color: area?.color ?? null,
          life_area_sort_order: area?.sort_order ?? 9999,
        };
      }),
    [allGoals, lifeAreasById],
  );

  const milestoneSuggestions = useMemo(
    () => extractMilestoneLabels(tasks),
    [tasks],
  );

  const currentLifeArea = lifeAreasById.get(goal.life_area_id) ?? null;
  const accentColor = normalizeHexColor(currentLifeArea?.color);
  const goalStatusMeta = GOAL_STATUS_META[goal.status];

  const hasValidGoalTargetDate =
    goal.target_date !== null && isLocalDate(goal.target_date);
  const isGoalPastTarget =
    goal.status === "active" &&
    hasValidGoalTargetDate &&
    goal.target_date !== null &&
    compareDates(goal.target_date, today) < 0;

  // Dual-meter progress calculations
  const savedManual = goal.manual_progress ?? snapshot.summary.autoPercent;
  const draftManual =
    manualDraftState !== null && manualDraftState.base === savedManual
      ? manualDraftState.value
      : savedManual;
  const effectiveDeliverablePercent =
    goal.progress_mode === "manual"
      ? draftManual
      : resolveEffectiveGoalPercent(goal, snapshot.summary);
  const isManualDirty =
    goal.progress_mode === "manual" &&
    draftManual !== (goal.manual_progress ?? 0);
  const deliverableBreakdown = buildDeliverableBreakdown(goal, snapshot.summary);

  // Selected quick-link options (auto-resets cleanly if the chosen item leaves linkable list)
  const selectedLinkProjectOption =
    snapshot.linkableProjects.find(
      (item) => item.project.id === selectedLinkProjectId,
    ) ?? null;
  const selectedLinkTaskOption =
    snapshot.linkableTasks.find((item) => item.task.id === selectedLinkTaskId) ??
    null;
  const selectedLinkHabitOption =
    snapshot.linkableHabits.find(
      (item) => item.habit.id === selectedLinkHabitId,
    ) ?? null;

  // --- Goal Handlers ---

  function syncUpdatedGoal(updatedGoal: GoalRecord) {
    setGoal(updatedGoal);
    setAllGoals((prev) =>
      prev.some((item) => item.id === updatedGoal.id)
        ? prev.map((item) => (item.id === updatedGoal.id ? updatedGoal : item))
        : [...prev, updatedGoal],
    );
  }

  function handleGoalSaved(savedGoal: GoalRecord) {
    syncUpdatedGoal(savedGoal);
    setFeedback({
      kind: "success",
      message: `Updated goal "${savedGoal.title}".`,
    });
    router.refresh();
  }

  function handleGoalDeleted() {
    router.push("/goals");
    router.refresh();
  }

  async function handleToggleArchiveGoal() {
    if (isArchivingGoal) return;
    setFeedback({ kind: "idle" });

    const isCurrentlyArchived = goal.status === "archived";
    const nextStatus: GoalStatus = isCurrentlyArchived ? "active" : "archived";

    const parsed = goalSchema.safeParse({
      title: goal.title,
      life_area_id: goal.life_area_id,
      status: nextStatus,
      target_date: goal.target_date,
      progress_mode: goal.progress_mode,
      manual_progress:
        goal.progress_mode === "manual"
          ? (goal.manual_progress ?? snapshot.summary.autoPercent)
          : goal.manual_progress,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Check the goal details before changing its status.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message: `You appear to be offline. Reconnect to the internet to ${isCurrentlyArchived ? "restore" : "archive"} this goal.`,
      });
      return;
    }

    setIsArchivingGoal(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("goals")
        .update({ status: parsed.data.status })
        .eq("id", goal.id)
        .select(GOAL_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapGoalError(error, "update", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const updatedGoal = normalizeGoalRecord(data);
      syncUpdatedGoal(updatedGoal);
      setFeedback({
        kind: "success",
        message: isCurrentlyArchived
          ? `Restored "${updatedGoal.title}" to active goals.`
          : `Archived "${updatedGoal.title}".`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapGoalError(error, "update", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsArchivingGoal(false);
    }
  }

  async function handleQuickProgressChange(
    nextMode: GoalProgressMode,
    nextManualProgress: number | null,
  ) {
    if (isUpdatingProgress) return;
    setFeedback({ kind: "idle" });

    const parsed = goalProgressUpdateSchema.safeParse({
      progress_mode: nextMode,
      manual_progress: nextManualProgress,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Enter a valid progress percentage from 0 to 100.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to update goal progress.",
      });
      return;
    }

    setIsUpdatingProgress(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("goals")
        .update({
          progress_mode: parsed.data.progress_mode,
          manual_progress: parsed.data.manual_progress,
        })
        .eq("id", goal.id)
        .select(GOAL_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapGoalError(error, "progress", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const updatedGoal = normalizeGoalRecord(data);
      syncUpdatedGoal(updatedGoal);
      setManualDraftState(null);
      setFeedback({
        kind: "success",
        message:
          updatedGoal.progress_mode === "manual"
            ? `Saved manual progress (${updatedGoal.manual_progress ?? 0}%).`
            : "Switched deliverable progress back to automatic calculation.",
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapGoalError(error, "progress", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsUpdatingProgress(false);
    }
  }

  // --- Project Handlers ---

  async function handleLinkExistingProject(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!selectedLinkProjectOption || isLinkingProject) return;
    setFeedback({ kind: "idle" });

    const parsed = projectGoalLinkSchema.safeParse({
      project_id: selectedLinkProjectOption.project.id,
      goal_id: goal.id,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Choose a valid project to link to this goal.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to link a project.",
      });
      return;
    }

    const wasMove = selectedLinkProjectOption.willMoveFromOtherGoal;
    const previousGoalTitle = selectedLinkProjectOption.currentGoalTitle;

    setIsLinkingProject(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("projects")
        .update({ goal_id: parsed.data.goal_id })
        .eq("id", parsed.data.project_id)
        .select(PROJECT_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapProjectError(error, "update", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const updatedProject = normalizeProjectRecord(data);
      setProjects((prev) =>
        prev.map((item) =>
          item.id === updatedProject.id ? updatedProject : item,
        ),
      );
      setSelectedLinkProjectId("");
      setIsProjectLinkOpen(false);
      setFeedback({
        kind: "success",
        message: wasMove
          ? `Moved project "${updatedProject.title}" from ${
              previousGoalTitle ? `"${previousGoalTitle}"` : "its previous goal"
            } to this goal.`
          : `Linked project "${updatedProject.title}" to this goal.`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapProjectError(error, "update", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsLinkingProject(false);
    }
  }

  async function handleUnlinkProject(projectToUnlink: ProjectRecord) {
    if (unlinkingProjectIds[projectToUnlink.id]) return;
    setFeedback({ kind: "idle" });

    const parsed = projectGoalLinkSchema.safeParse({
      project_id: projectToUnlink.id,
      goal_id: null,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Unable to unlink this project right now.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to unlink this project.",
      });
      return;
    }

    setUnlinkingProjectIds((prev) => ({ ...prev, [projectToUnlink.id]: true }));
    try {
      const supabase = createBrowserSupabaseClient();
      // Only clear the link if the project still belongs to this goal: if another tab moved it
      // to a different goal in the meantime, unlinking here must not detach it from that goal.
      const { data, error } = await supabase
        .from("projects")
        .update({ goal_id: parsed.data.goal_id })
        .eq("id", parsed.data.project_id)
        .eq("goal_id", goal.id)
        .select(PROJECT_SELECT_COLUMNS)
        .maybeSingle();

      if (error) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapProjectError(error, "update", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      if (!data) {
        setFeedback({
          kind: "error",
          message: `Project "${projectToUnlink.title}" is no longer linked to this goal, so nothing was changed. Showing the latest links.`,
        });
        router.refresh();
        return;
      }

      const updatedProject = normalizeProjectRecord(data);
      setProjects((prev) =>
        prev.map((item) =>
          item.id === updatedProject.id ? updatedProject : item,
        ),
      );
      setFeedback({
        kind: "success",
        message: `Unlinked project "${updatedProject.title}" from this goal. The project and its tasks remain intact.`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapProjectError(error, "update", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setUnlinkingProjectIds((prev) => {
        const next = { ...prev };
        delete next[projectToUnlink.id];
        return next;
      });
    }
  }

  function handleProjectSaved(
    savedProject: ProjectRecord,
    mode: "create" | "edit",
  ) {
    setProjects((prev) =>
      mode === "edit"
        ? prev.map((item) =>
            item.id === savedProject.id ? savedProject : item,
          )
        : [...prev, savedProject],
    );

    if (savedProject.goal_id !== goal.id) {
      setFeedback({
        kind: "success",
        message:
          mode === "edit"
            ? `Updated project "${savedProject.title}" and moved it out of this goal.`
            : `Created project "${savedProject.title}" (not linked to this goal).`,
      });
    } else {
      setFeedback({
        kind: "success",
        message:
          mode === "edit"
            ? `Updated project "${savedProject.title}".`
            : `Created project "${savedProject.title}" linked to this goal.`,
      });
    }
    router.refresh();
  }

  function handleProjectDeleted(projectId: string) {
    const removed = projects.find((item) => item.id === projectId);
    setProjects((prev) => prev.filter((item) => item.id !== projectId));
    // Mirror DB ON DELETE SET NULL on tasks.project_id so rollup & standalone lists stay exact.
    setTasks((prev) =>
      prev.map((task) =>
        task.project_id === projectId ? { ...task, project_id: null } : task,
      ),
    );
    setFeedback({
      kind: "success",
      message: removed
        ? `Deleted project "${removed.title}".`
        : "Project deleted.",
    });
    router.refresh();
  }

  // --- Standalone Task Handlers ---

  async function handleQuickAddTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuickTaskFieldError(null);
    setFeedback({ kind: "idle" });

    const parsed = quickGoalTaskSchema.safeParse({
      title: quickTaskTitle,
      priority: quickTaskPriority,
      due_date: quickTaskDueDate.trim() === "" ? null : quickTaskDueDate.trim(),
      goal_id: goal.id,
    });

    if (!parsed.success) {
      setQuickTaskFieldError(
        parsed.error.issues[0]?.message ??
          "Check the task fields and try again.",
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

    setIsQuickAddingTask(true);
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
          goal_id: parsed.data.goal_id,
          project_id: null,
          milestone_label: null,
        })
        .select(TASK_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapTaskError(error, "create", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const created = normalizeTaskRecord(data);
      setTasks((prev) => [...prev, created]);
      setQuickTaskTitle("");
      setQuickTaskDueDate("");
      setQuickTaskPriority("medium");
      setFeedback({
        kind: "success",
        message: `Added standalone task "${created.title}".`,
      });
      quickTaskTitleRef.current?.focus();
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "create", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsQuickAddingTask(false);
    }
  }

  async function handleLinkExistingTask(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!selectedLinkTaskOption || isLinkingTask) return;
    setFeedback({ kind: "idle" });

    const parsed = taskGoalLinkSchema.safeParse({
      task_id: selectedLinkTaskOption.task.id,
      goal_id: goal.id,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Choose a valid task to link to this goal.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to link a task.",
      });
      return;
    }

    const wasMove = selectedLinkTaskOption.willMoveFromOtherGoal;
    const previousGoalTitle = selectedLinkTaskOption.currentGoalTitle;

    setIsLinkingTask(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("tasks")
        .update({ goal_id: parsed.data.goal_id })
        .eq("id", parsed.data.task_id)
        .select(TASK_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapTaskError(error, "update", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const updatedTask = normalizeTaskRecord(data);
      setTasks((prev) =>
        prev.map((item) => (item.id === updatedTask.id ? updatedTask : item)),
      );
      setSelectedLinkTaskId("");
      setIsTaskLinkOpen(false);
      setFeedback({
        kind: "success",
        message: wasMove
          ? `Moved task "${updatedTask.title}" from ${
              previousGoalTitle ? `"${previousGoalTitle}"` : "its previous goal"
            } to this goal.`
          : `Linked task "${updatedTask.title}" to this goal.`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "update", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsLinkingTask(false);
    }
  }

  async function handleQuickToggleTask(task: TaskRecord) {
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
        return;
      }

      const updatedTask = normalizeTaskRecord(data);
      setTasks((prev) =>
        prev.map((item) => (item.id === updatedTask.id ? updatedTask : item)),
      );
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "toggle", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setTogglingTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }

  async function handleUnlinkTask(taskToUnlink: TaskRecord) {
    if (unlinkingTaskIds[taskToUnlink.id]) return;
    setFeedback({ kind: "idle" });

    const parsed = taskGoalLinkSchema.safeParse({
      task_id: taskToUnlink.id,
      goal_id: null,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Unable to unlink this task right now.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to unlink this task.",
      });
      return;
    }

    setUnlinkingTaskIds((prev) => ({ ...prev, [taskToUnlink.id]: true }));
    try {
      const supabase = createBrowserSupabaseClient();
      // Only clear the link if the task still belongs to this goal (see handleUnlinkProject).
      const { data, error } = await supabase
        .from("tasks")
        .update({ goal_id: parsed.data.goal_id })
        .eq("id", parsed.data.task_id)
        .eq("goal_id", goal.id)
        .select(TASK_SELECT_COLUMNS)
        .maybeSingle();

      if (error) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapTaskError(error, "update", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      if (!data) {
        setFeedback({
          kind: "error",
          message: `Task "${taskToUnlink.title}" is no longer linked to this goal, so nothing was changed. Showing the latest links.`,
        });
        router.refresh();
        return;
      }

      const updatedTask = normalizeTaskRecord(data);
      setTasks((prev) =>
        prev.map((item) => (item.id === updatedTask.id ? updatedTask : item)),
      );
      setFeedback({
        kind: "success",
        message: `Unlinked task "${updatedTask.title}" from this goal. The task remains intact in Tasks.`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "update", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setUnlinkingTaskIds((prev) => {
        const next = { ...prev };
        delete next[taskToUnlink.id];
        return next;
      });
    }
  }

  function handleTaskSaved(savedTask: TaskRecord, mode: "create" | "edit") {
    setTasks((prev) =>
      mode === "edit"
        ? prev.map((item) => (item.id === savedTask.id ? savedTask : item))
        : [...prev, savedTask],
    );

    const isInsideLinkedProject =
      savedTask.project_id !== null &&
      snapshot.linkedProjectIds.has(savedTask.project_id);

    if (isInsideLinkedProject) {
      setFeedback({
        kind: "success",
        message: `Saved task "${savedTask.title}". It now rolls up automatically through its linked project.`,
      });
    } else if (savedTask.goal_id !== goal.id) {
      setFeedback({
        kind: "success",
        message:
          mode === "edit"
            ? `Updated task "${savedTask.title}" and moved it out of this goal.`
            : `Created task "${savedTask.title}" (not linked to this goal).`,
      });
    } else {
      setFeedback({
        kind: "success",
        message:
          mode === "edit"
            ? `Updated task "${savedTask.title}".`
            : `Created task "${savedTask.title}".`,
      });
    }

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

  // --- Habit Handlers ---

  function replaceHabitLinks(habitId: string, nextGoalIds: readonly string[]) {
    setHabitGoals((prev) => [
      ...prev.filter((link) => link.habit_id !== habitId),
      ...nextGoalIds.map((goalId) => ({ habit_id: habitId, goal_id: goalId })),
    ]);
  }

  async function handleLinkExistingHabit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!selectedLinkHabitOption || isLinkingHabit) return;
    setFeedback({ kind: "idle" });

    const parsed = habitGoalLinkSchema.safeParse({
      habit_id: selectedLinkHabitOption.habit.id,
      goal_id: goal.id,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Choose a valid habit to link to this goal.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to link a habit.",
      });
      return;
    }

    const habitTitle = selectedLinkHabitOption.habit.title;

    setIsLinkingHabit(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.from("habit_goals").insert({
        habit_id: parsed.data.habit_id,
        goal_id: parsed.data.goal_id,
      });

      if (error && !isDuplicateKeyError(error)) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapHabitError(error, "links", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      setHabitGoals((prev) => {
        const alreadyExists = prev.some(
          (link) =>
            link.habit_id === parsed.data.habit_id &&
            link.goal_id === parsed.data.goal_id,
        );
        if (alreadyExists) return prev;
        return [
          ...prev,
          { habit_id: parsed.data.habit_id, goal_id: parsed.data.goal_id },
        ];
      });
      setSelectedLinkHabitId("");
      setIsHabitLinkOpen(false);
      setFeedback({
        kind: "success",
        message: `Linked habit "${habitTitle}" to this goal.`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapHabitError(error, "links", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setIsLinkingHabit(false);
    }
  }

  async function handleUnlinkHabit(habitToUnlink: HabitRecord) {
    if (unlinkingHabitIds[habitToUnlink.id]) return;
    setFeedback({ kind: "idle" });

    const parsed = habitGoalLinkSchema.safeParse({
      habit_id: habitToUnlink.id,
      goal_id: goal.id,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Unable to unlink this habit right now.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to unlink this habit.",
      });
      return;
    }

    setUnlinkingHabitIds((prev) => ({ ...prev, [habitToUnlink.id]: true }));
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase
        .from("habit_goals")
        .delete()
        .eq("habit_id", parsed.data.habit_id)
        .eq("goal_id", parsed.data.goal_id);

      if (error) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapHabitError(error, "links", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      setHabitGoals((prev) =>
        prev.filter(
          (link) =>
            !(
              link.habit_id === parsed.data.habit_id &&
              link.goal_id === parsed.data.goal_id
            ),
        ),
      );
      setFeedback({
        kind: "success",
        message: `Unlinked habit "${habitToUnlink.title}" from this goal. The habit, its check-in history, and any other goal links remain intact.`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapHabitError(error, "links", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setUnlinkingHabitIds((prev) => {
        const next = { ...prev };
        delete next[habitToUnlink.id];
        return next;
      });
    }
  }

  async function handleToggleHabitCheckIn(
    habit: HabitRecord,
    currentlyDone: boolean,
  ) {
    if (habit.archived_at !== null || togglingHabitIds[habit.id]) return;
    setFeedback({ kind: "idle" });

    const parsed = habitLogToggleSchema.safeParse({
      habit_id: habit.id,
      completed_date: today,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message: "Unable to record today's check-in. Reload and try again.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save today's check-in.",
      });
      return;
    }

    setTogglingHabitIds((prev) => ({ ...prev, [habit.id]: true }));
    try {
      const supabase = createBrowserSupabaseClient();
      const online = () =>
        typeof navigator === "undefined" ? true : navigator.onLine;

      if (!currentlyDone) {
        const { data, error } = await supabase
          .from("habit_logs")
          .insert({
            habit_id: parsed.data.habit_id,
            completed_date: parsed.data.completed_date,
          })
          .select("id, habit_id, completed_date")
          .single();

        if (error) {
          if (isDuplicateKeyError(error)) {
            setHabitLogs((prev) => {
              const alreadyExists = prev.some(
                (log) =>
                  log.habit_id === habit.id && log.completed_date === today,
              );
              if (alreadyExists) return prev;
              return [
                ...prev,
                {
                  id: `existing-${habit.id}-${today}`,
                  habit_id: habit.id,
                  completed_date: today,
                },
              ];
            });
            router.refresh();
            return;
          }

          const mapped = mapHabitError(error, "checkin", online());
          setFeedback({ kind: mapped.kind, message: mapped.message });
          return;
        }

        if (data && isLocalDate(data.completed_date)) {
          setHabitLogs((prev) => {
            const exists = prev.some(
              (log) =>
                log.habit_id === data.habit_id &&
                log.completed_date === data.completed_date,
            );
            if (exists) return prev;
            return [
              ...prev,
              {
                id: data.id,
                habit_id: data.habit_id,
                completed_date: data.completed_date,
              },
            ];
          });
        }

        router.refresh();
      } else {
        const { error } = await supabase
          .from("habit_logs")
          .delete()
          .eq("habit_id", parsed.data.habit_id)
          .eq("completed_date", parsed.data.completed_date);

        if (error) {
          const mapped = mapHabitError(error, "checkin", online());
          setFeedback({ kind: mapped.kind, message: mapped.message });
          return;
        }

        setHabitLogs((prev) =>
          prev.filter(
            (log) =>
              !(log.habit_id === habit.id && log.completed_date === today),
          ),
        );
        router.refresh();
      }
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapHabitError(error, "checkin", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setTogglingHabitIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  async function handleToggleArchiveHabit(habit: HabitRecord) {
    setFeedback({ kind: "idle" });
    const isCurrentlyArchived = habit.archived_at !== null;
    const action = isCurrentlyArchived ? "restore" : "archive";

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message: `You appear to be offline. Reconnect to the internet to ${action} this habit.`,
      });
      return;
    }

    try {
      const supabase = createBrowserSupabaseClient();
      const nextArchivedAt = isCurrentlyArchived
        ? null
        : new Date().toISOString();

      const { data, error } = await supabase
        .from("habits")
        .update({ archived_at: nextArchivedAt })
        .eq("id", habit.id)
        .select(HABIT_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapHabitError(error, action, online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const updated = normalizeHabitRecord(data);
      setHabits((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setFeedback({
        kind: "success",
        message: isCurrentlyArchived
          ? `Restored habit "${updated.title}".`
          : `Archived habit "${updated.title}".`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapHabitError(error, action, online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    }
  }

  function handleHabitSaved(params: {
    readonly habit: HabitRecord;
    readonly goalIds: readonly string[];
    readonly mode: "create" | "edit";
    readonly warning?: MappedCrudError;
  }) {
    const { habit, goalIds, mode, warning } = params;
    setHabits((prev) =>
      mode === "create"
        ? [...prev, habit]
        : prev.map((item) => (item.id === habit.id ? habit : item)),
    );
    replaceHabitLinks(habit.id, goalIds);

    if (warning) {
      setFeedback({ kind: warning.kind, message: warning.message });
    } else if (!goalIds.includes(goal.id)) {
      setFeedback({
        kind: "success",
        message:
          mode === "edit"
            ? `Updated habit "${habit.title}" and unlinked it from this goal.`
            : `Created habit "${habit.title}" (not linked to this goal).`,
      });
    } else {
      setFeedback({
        kind: "success",
        message:
          mode === "create"
            ? `Created habit "${habit.title}" linked to this goal.`
            : `Updated habit "${habit.title}".`,
      });
    }

    router.refresh();
  }

  function handleHabitPartialSync(
    habit: HabitRecord,
    reconciledGoalIds: readonly string[],
  ) {
    setHabits((prev) =>
      prev.map((item) => (item.id === habit.id ? habit : item)),
    );
    replaceHabitLinks(habit.id, reconciledGoalIds);
    router.refresh();
  }

  function handleHabitDeleted(habitId: string) {
    const removed = habits.find((item) => item.id === habitId);
    setHabits((prev) => prev.filter((item) => item.id !== habitId));
    setHabitGoals((prev) => prev.filter((link) => link.habit_id !== habitId));
    setHabitLogs((prev) => prev.filter((log) => log.habit_id !== habitId));
    setFeedback({
      kind: "success",
      message: removed
        ? `Deleted habit "${removed.title}".`
        : "Habit deleted.",
    });
    router.refresh();
  }

  const showOfflineBanner = isOffline || feedback.kind === "offline";

  return (
    <section aria-labelledby="goal-detail-heading" className="space-y-8">
      {/* Header + Option C Dual-Meter Progress Card */}
      <div className="space-y-5 border-b border-border pb-6">
        <nav aria-label="Breadcrumb">
          <Link
            href="/goals"
            className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Goals</span>
          </Link>
        </nav>

        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 space-y-2.5">
            <h1
              id="goal-detail-heading"
              className="text-2xl font-semibold tracking-tight text-foreground"
            >
              {goal.title}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium",
                  goalStatusMeta.badgeClass,
                )}
              >
                {goal.status === "active" ? (
                  <CircleDot className="h-3 w-3" aria-hidden="true" />
                ) : goal.status === "completed" ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Archive className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{goalStatusMeta.label}</span>
              </span>

              {currentLifeArea ? (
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
                  <span>{currentLifeArea.name}</span>
                </span>
              ) : null}

              {hasValidGoalTargetDate && goal.target_date ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5",
                    isGoalPastTarget
                      ? "border-destructive/35 bg-destructive/10 font-medium text-destructive"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {isGoalPastTarget ? (
                    <CalendarClock className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    Target {formatLocalDateDisplay(goal.target_date)}
                    {isGoalPastTarget ? " · Past target" : ""}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditGoalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Goal</span>
            </button>

            <button
              type="button"
              disabled={isArchivingGoal || isOffline}
              onClick={() => void handleToggleArchiveGoal()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isArchivingGoal ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : goal.status === "archived" ? (
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{goal.status === "archived" ? "Restore" : "Archive"}</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteGoalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Goal</span>
            </button>
          </div>
        </header>

        {/* Option C Dual-Meter Progress Card */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Card 1: Deliverable Progress */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-4">
              <ProgressRing
                size="lg"
                value={effectiveDeliverablePercent}
                color={accentColor}
                tone={
                  effectiveDeliverablePercent === 100 ? "success" : "primary"
                }
                ariaLabel={`${goal.title} deliverable progress`}
                ariaValueText={`${effectiveDeliverablePercent}% (${
                  goal.progress_mode === "auto" ? "Automatic" : "Manual"
                })`}
              />

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    Deliverable Progress
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                    {goal.progress_mode === "auto" ? (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <SlidersHorizontal
                        className="h-3 w-3"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {goal.progress_mode === "auto" ? "Auto" : "Manual"}
                    </span>
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {deliverableBreakdown}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex rounded-md border border-border bg-background p-0.5"
                  role="group"
                  aria-label={`Progress mode for ${goal.title}`}
                >
                  <button
                    type="button"
                    disabled={isUpdatingProgress || isOffline}
                    aria-pressed={goal.progress_mode === "auto"}
                    onClick={() => {
                      if (goal.progress_mode === "auto") return;
                      void handleQuickProgressChange(
                        "auto",
                        goal.manual_progress,
                      );
                    }}
                    className={cn(
                      "rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                      goal.progress_mode === "auto"
                        ? "bg-accent text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingProgress || isOffline}
                    aria-pressed={goal.progress_mode === "manual"}
                    onClick={() => {
                      if (goal.progress_mode === "manual") return;
                      const seedValue =
                        goal.manual_progress ?? snapshot.summary.autoPercent;
                      setManualDraftState({
                        base: savedManual,
                        value: seedValue,
                      });
                      void handleQuickProgressChange("manual", seedValue);
                    }}
                    className={cn(
                      "rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                      goal.progress_mode === "manual"
                        ? "bg-accent text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Manual
                  </button>
                </div>

                {isUpdatingProgress ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Saving…</span>
                  </span>
                ) : null}
              </div>

              {goal.progress_mode === "manual" ? (
                <div className="flex items-center gap-2.5">
                  <label htmlFor="goal-hub-manual-slider" className="sr-only">
                    Manual deliverable progress for {goal.title}
                  </label>
                  <input
                    id="goal-hub-manual-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={draftManual}
                    disabled={isUpdatingProgress || isOffline}
                    onChange={(event) =>
                      setManualDraftState({
                        base: savedManual,
                        value: Number(event.target.value),
                      })
                    }
                    aria-valuetext={`${draftManual}%`}
                    className="flex-1 cursor-pointer accent-primary disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={isUpdatingProgress || isOffline || !isManualDirty}
                    onClick={() =>
                      void handleQuickProgressChange("manual", draftManual)
                    }
                    className="shrink-0 rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Save
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Card 2: 7-Day Habit Consistency */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-4">
              <ProgressRing
                size="lg"
                value={snapshot.summary.habitConsistency7d ?? 0}
                valueText={
                  snapshot.summary.habitConsistency7d !== null
                    ? `${snapshot.summary.habitConsistency7d}%`
                    : "—"
                }
                tone={
                  snapshot.summary.habitConsistency7d === null
                    ? "muted"
                    : snapshot.summary.habitConsistency7d >= 80
                      ? "success"
                      : snapshot.summary.habitConsistency7d >= 50
                        ? "warning"
                        : "primary"
                }
                ariaLabel={`${goal.title} 7-day habit consistency`}
                ariaValueText={
                  snapshot.summary.habitConsistency7d !== null
                    ? `${snapshot.summary.habitConsistency7d}% across ${snapshot.summary.linkedHabitsCount} active linked ${
                        snapshot.summary.linkedHabitsCount === 1
                          ? "habit"
                          : "habits"
                      }`
                    : snapshot.summary.linkedHabitsCount === 0
                      ? "No linked habits yet"
                      : "Pending check-in data"
                }
              />

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    7-Day Habit Consistency
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                    <Flame className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {snapshot.summary.linkedHabitsCount === 0
                        ? "No linked habits"
                        : snapshot.summary.habitConsistency7d === null
                          ? "Pending"
                          : `${snapshot.summary.linkedHabitsCount} active ${
                              snapshot.summary.linkedHabitsCount === 1
                                ? "habit"
                                : "habits"
                            }`}
                    </span>
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {snapshot.summary.linkedHabitsCount > 0
                    ? `Average completion across ${snapshot.summary.linkedHabitsCount} active linked ${
                        snapshot.summary.linkedHabitsCount === 1
                          ? "habit"
                          : "habits"
                      } over the last 7 days.`
                    : "No active habits are linked to this goal yet."}
                </p>
              </div>
            </div>

            <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
              Tracked alongside deliverable progress so daily routines stay
              visible without skewing project or task completion.
            </p>
          </div>
        </div>
      </div>

      {/* Feedback & Status Banners */}
      {secondaryWarning ? (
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

      {/* Section 1: Linked Projects */}
      <section aria-labelledby="goal-projects-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderKanban
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <h2
              id="goal-projects-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              Linked Projects
            </h2>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
              {snapshot.linkedProjects.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={projectLinkTriggerRef}
              type="button"
              aria-expanded={isProjectLinkOpen}
              aria-controls="goal-link-project-panel"
              aria-label="Link existing project"
              onClick={() => {
                setIsProjectLinkOpen((prev) => {
                  if (prev) setSelectedLinkProjectId("");
                  return !prev;
                });
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                isProjectLinkOpen
                  ? "border-input bg-accent text-foreground"
                  : "border-border bg-card text-foreground hover:bg-accent",
              )}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Link existing</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setProjectModal((prev) => ({
                  open: true,
                  mode: "create",
                  project: null,
                  openKey: prev.openKey + 1,
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        {/* Collapsible Quick-Link Existing Project */}
        {isProjectLinkOpen ? (
          <div
            id="goal-link-project-panel"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setIsProjectLinkOpen(false);
                setSelectedLinkProjectId("");
                projectLinkTriggerRef.current?.focus();
              }
            }}
          >
            {snapshot.linkableProjects.length > 0 ? (
              <form
                onSubmit={(event) => void handleLinkExistingProject(event)}
                className="space-y-2.5 rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="goal-link-project-select"
                    className="block text-xs font-medium text-foreground"
                  >
                    Link an existing project
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsProjectLinkOpen(false);
                      setSelectedLinkProjectId("");
                      projectLinkTriggerRef.current?.focus();
                    }}
                    aria-label="Close link existing project form"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <select
                      ref={projectLinkSelectRef}
                      id="goal-link-project-select"
                      value={selectedLinkProjectOption?.project.id ?? ""}
                      onChange={(event) =>
                        setSelectedLinkProjectId(event.target.value)
                      }
                      disabled={isLinkingProject || isOffline}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                    >
                      <option value="">Choose an existing project…</option>
                      {snapshot.linkableProjects.map((option) => (
                        <option key={option.project.id} value={option.project.id}>
                          {option.project.title}
                          {option.willMoveFromOtherGoal
                            ? option.currentGoalTitle
                              ? ` (in: ${option.currentGoalTitle})`
                              : " (in another goal)"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      !selectedLinkProjectOption || isLinkingProject || isOffline
                    }
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isLinkingProject ? (
                      <>
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Linking…</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {selectedLinkProjectOption?.willMoveFromOtherGoal
                            ? "Move & Link"
                            : "Link Project"}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {selectedLinkProjectOption?.willMoveFromOtherGoal ? (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-foreground"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                    <p>
                      This project is currently linked to{" "}
                      <span className="font-medium">
                        {selectedLinkProjectOption.currentGoalTitle
                          ? `"${selectedLinkProjectOption.currentGoalTitle}"`
                          : "another goal"}
                      </span>
                      . Linking it here will move it to{" "}
                      <span className="font-medium">&ldquo;{goal.title}&rdquo;</span>{" "}
                      while keeping all of its tasks intact.
                    </p>
                  </div>
                ) : null}
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
                <p>
                  All existing projects are already linked to this goal. Create
                  a new project to add more deliverables.
                </p>
                <button
                  ref={projectLinkCloseRef}
                  type="button"
                  onClick={() => {
                    setIsProjectLinkOpen(false);
                    projectLinkTriggerRef.current?.focus();
                  }}
                  aria-label="Close link existing project notice"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            )}
          </div>
        ) : null}

        {snapshot.linkedProjects.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-8 py-10 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
              <FolderKanban className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              No projects linked to this goal yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Projects organize multi-step work under milestones and roll
              completion into this goal&apos;s Deliverable Progress
              automatically.
            </p>
            <button
              type="button"
              onClick={() =>
                setProjectModal((prev) => ({
                  open: true,
                  mode: "create",
                  project: null,
                  openKey: prev.openKey + 1,
                }))
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {snapshot.linkedProjects.map((project) => {
              const stats =
                snapshot.projectStatsById[project.id] ?? EMPTY_PROJECT_STATS;
              const statusMeta = PROJECT_STATUS_META[project.status];
              const isUnlinking = Boolean(unlinkingProjectIds[project.id]);
              const hasValidProjectTarget =
                project.target_date !== null &&
                isLocalDate(project.target_date);
              const isProjectOverdue =
                project.status === "active" &&
                hasValidProjectTarget &&
                project.target_date !== null &&
                compareDates(project.target_date, today) < 0;

              return (
                <article
                  key={project.id}
                  className={cn(
                    "flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-input",
                    project.status === "archived" && "opacity-80",
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-2">
                        <h3 className="text-sm font-semibold leading-snug text-foreground">
                          <Link
                            href={`/projects/${project.id}`}
                            className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            {project.title}
                          </Link>
                        </h3>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
                              statusMeta.badgeClass,
                            )}
                          >
                            {project.status === "active" ? (
                              <CircleDot
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                            ) : project.status === "completed" ? (
                              <CheckCircle2
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                            ) : (
                              <Archive
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                            )}
                            <span>{statusMeta.label}</span>
                          </span>

                          {hasValidProjectTarget && project.target_date ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5",
                                isProjectOverdue
                                  ? "border-destructive/35 bg-destructive/10 font-medium text-destructive"
                                  : "border-border bg-background text-muted-foreground",
                              )}
                            >
                              {isProjectOverdue ? (
                                <CalendarClock
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Calendar
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                Target{" "}
                                {formatLocalDateDisplay(project.target_date)}
                                {isProjectOverdue ? " · Overdue" : ""}
                              </span>
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isUnlinking || isOffline}
                          onClick={() => void handleUnlinkProject(project)}
                          aria-label={`Unlink project "${project.title}" from this goal (keeps project intact)`}
                          title="Unlink from this goal (keeps project and tasks intact)"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isUnlinking ? (
                            <Loader2
                              className="h-3 w-3 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Unlink className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Unlink</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setProjectModal((prev) => ({
                              open: true,
                              mode: "edit",
                              project,
                              openKey: prev.openKey + 1,
                            }))
                          }
                          aria-label={`Edit project ${project.title}`}
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5 pt-1">
                      <ProgressRing
                        size="md"
                        value={stats.percent}
                        color={accentColor}
                        tone={stats.percent === 100 ? "success" : "primary"}
                        ariaLabel={`${project.title} completion`}
                        ariaValueText={`${stats.percent}% (${stats.doneCount} of ${stats.totalCount} active tasks done)`}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                        <p className="font-medium text-foreground">
                          {stats.totalCount > 0
                            ? `${stats.doneCount} / ${stats.totalCount} ${
                                stats.totalCount === 1 ? "task" : "tasks"
                              } done`
                            : project.status === "completed"
                              ? "Marked completed"
                              : "No active tasks yet"}
                        </p>
                        <p className="text-muted-foreground">
                          {stats.archivedCount > 0
                            ? `${stats.archivedCount} archived excluded from progress`
                            : "Automatic completion from active tasks"}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                    <span className="text-muted-foreground">
                      {stats.archivedCount > 0
                        ? `${stats.archivedCount} archived`
                        : "Milestones & tasks"}
                    </span>
                    <Link
                      href={`/projects/${project.id}`}
                      className="group inline-flex items-center gap-1 font-medium text-foreground transition-colors hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <span>Open project</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 motion-safe:transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Standalone Tasks */}
      <section aria-labelledby="goal-tasks-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ListTodo
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <h2
              id="goal-tasks-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              Standalone Tasks
            </h2>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
              {snapshot.linkedStandaloneTasks.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={taskLinkTriggerRef}
              type="button"
              aria-expanded={isTaskLinkOpen}
              aria-controls="goal-link-task-panel"
              aria-label="Link existing task"
              onClick={() => {
                setIsTaskLinkOpen((prev) => {
                  if (prev) setSelectedLinkTaskId("");
                  return !prev;
                });
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                isTaskLinkOpen
                  ? "border-input bg-accent text-foreground"
                  : "border-border bg-card text-foreground hover:bg-accent",
              )}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Link existing</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTaskModal((prev) => ({
                  open: true,
                  mode: "create",
                  task: null,
                  openKey: prev.openKey + 1,
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* Collapsible Quick-Link Existing Task */}
        {isTaskLinkOpen ? (
          <div
            id="goal-link-task-panel"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setIsTaskLinkOpen(false);
                setSelectedLinkTaskId("");
                taskLinkTriggerRef.current?.focus();
              }
            }}
          >
            {snapshot.linkableTasks.length > 0 ? (
              <form
                onSubmit={(event) => void handleLinkExistingTask(event)}
                className="space-y-2.5 rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="goal-link-task-select"
                    className="block text-xs font-medium text-foreground"
                  >
                    Link an existing standalone task
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTaskLinkOpen(false);
                      setSelectedLinkTaskId("");
                      taskLinkTriggerRef.current?.focus();
                    }}
                    aria-label="Close link existing task form"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <select
                      ref={taskLinkSelectRef}
                      id="goal-link-task-select"
                      value={selectedLinkTaskOption?.task.id ?? ""}
                      onChange={(event) =>
                        setSelectedLinkTaskId(event.target.value)
                      }
                      disabled={isLinkingTask || isOffline}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                    >
                      <option value="">Choose an existing task…</option>
                      {snapshot.linkableTasks.map((option) => (
                        <option key={option.task.id} value={option.task.id}>
                          {option.task.title}
                          {option.willMoveFromOtherGoal
                            ? option.currentGoalTitle
                              ? ` (in: ${option.currentGoalTitle})`
                              : " (in another goal)"
                            : ""}
                          {option.task.status === "done" ? " · Done" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      !selectedLinkTaskOption || isLinkingTask || isOffline
                    }
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isLinkingTask ? (
                      <>
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Linking…</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {selectedLinkTaskOption?.willMoveFromOtherGoal
                            ? "Move & Link"
                            : "Link Task"}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {selectedLinkTaskOption?.willMoveFromOtherGoal ? (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-foreground"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                    <p>
                      This task is currently linked to{" "}
                      <span className="font-medium">
                        {selectedLinkTaskOption.currentGoalTitle
                          ? `"${selectedLinkTaskOption.currentGoalTitle}"`
                          : "another goal"}
                      </span>
                      . Linking it here will move it to{" "}
                      <span className="font-medium">&ldquo;{goal.title}&rdquo;</span>
                      .
                    </p>
                  </div>
                ) : null}
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
                <p>
                  No other standalone tasks are available to link right now. Use
                  quick-add below or create a new task.
                </p>
                <button
                  ref={taskLinkCloseRef}
                  type="button"
                  onClick={() => {
                    setIsTaskLinkOpen(false);
                    taskLinkTriggerRef.current?.focus();
                  }}
                  aria-label="Close link existing task notice"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Project-task rollup summary note */}
        {snapshot.projectTaskRollup.totalCount > 0 ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-medium text-foreground">
                {snapshot.projectTaskRollup.doneCount} of{" "}
                {snapshot.projectTaskRollup.totalCount}{" "}
                {snapshot.projectTaskRollup.totalCount === 1 ? "task" : "tasks"}
              </span>{" "}
              across {snapshot.projectTaskRollup.projectCount} linked{" "}
              {snapshot.projectTaskRollup.projectCount === 1
                ? "project"
                : "projects"}{" "}
              already roll up automatically through{" "}
              {snapshot.projectTaskRollup.projectCount === 1
                ? "its project"
                : "their projects"}{" "}
              and are excluded here to prevent double counting.
            </p>
          </div>
        ) : null}

        {/* Inline Quick-Add Standalone Task Form */}
        <form
          onSubmit={(event) => void handleQuickAddTask(event)}
          aria-label="Quick-add standalone task"
          className="space-y-3 rounded-xl border border-border bg-card p-4"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label htmlFor="goal-quick-task-title" className="sr-only">
                Task title
              </label>
              <input
                ref={quickTaskTitleRef}
                id="goal-quick-task-title"
                type="text"
                maxLength={TASK_TITLE_MAX}
                value={quickTaskTitle}
                onChange={(event) => {
                  setQuickTaskTitle(event.target.value);
                  if (quickTaskFieldError) setQuickTaskFieldError(null);
                }}
                disabled={isQuickAddingTask || isOffline}
                placeholder="Add a standalone task for this goal…"
                aria-invalid={quickTaskFieldError ? true : undefined}
                aria-describedby={
                  quickTaskFieldError ? "goal-quick-task-error" : undefined
                }
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="goal-quick-task-priority" className="sr-only">
                Priority
              </label>
              <select
                id="goal-quick-task-priority"
                value={quickTaskPriority}
                onChange={(event) =>
                  setQuickTaskPriority(event.target.value as TaskPriority)
                }
                disabled={isQuickAddingTask || isOffline}
                className="w-full rounded-md border border-input bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="goal-quick-task-due-date" className="sr-only">
                Due date
              </label>
              <input
                id="goal-quick-task-due-date"
                type="date"
                value={quickTaskDueDate}
                onChange={(event) => setQuickTaskDueDate(event.target.value)}
                disabled={isQuickAddingTask || isOffline}
                aria-label="Due date (optional)"
                className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={isQuickAddingTask || isOffline}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isQuickAddingTask ? (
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
          </div>

          {quickTaskFieldError ? (
            <p
              id="goal-quick-task-error"
              role="alert"
              className="text-xs text-destructive"
            >
              {quickTaskFieldError}
            </p>
          ) : null}
        </form>

        {snapshot.linkedStandaloneTasks.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-8 py-10 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
              <ListTodo className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              No standalone tasks linked to this goal yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Add one-off tasks directly above for deliverables that don&apos;t
              need a full project. Completed tasks update automatic goal
              progress immediately.
            </p>
            <button
              type="button"
              onClick={() => quickTaskTitleRef.current?.focus()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add a standalone task</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {snapshot.linkedStandaloneTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                today={today}
                project={
                  task.project_id
                    ? (projectsById.get(task.project_id) ?? null)
                    : null
                }
                showProjectLink={true}
                showGoalLink={false}
                showMilestoneBadge={true}
                isToggling={Boolean(togglingTaskIds[task.id])}
                isUnlinking={Boolean(unlinkingTaskIds[task.id])}
                onQuickToggle={handleQuickToggleTask}
                onUnlink={(item) => {
                  void handleUnlinkTask(item);
                }}
                onEdit={(item) =>
                  setTaskModal((prev) => ({
                    open: true,
                    mode: "edit",
                    task: item,
                    openKey: prev.openKey + 1,
                  }))
                }
                onDelete={(item) => setDeleteTaskTarget(item)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Linked Habits */}
      <section aria-labelledby="goal-habits-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Flame
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <h2
              id="goal-habits-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              Linked Habits
            </h2>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
              {snapshot.linkedHabits.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={habitLinkTriggerRef}
              type="button"
              aria-expanded={isHabitLinkOpen}
              aria-controls="goal-link-habit-panel"
              aria-label="Link existing habit"
              onClick={() => {
                setIsHabitLinkOpen((prev) => {
                  if (prev) setSelectedLinkHabitId("");
                  return !prev;
                });
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                isHabitLinkOpen
                  ? "border-input bg-accent text-foreground"
                  : "border-border bg-card text-foreground hover:bg-accent",
              )}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Link existing</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setHabitModal((prev) => ({
                  open: true,
                  mode: "create",
                  habit: null,
                  openKey: prev.openKey + 1,
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Habit</span>
            </button>
          </div>
        </div>

        {/* Collapsible Quick-Link Existing Habit */}
        {isHabitLinkOpen ? (
          <div
            id="goal-link-habit-panel"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setIsHabitLinkOpen(false);
                setSelectedLinkHabitId("");
                habitLinkTriggerRef.current?.focus();
              }
            }}
          >
            {snapshot.linkableHabits.length > 0 ? (
              <form
                onSubmit={(event) => void handleLinkExistingHabit(event)}
                className="space-y-2.5 rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="goal-link-habit-select"
                    className="block text-xs font-medium text-foreground"
                  >
                    Link an existing habit
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsHabitLinkOpen(false);
                      setSelectedLinkHabitId("");
                      habitLinkTriggerRef.current?.focus();
                    }}
                    aria-label="Close link existing habit form"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <select
                      ref={habitLinkSelectRef}
                      id="goal-link-habit-select"
                      value={selectedLinkHabitOption?.habit.id ?? ""}
                      onChange={(event) =>
                        setSelectedLinkHabitId(event.target.value)
                      }
                      disabled={isLinkingHabit || isOffline}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
                    >
                      <option value="">Choose an existing habit…</option>
                      {snapshot.linkableHabits.map((option) => (
                        <option key={option.habit.id} value={option.habit.id}>
                          {option.habit.title}
                          {option.otherLinkedGoalCount > 0
                            ? ` (supports ${option.otherLinkedGoalCount} other ${
                                option.otherLinkedGoalCount === 1
                                  ? "goal"
                                  : "goals"
                              })`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      !selectedLinkHabitOption || isLinkingHabit || isOffline
                    }
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isLinkingHabit ? (
                      <>
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Linking…</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Link Habit</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Habits can support multiple goals at once—linking a habit here
                  preserves all of its existing goal connections.
                </p>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
                <p>
                  All active habits are already linked to this goal. Create a
                  new habit to track another recurring routine.
                </p>
                <button
                  ref={habitLinkCloseRef}
                  type="button"
                  onClick={() => {
                    setIsHabitLinkOpen(false);
                    habitLinkTriggerRef.current?.focus();
                  }}
                  aria-label="Close link existing habit notice"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            )}
          </div>
        ) : null}

        {snapshot.linkedHabits.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-8 py-10 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              No habits linked to this goal yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Link recurring habits to check in directly from this hub and track
              7-day consistency alongside your deliverables.
            </p>
            <button
              type="button"
              onClick={() =>
                setHabitModal((prev) => ({
                  open: true,
                  mode: "create",
                  habit: null,
                  openKey: prev.openKey + 1,
                }))
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Habit</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {snapshot.linkedHabits.map((habit) => {
              const metrics = snapshot.habitMetricsById[habit.id];
              if (!metrics) return null;

              const isArchived = habit.archived_at !== null;
              const isFixedDays = habit.schedule_type === "fixed_days";
              const isRestDay =
                !isArchived && isFixedDays && !metrics.isScheduledToday;
              const isTogglingCheckIn = Boolean(togglingHabitIds[habit.id]);
              const isUnlinking = Boolean(unlinkingHabitIds[habit.id]);

              const otherGoals = (
                snapshot.linkedGoalIdsByHabitId[habit.id] ?? []
              )
                .filter((linkedGoalId) => linkedGoalId !== goal.id)
                .map((linkedGoalId) => allGoalsById.get(linkedGoalId))
                .filter((item): item is GoalRecord => item !== undefined);

              const checkInAriaLabel = isArchived
                ? `${habit.title} is archived`
                : metrics.isCompletedToday
                  ? `Mark "${habit.title}" as not done today`
                  : `Check in "${habit.title}" for today`;

              return (
                <article
                  key={habit.id}
                  className={cn(
                    "flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 transition-colors",
                    metrics.isCompletedToday && !isArchived
                      ? "border-primary/35"
                      : "border-border hover:border-input",
                    isArchived && "opacity-80",
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <button
                          type="button"
                          disabled={
                            isArchived || isTogglingCheckIn || isOffline
                          }
                          aria-pressed={metrics.isCompletedToday}
                          aria-label={checkInAriaLabel}
                          onClick={() =>
                            void handleToggleHabitCheckIn(
                              habit,
                              metrics.isCompletedToday,
                            )
                          }
                          className={cn(
                            "mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
                            metrics.isCompletedToday
                              ? "border-primary bg-primary text-primary-foreground hover:opacity-90"
                              : "border-border bg-background text-foreground hover:bg-accent",
                          )}
                        >
                          {isTogglingCheckIn ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : metrics.isCompletedToday ? (
                            <Check
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <Circle
                              className="h-3.5 w-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {isArchived
                              ? "Archived"
                              : metrics.isCompletedToday
                                ? "Done today"
                                : "Check in"}
                          </span>
                        </button>

                        <div className="min-w-0 space-y-1.5">
                          <h3 className="text-sm font-semibold leading-snug text-foreground">
                            {habit.title}
                          </h3>

                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 font-medium text-foreground">
                              {isFixedDays ? (
                                <CalendarDays
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Repeat
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{metrics.scheduleSummary}</span>
                            </span>

                            {isArchived ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                                <Archive
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                <span>Archived</span>
                              </span>
                            ) : isFixedDays ? (
                              isRestDay ? (
                                <span className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-muted-foreground">
                                  {metrics.isCompletedToday
                                    ? "Rest day · Logged"
                                    : "Rest day"}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 font-medium text-foreground">
                                  Scheduled today
                                </span>
                              )
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isUnlinking || isOffline}
                          onClick={() => void handleUnlinkHabit(habit)}
                          aria-label={`Unlink habit "${habit.title}" from this goal (keeps habit and check-in history intact)`}
                          title="Unlink from this goal (keeps habit and check-in history intact)"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isUnlinking ? (
                            <Loader2
                              className="h-3 w-3 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Unlink className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Unlink</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setHabitModal((prev) => ({
                              open: true,
                              mode: "edit",
                              habit,
                              openKey: prev.openKey + 1,
                            }))
                          }
                          aria-label={`Edit habit ${habit.title}`}
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Weekly Target & 7-Day Consistency Rings + Streak */}
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border/70 bg-background/50 px-3.5 py-3">
                      <div className="flex items-center gap-3">
                        <ProgressRing
                          size="md"
                          value={metrics.weeklyPercent}
                          valueText={`${metrics.weeklyCompleted}/${metrics.weeklyTarget}`}
                          tone={metrics.weeklyMet ? "success" : "primary"}
                          ariaLabel={`${habit.title} weekly progress`}
                          ariaValueText={`${metrics.weeklyCompleted} of ${metrics.weeklyTarget} this week`}
                        />
                        <div className="space-y-1 text-xs">
                          <p className="font-medium text-foreground">
                            This week
                            {metrics.weeklyMet ? (
                              <span className="ml-1.5 text-success">
                                · Target met
                              </span>
                            ) : null}
                          </p>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium",
                              metrics.currentStreak > 0
                                ? "border-primary/30 bg-primary/10 text-foreground"
                                : "border-border bg-card text-muted-foreground",
                            )}
                          >
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            <span>{metrics.streakLabel}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 text-xs">
                        <ProgressRing
                          size="sm"
                          value={metrics.consistency7d.percent ?? 0}
                          valueText={
                            metrics.consistency7d.percent !== null
                              ? `${metrics.consistency7d.percent}%`
                              : "—"
                          }
                          tone={
                            (metrics.consistency7d.percent === null
                              ? "muted"
                              : metrics.consistency7d.percent >= 80
                                ? "success"
                                : metrics.consistency7d.percent >= 50
                                  ? "warning"
                                  : "primary") satisfies ProgressRingTone
                          }
                          ariaLabel={`${habit.title} 7-day consistency`}
                          ariaValueText={
                            metrics.consistency7d.percent !== null
                              ? `${metrics.consistency7d.percent}% over the last 7 days`
                              : "Pending check-in data"
                          }
                        />
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground">7-day</p>
                          <p className="text-[11px] text-muted-foreground">
                            {metrics.consistency7d.percent !== null
                              ? "Consistency"
                              : "Pending"}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Other Linked Goals */}
                  {otherGoals.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3 text-xs">
                      <span className="text-muted-foreground">
                        Also supports:
                      </span>
                      {otherGoals.map((otherGoal) => {
                        const otherArea = lifeAreasById.get(
                          otherGoal.life_area_id,
                        );
                        const otherColor = normalizeHexColor(otherArea?.color);
                        return (
                          <Link
                            key={otherGoal.id}
                            href={`/goals/${otherGoal.id}`}
                            className="group inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <span
                              className="h-2 w-2 shrink-0 rounded-full border border-border/60"
                              style={{
                                backgroundColor: otherColor ?? "var(--muted)",
                              }}
                              aria-hidden="true"
                            />
                            <span className="max-w-[180px] truncate">
                              {otherGoal.title}
                            </span>
                            <ChevronRight
                              className="h-3 w-3 shrink-0 text-muted-foreground motion-safe:transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                              aria-hidden="true"
                            />
                          </Link>
                        );
                      })}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals */}
      {editGoalOpen ? (
        <GoalModal
          key={`edit-goal-${goal.id}-${goal.updated_at}`}
          open={editGoalOpen}
          onClose={() => setEditGoalOpen(false)}
          mode="edit"
          lifeAreas={initialLifeAreas}
          initialGoal={goal}
          currentAutoPercent={snapshot.summary.autoPercent}
          onSaved={(saved) => handleGoalSaved(saved)}
          onRequestDelete={() => setDeleteGoalOpen(true)}
        />
      ) : null}

      {deleteGoalOpen ? (
        <DeleteGoalDialog
          key={`delete-goal-${goal.id}`}
          open={deleteGoalOpen}
          goal={goal}
          onClose={() => setDeleteGoalOpen(false)}
          onDeleted={handleGoalDeleted}
        />
      ) : null}

      {projectModal.open ? (
        <ProjectModal
          key={`project-modal-${projectModal.mode}-${projectModal.project?.id ?? "new"}-${projectModal.openKey}`}
          open={projectModal.open}
          onClose={() =>
            setProjectModal((prev) => ({
              ...prev,
              open: false,
              project: null,
            }))
          }
          mode={projectModal.mode}
          goals={projectGoalOptions}
          lifeAreas={lifeAreaOptions}
          initialProject={projectModal.project}
          defaultGoalId={projectModal.mode === "create" ? goal.id : undefined}
          defaultLifeAreaId={
            projectModal.mode === "create" ? goal.life_area_id : undefined
          }
          onSaved={handleProjectSaved}
          onRequestDelete={(item) => setDeleteProjectTarget(item)}
        />
      ) : null}

      {deleteProjectTarget ? (
        <DeleteProjectDialog
          key={`delete-project-${deleteProjectTarget.id}`}
          open={Boolean(deleteProjectTarget)}
          project={deleteProjectTarget}
          onClose={() => setDeleteProjectTarget(null)}
          onDeleted={handleProjectDeleted}
        />
      ) : null}

      {taskModal.open ? (
        <TaskModal
          key={`task-modal-${taskModal.mode}-${taskModal.task?.id ?? "new"}-${taskModal.openKey}`}
          open={taskModal.open}
          onClose={() =>
            setTaskModal((prev) => ({
              ...prev,
              open: false,
              task: null,
            }))
          }
          mode={taskModal.mode}
          goals={projectGoalOptions}
          projects={projectOptions}
          initialTask={taskModal.task}
          defaultGoalId={taskModal.mode === "create" ? goal.id : undefined}
          milestoneSuggestions={milestoneSuggestions}
          onSaved={handleTaskSaved}
          onRequestDelete={(item) => setDeleteTaskTarget(item)}
        />
      ) : null}

      {deleteTaskTarget ? (
        <DeleteTaskDialog
          key={`delete-task-${deleteTaskTarget.id}`}
          open={Boolean(deleteTaskTarget)}
          task={deleteTaskTarget}
          onClose={() => setDeleteTaskTarget(null)}
          onDeleted={handleTaskDeleted}
        />
      ) : null}

      {habitModal.open ? (
        <HabitModal
          key={`habit-modal-${habitModal.mode}-${habitModal.habit?.id ?? "new"}-${habitModal.openKey}`}
          open={habitModal.open}
          onClose={() =>
            setHabitModal((prev) => ({
              ...prev,
              open: false,
              habit: null,
            }))
          }
          mode={habitModal.mode}
          initialHabit={habitModal.habit}
          initialLinkedGoalIds={
            habitModal.habit
              ? (snapshot.linkedGoalIdsByHabitId[habitModal.habit.id] ?? [])
              : []
          }
          defaultGoalId={habitModal.mode === "create" ? goal.id : undefined}
          goals={habitGoalOptions}
          weekStartsOn={weekStartsOn}
          onSaved={handleHabitSaved}
          onPartialSync={handleHabitPartialSync}
          onRequestToggleArchive={(item) => {
            void handleToggleArchiveHabit(item);
          }}
          onRequestDelete={(item) => setDeleteHabitTarget(item)}
        />
      ) : null}

      {deleteHabitTarget ? (
        <DeleteHabitDialog
          key={`delete-habit-${deleteHabitTarget.id}`}
          open={Boolean(deleteHabitTarget)}
          habit={deleteHabitTarget}
          onClose={() => setDeleteHabitTarget(null)}
          onDeleted={handleHabitDeleted}
        />
      ) : null}
    </section>
  );
}
