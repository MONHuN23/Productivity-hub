"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckSquare,
  FolderKanban,
  RefreshCw,
  Repeat,
  Target,
  WifiOff,
  X,
} from "lucide-react";

import { ProgressOverview } from "@/components/dashboard/ProgressOverview";
import { TodayPanel } from "@/components/dashboard/TodayPanel";
import {
  buildDashboardActiveProjects,
  buildDashboardGoalOverview,
  computeOverallHabitConsistency7d,
  isDashboardEmpty,
  selectDashboardTodayHabits,
  selectDashboardTodayTasks,
} from "@/lib/dashboard/dashboard-helpers";
import type { LocalDate, WeekStartsOn } from "@/lib/domain/dates";
import {
  buildGoalProgressSummaries,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import {
  formatLongLocalDate,
  type HabitGoalRecord,
  type HabitLogRecord,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  normalizeTaskRecord,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  habitLogToggleSchema,
  isDuplicateKeyError,
  mapHabitError,
} from "@/lib/validation/habits";
import { buildQuickToggleUpdate, mapTaskError } from "@/lib/validation/tasks";

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface DashboardWorkspaceProps {
  readonly initialLifeAreas: readonly LifeAreaRecord[];
  readonly initialGoals: readonly GoalRecord[];
  readonly initialProjects: readonly ProjectRecord[];
  readonly initialTasks: readonly TaskRecord[];
  readonly initialHabits: readonly HabitRecord[];
  readonly initialHabitGoals: readonly HabitGoalRecord[];
  readonly initialHabitLogs: readonly HabitLogRecord[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
  readonly timezone: string;
  readonly loadError: string | null;
  readonly secondaryWarning: string | null;
}

const TASK_SELECT_COLUMNS =
  "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at";

export function DashboardWorkspace({
  initialLifeAreas,
  initialGoals,
  initialProjects,
  initialTasks,
  initialHabits,
  initialHabitGoals,
  initialHabitLogs,
  today,
  weekStartsOn,
  timezone,
  loadError,
  secondaryWarning,
}: DashboardWorkspaceProps) {
  const router = useRouter();

  const [tasks, setTasks] = useState<TaskRecord[]>(() => [...initialTasks]);
  const [habitLogs, setHabitLogs] = useState<HabitLogRecord[]>(() => [
    ...initialHabitLogs,
  ]);
  const [recentlyCompletedTaskIds, setRecentlyCompletedTaskIds] = useState<
    ReadonlySet<string>
  >(() => new Set());

  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  const [prevInitialHabitLogs, setPrevInitialHabitLogs] =
    useState(initialHabitLogs);

  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks([...initialTasks]);
  }

  if (prevInitialHabitLogs !== initialHabitLogs) {
    setPrevInitialHabitLogs(initialHabitLogs);
    setHabitLogs([...initialHabitLogs]);
  }

  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });
  const [togglingTaskIds, setTogglingTaskIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [togglingHabitIds, setTogglingHabitIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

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

  const projectTitlesById = useMemo(
    () => new Map(initialProjects.map((project) => [project.id, project.title])),
    [initialProjects],
  );

  const goalTitlesById = useMemo(
    () => new Map(initialGoals.map((goal) => [goal.id, goal.title])),
    [initialGoals],
  );

  const todayTasks = useMemo(
    () => selectDashboardTodayTasks(tasks, today, recentlyCompletedTaskIds),
    [tasks, today, recentlyCompletedTaskIds],
  );

  const todayHabits = useMemo(
    () =>
      selectDashboardTodayHabits({
        habits: initialHabits,
        habitLogs,
        today,
        weekStartsOn,
      }),
    [initialHabits, habitLogs, today, weekStartsOn],
  );

  const goalSummaries = useMemo(
    () =>
      buildGoalProgressSummaries({
        goals: initialGoals,
        projects: initialProjects,
        tasks,
        habits: initialHabits,
        habitGoals: initialHabitGoals,
        habitLogs,
        today,
      }),
    [
      initialGoals,
      initialProjects,
      tasks,
      initialHabits,
      initialHabitGoals,
      habitLogs,
      today,
    ],
  );

  const goalOverview = useMemo(
    () =>
      buildDashboardGoalOverview({
        lifeAreas: initialLifeAreas,
        goals: initialGoals,
        goalSummaries,
      }),
    [initialLifeAreas, initialGoals, goalSummaries],
  );

  const habitConsistency = useMemo(
    () =>
      computeOverallHabitConsistency7d({
        habits: initialHabits,
        habitLogs,
        today,
      }),
    [initialHabits, habitLogs, today],
  );

  const activeProjects = useMemo(
    () =>
      buildDashboardActiveProjects({
        projects: initialProjects,
        tasks,
        goals: initialGoals,
        lifeAreas: initialLifeAreas,
        today,
      }),
    [initialProjects, tasks, initialGoals, initialLifeAreas, today],
  );

  const workspaceEmpty = useMemo(
    () =>
      isDashboardEmpty({
        lifeAreas: initialLifeAreas,
        goals: initialGoals,
        projects: initialProjects,
        tasks,
        habits: initialHabits,
      }),
    [initialLifeAreas, initialGoals, initialProjects, tasks, initialHabits],
  );

  async function handleToggleTask(task: TaskRecord) {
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

      const updated = normalizeTaskRecord(data);
      setTasks((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setRecentlyCompletedTaskIds((prev) => {
        const next = new Set(prev);
        if (updated.status === "done") {
          next.add(updated.id);
        } else {
          next.delete(updated.id);
        }
        return next;
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapTaskError(error, "toggle", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setTogglingTaskIds((prev) => ({ ...prev, [task.id]: false }));
    }
  }

  async function handleToggleHabit(habit: HabitRecord, currentlyDone: boolean) {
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
              const exists = prev.some(
                (log) =>
                  log.habit_id === habit.id && log.completed_date === today,
              );
              if (exists) return prev;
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

        if (data) {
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
      setTogglingHabitIds((prev) => ({ ...prev, [habit.id]: false }));
    }
  }

  const showOfflineBanner = isOffline || feedback.kind === "offline";

  return (
    <section aria-labelledby="dashboard-heading" className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <h1
            id="dashboard-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            {formatLongLocalDate(today)} · {timezone}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.refresh()}
            disabled={isOffline}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </header>

      {showOfflineBanner ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="flex-1">
            {feedback.kind === "offline"
              ? feedback.message
              : "You are offline. Quick check-offs are paused until your connection returns."}
          </p>
        </div>
      ) : null}

      {feedback.kind === "error" ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            aria-label="Dismiss error message"
            className="rounded p-1 text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {secondaryWarning ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{secondaryWarning}</p>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="shrink-0 rounded-md border border-amber-300 bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-card p-6 shadow-xs dark:border-red-900/60"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden="true"
            />
            <div className="space-y-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">
                  Unable to load your dashboard
                </h2>
                <p className="text-sm text-muted-foreground">{loadError}</p>
              </div>
              <button
                type="button"
                onClick={() => router.refresh()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : workspaceEmpty ? (
        <div className="rounded-xl border border-border bg-card p-7 shadow-xs">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Welcome to your Life OS
            </h2>
            <p className="text-sm text-muted-foreground">
              Your dashboard brings together today&apos;s tasks, active habits,
              goal progress, and projects. Start by adding your first items in
              any section below.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/goals"
              className="group flex flex-col justify-between rounded-lg border border-border bg-background p-4 transition-colors hover:border-foreground/30 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="space-y-2">
                <Target
                  className="h-5 w-5 text-foreground"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-foreground">
                  Life Areas &amp; Goals
                </h3>
                <p className="text-xs text-muted-foreground">
                  Create starter life areas and set your first long-term goal.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-foreground">
                Add first goal
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>

            <Link
              href="/habits"
              className="group flex flex-col justify-between rounded-lg border border-border bg-background p-4 transition-colors hover:border-foreground/30 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="space-y-2">
                <Repeat
                  className="h-5 w-5 text-foreground"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-foreground">
                  Habits
                </h3>
                <p className="text-xs text-muted-foreground">
                  Track fixed-day routines or flexible weekly targets.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-foreground">
                Add first habit
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>

            <Link
              href="/tasks"
              className="group flex flex-col justify-between rounded-lg border border-border bg-background p-4 transition-colors hover:border-foreground/30 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="space-y-2">
                <CheckSquare
                  className="h-5 w-5 text-foreground"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-foreground">
                  Tasks
                </h3>
                <p className="text-xs text-muted-foreground">
                  Capture due-today work and link tasks to goals or projects.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-foreground">
                Add first task
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>

            <Link
              href="/projects"
              className="group flex flex-col justify-between rounded-lg border border-border bg-background p-4 transition-colors hover:border-foreground/30 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="space-y-2">
                <FolderKanban
                  className="h-5 w-5 text-foreground"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-foreground">
                  Projects
                </h3>
                <p className="text-xs text-muted-foreground">
                  Organize milestones and sync project documents with AI.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-foreground">
                Create first project
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          <TodayPanel
            todayTasks={todayTasks}
            todayHabits={todayHabits}
            projectTitlesById={projectTitlesById}
            goalTitlesById={goalTitlesById}
            togglingTaskIds={togglingTaskIds}
            togglingHabitIds={togglingHabitIds}
            isOffline={isOffline}
            onToggleTask={handleToggleTask}
            onToggleHabit={handleToggleHabit}
          />

          <ProgressOverview
            goalOverview={goalOverview}
            habitConsistency={habitConsistency}
            activeProjects={activeProjects}
          />
        </div>
      )}
    </section>
  );
}
