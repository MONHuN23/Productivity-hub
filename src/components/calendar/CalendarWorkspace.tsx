"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  RefreshCw,
  WifiOff,
  X,
} from "lucide-react";

import { MonthGrid } from "@/components/calendar/MonthGrid";
import { SelectedDayPanel } from "@/components/calendar/SelectedDayPanel";
import { TaskModal } from "@/components/tasks/TaskModal";
import {
  buildDaySummaries,
  buildLogKeySet,
  buildMonthMatrix,
  getFixedDayHabitsForDate,
  getMonthRange,
  getWeeklyTargetProgress,
  groupTasksByDueDate,
  isMonthKey,
  toMonthKey,
  type DayHabit,
  type MonthKey,
} from "@/lib/calendar/calendar-helpers";
import {
  compareDates,
  type LocalDate,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import type {
  HabitLogRecord,
  HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  normalizeTaskRecord,
  sortTasks,
  type GoalOption,
  type ProjectOption,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  habitLogToggleSchema,
  isDuplicateKeyError,
  mapHabitError,
} from "@/lib/validation/habits";
import {
  buildQuickToggleUpdate,
  mapTaskError,
  taskSchema,
} from "@/lib/validation/tasks";

const TASK_SELECT_COLUMNS =
  "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at";

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface CalendarWorkspaceProps {
  readonly initialTasks: readonly TaskRecord[];
  readonly initialHabits: readonly HabitRecord[];
  readonly initialHabitLogs: readonly HabitLogRecord[];
  readonly goals: readonly GoalOption[];
  readonly projects: readonly ProjectOption[];
  readonly today: LocalDate;
  readonly timeZone: string;
  readonly weekStartsOn: WeekStartsOn;
  readonly loadError: string | null;
  readonly secondaryWarning: string | null;
}

function isBrowserOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

export function CalendarWorkspace({
  initialTasks,
  initialHabits,
  initialHabitLogs,
  goals,
  projects,
  today,
  timeZone,
  weekStartsOn,
  loadError,
  secondaryWarning,
}: CalendarWorkspaceProps) {
  const router = useRouter();

  const [tasks, setTasks] = useState<TaskRecord[]>(() => [...initialTasks]);
  const [habitLogs, setHabitLogs] = useState<HabitLogRecord[]>(() => [
    ...initialHabitLogs,
  ]);
  const [selectedDate, setSelectedDate] = useState<LocalDate>(today);
  const [monthKey, setMonthKey] = useState<MonthKey>(() => toMonthKey(today));
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });
  const [togglingTaskIds, setTogglingTaskIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [togglingHabitIds, setTogglingHabitIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [taskModal, setTaskModal] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit";
    readonly task: TaskRecord | null;
    readonly openKey: number;
  }>({ open: false, mode: "create", task: null, openKey: 0 });

  // Sync local state when server props refresh via router.refresh()
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  const [prevInitialLogs, setPrevInitialLogs] = useState(initialHabitLogs);
  if (prevInitialTasks !== initialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks([...initialTasks]);
  }
  if (prevInitialLogs !== initialHabitLogs) {
    setPrevInitialLogs(initialHabitLogs);
    setHabitLogs([...initialHabitLogs]);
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

  const logKeys = useMemo(() => buildLogKeySet(habitLogs), [habitLogs]);

  const visibleDates = useMemo(
    () =>
      buildMonthMatrix(monthKey, weekStartsOn)
        .flat()
        .map((cell) => cell.date),
    [monthKey, weekStartsOn],
  );

  const summaries = useMemo(
    () =>
      buildDaySummaries({
        dates: visibleDates,
        tasks,
        habits: initialHabits,
        logKeys,
        timeZone,
      }),
    [visibleDates, tasks, initialHabits, logKeys, timeZone],
  );

  const tasksByDate = useMemo(() => groupTasksByDueDate(tasks), [tasks]);
  const selectedTasks = useMemo(
    () => sortTasks(tasksByDate.get(selectedDate) ?? []),
    [tasksByDate, selectedDate],
  );
  const selectedHabits = useMemo(
    () =>
      getFixedDayHabitsForDate({
        habits: initialHabits,
        logKeys,
        date: selectedDate,
        timeZone,
      }),
    [initialHabits, logKeys, selectedDate, timeZone],
  );
  const weeklyProgress = useMemo(
    () =>
      getWeeklyTargetProgress({
        habits: initialHabits,
        logs: habitLogs,
        date: selectedDate,
        weekStartsOn,
      }),
    [initialHabits, habitLogs, selectedDate, weekStartsOn],
  );

  const goalsById = useMemo(
    () => new Map(goals.map((goal) => [goal.id, goal])),
    [goals],
  );
  const projectsById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects],
  );

  const hasAnyContent =
    tasksByDate.size > 0 ||
    initialHabits.some((habit) => habit.archived_at === null);

  function selectDate(date: LocalDate) {
    setSelectedDate(date);
    const nextMonth = toMonthKey(date);
    if (nextMonth !== monthKey) setMonthKey(nextMonth);
  }

  function changeMonth(next: MonthKey) {
    if (!isMonthKey(next)) return;
    setMonthKey(next);
    // Keep the selection inside the visible month so the panel never points at
    // a day that is not on screen.
    const lastDay = Number(getMonthRange(next).end.slice(8, 10));
    const day = Math.min(Number(selectedDate.slice(8, 10)), lastDay);
    setSelectedDate(`${next}-${String(day).padStart(2, "0")}`);
  }

  function goToToday() {
    setSelectedDate(today);
    setMonthKey(toMonthKey(today));
  }

  async function handleToggleTask(task: TaskRecord) {
    if (togglingTaskIds[task.id]) return;
    setFeedback({ kind: "idle" });

    if (!isBrowserOnline()) {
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
        const mapped = mapTaskError(error, "toggle", isBrowserOnline());
        setFeedback({ kind: mapped.kind, message: mapped.message });
        return;
      }

      const updated = normalizeTaskRecord(data);
      setTasks((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      router.refresh();
    } catch (error) {
      const mapped = mapTaskError(error, "toggle", isBrowserOnline());
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setTogglingTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }

  /** Resolves to `null` on success or a plain-English error message. */
  async function handleQuickAdd(title: string): Promise<string | null> {
    setFeedback({ kind: "idle" });

    const parsed = taskSchema.safeParse({
      title,
      status: "todo",
      priority: "medium",
      due_date: selectedDate,
      goal_id: null,
      project_id: null,
      milestone_label: null,
    });
    if (!parsed.success) {
      return parsed.error.issues[0]?.message ?? "Check the task and try again.";
    }

    if (!isBrowserOnline()) {
      setIsOffline(true);
      return "You appear to be offline. Reconnect to the internet to save this task.";
    }

    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("tasks")
        .insert({
          title: parsed.data.title,
          status: parsed.data.status,
          priority: parsed.data.priority,
          due_date: parsed.data.due_date,
          completed_at: null,
          goal_id: null,
          project_id: null,
          milestone_label: null,
        })
        .select(TASK_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        return mapTaskError(error, "create", isBrowserOnline()).message;
      }

      const created = normalizeTaskRecord(data);
      setTasks((prev) => [...prev, created]);
      setFeedback({
        kind: "success",
        message: `Added "${created.title}" to ${selectedDate}.`,
      });
      router.refresh();
      return null;
    } catch (error) {
      return mapTaskError(error, "create", isBrowserOnline()).message;
    }
  }

  async function handleToggleHabit(dayHabit: DayHabit) {
    const { habit, done } = dayHabit;
    if (togglingHabitIds[habit.id]) return;
    setFeedback({ kind: "idle" });

    const date = selectedDate;
    if (compareDates(date, today) > 0 && !done) {
      setFeedback({
        kind: "error",
        message: "You can check in on the day itself, not ahead of time.",
      });
      return;
    }

    const parsed = habitLogToggleSchema.safeParse({
      habit_id: habit.id,
      completed_date: date,
    });
    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message: "Unable to record this check-in. Reload and try again.",
      });
      return;
    }

    if (!isBrowserOnline()) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save this check-in.",
      });
      return;
    }

    setTogglingHabitIds((prev) => ({ ...prev, [habit.id]: true }));

    try {
      const supabase = createBrowserSupabaseClient();

      if (!done) {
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
            // 23505 unique conflict: the check-in is already persisted, so treat it as done.
            setHabitLogs((prev) =>
              prev.some(
                (log) =>
                  log.habit_id === habit.id && log.completed_date === date,
              )
                ? prev
                : [
                    ...prev,
                    {
                      id: `existing-${habit.id}-${date}`,
                      habit_id: habit.id,
                      completed_date: date,
                    },
                  ],
            );
            router.refresh();
            return;
          }
          const mapped = mapHabitError(error, "checkin", isBrowserOnline());
          setFeedback({ kind: mapped.kind, message: mapped.message });
          return;
        }

        if (data) {
          setHabitLogs((prev) =>
            prev.some(
              (log) =>
                log.habit_id === data.habit_id &&
                log.completed_date === data.completed_date,
            )
              ? prev
              : [
                  ...prev,
                  {
                    id: data.id,
                    habit_id: data.habit_id,
                    completed_date: data.completed_date,
                  },
                ],
          );
        }
        router.refresh();
      } else {
        const { error } = await supabase
          .from("habit_logs")
          .delete()
          .eq("habit_id", parsed.data.habit_id)
          .eq("completed_date", parsed.data.completed_date);

        if (error) {
          const mapped = mapHabitError(error, "checkin", isBrowserOnline());
          setFeedback({ kind: mapped.kind, message: mapped.message });
          return;
        }

        setHabitLogs((prev) =>
          prev.filter(
            (log) =>
              !(log.habit_id === habit.id && log.completed_date === date),
          ),
        );
        router.refresh();
      }
    } catch (error) {
      const mapped = mapHabitError(error, "checkin", isBrowserOnline());
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setTogglingHabitIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  function openTaskModal(mode: "create" | "edit", task: TaskRecord | null) {
    setFeedback({ kind: "idle" });
    setTaskModal((prev) => ({
      open: true,
      mode,
      task,
      openKey: prev.openKey + 1,
    }));
  }

  function handleTaskSaved(saved: TaskRecord, mode: "create" | "edit") {
    setTasks((prev) =>
      mode === "edit"
        ? prev.map((item) => (item.id === saved.id ? saved : item))
        : [...prev, saved],
    );
    setFeedback({
      kind: "success",
      message:
        mode === "create" ? `Created "${saved.title}".` : `Updated "${saved.title}".`,
    });
    router.refresh();
  }

  return (
    <section aria-labelledby="calendar-heading" className="space-y-6">
      <header className="space-y-1.5 border-b border-border pb-6">
        <h1
          id="calendar-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          Calendar
        </h1>
        <p className="text-sm text-muted-foreground">
          Tasks by due date and fixed-day habit check-ins, in your local
          timezone ({timeZone}). Weeks start on{" "}
          {weekStartsOn === 1 ? "Monday" : "Sunday"}.
        </p>
      </header>

      {isOffline ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary/70 px-4 py-3 text-sm text-foreground"
        >
          <WifiOff
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p>
            You are currently offline. You can browse the calendar, but
            checking off habits and adding tasks require an internet
            connection.
          </p>
        </div>
      ) : null}

      {secondaryWarning ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <p>{secondaryWarning}</p>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Reload</span>
          </button>
        </div>
      ) : null}

      {feedback.kind !== "idle" ? (
        <div
          role={feedback.kind === "success" ? "status" : "alert"}
          className={cn(
            "flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm",
            feedback.kind === "success"
              ? "border-primary/25 bg-primary/10 text-foreground"
              : feedback.kind === "offline"
                ? "border-border bg-secondary/70 text-foreground"
                : "border-destructive/30 bg-destructive/10 text-foreground",
          )}
        >
          <div className="flex items-start gap-2.5">
            {feedback.kind === "success" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-foreground"
                aria-hidden="true"
              />
            ) : feedback.kind === "offline" ? (
              <WifiOff
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
            )}
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            aria-label="Dismiss message"
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-4 rounded-xl border border-destructive/30 bg-card p-6"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">
                Could not load your calendar
              </h2>
              <p className="text-sm text-muted-foreground">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {!hasAnyContent ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border bg-card px-5 py-5 sm:flex-row sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
                <CalendarDays className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1 space-y-0.5">
                <h2 className="text-sm font-semibold text-foreground">
                  Nothing on your calendar yet
                </h2>
                <p className="text-xs text-muted-foreground">
                  Add a task with a due date, or create a fixed-day habit. You
                  can also add a task straight from any day below.
                </p>
              </div>
              <div className="flex gap-2">
                <Link
                  href="/tasks"
                  className="group inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span>Go to Tasks</span>
                  <ArrowRight
                    className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/habits"
                  className="group inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span>Go to Habits</span>
                  <ArrowRight
                    className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23.5rem]">
            <MonthGrid
              monthKey={monthKey}
              weekStartsOn={weekStartsOn}
              today={today}
              selectedDate={selectedDate}
              summaries={summaries}
              onSelectDate={selectDate}
              onChangeMonth={changeMonth}
              onGoToToday={goToToday}
            />
            <SelectedDayPanel
              date={selectedDate}
              today={today}
              weekStartsOn={weekStartsOn}
              tasks={selectedTasks}
              dayHabits={selectedHabits}
              weeklyProgress={weeklyProgress}
              goalsById={goalsById}
              projectsById={projectsById}
              togglingTaskIds={togglingTaskIds}
              togglingHabitIds={togglingHabitIds}
              isOffline={isOffline}
              onToggleTask={(task) => void handleToggleTask(task)}
              onEditTask={(task) => openTaskModal("edit", task)}
              onToggleHabit={(entry) => void handleToggleHabit(entry)}
              onQuickAdd={handleQuickAdd}
              onOpenFullForm={() => openTaskModal("create", null)}
            />
          </div>
        </>
      )}

      {taskModal.open ? (
        <TaskModal
          key={`${taskModal.mode}-${taskModal.task?.id ?? "new"}-${taskModal.openKey}`}
          open={taskModal.open}
          onClose={() =>
            setTaskModal((prev) => ({ ...prev, open: false, task: null }))
          }
          mode={taskModal.mode}
          goals={goals}
          projects={projects}
          initialTask={taskModal.task}
          defaultDueDate={selectedDate}
          onSaved={handleTaskSaved}
        />
      ) : null}
    </section>
  );
}
