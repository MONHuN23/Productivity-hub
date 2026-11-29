"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Flame,
  Plus,
  RefreshCw,
  Repeat,
  WifiOff,
  X,
} from "lucide-react";

import { DeleteHabitDialog } from "@/components/habits/DeleteHabitDialog";
import { HabitCard } from "@/components/habits/HabitCard";
import { HabitModal } from "@/components/habits/HabitModal";
import type { LocalDate, WeekStartsOn } from "@/lib/domain/dates";
import {
  computeHabitMetrics,
  formatLongLocalDate,
  normalizeHabitRecord,
  type GoalOption,
  type HabitGoalRecord,
  type HabitLogRecord,
  type HabitMetrics,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  habitLogToggleSchema,
  isDuplicateKeyError,
  mapHabitError,
  type HabitScheduleType,
} from "@/lib/validation/habits";
import type { MappedCrudError } from "@/lib/validation/life-areas";

type StatusView = "active" | "archived";
type ScheduleFilter = "all" | HabitScheduleType;

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface HabitsWorkspaceProps {
  readonly initialHabits: readonly HabitRecord[];
  readonly initialHabitGoals: readonly HabitGoalRecord[];
  readonly initialHabitLogs: readonly HabitLogRecord[];
  readonly goals: readonly GoalOption[];
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
  readonly loadError: string | null;
  readonly secondaryWarning: string | null;
}

function sortHabits(habits: readonly HabitRecord[]): HabitRecord[] {
  return [...habits].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function HabitsWorkspace({
  initialHabits,
  initialHabitGoals,
  initialHabitLogs,
  goals,
  today,
  weekStartsOn,
  loadError,
  secondaryWarning,
}: HabitsWorkspaceProps) {
  const router = useRouter();

  const [habits, setHabits] = useState<HabitRecord[]>(() =>
    sortHabits(initialHabits),
  );
  const [habitGoals, setHabitGoals] = useState<HabitGoalRecord[]>(() => [
    ...initialHabitGoals,
  ]);
  const [habitLogs, setHabitLogs] = useState<HabitLogRecord[]>(() => [
    ...initialHabitLogs,
  ]);

  const [statusView, setStatusView] = useState<StatusView>("active");
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>("all");
  const [goalFilter, setGoalFilter] = useState<string>("all");
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });

  const [togglingHabitIds, setTogglingHabitIds] = useState<
    Readonly<Record<string, boolean>>
  >({});
  const [archivingHabitIds, setArchivingHabitIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

  const [habitModal, setHabitModal] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit";
    readonly habit: HabitRecord | null;
    readonly openKey: number;
  }>({ open: false, mode: "create", habit: null, openKey: 0 });

  const [deleteTarget, setDeleteTarget] = useState<HabitRecord | null>(null);

  // Sync local state when server props refresh via router.refresh()
  const [prevInitialHabits, setPrevInitialHabits] = useState(initialHabits);
  const [prevInitialHabitGoals, setPrevInitialHabitGoals] =
    useState(initialHabitGoals);
  const [prevInitialHabitLogs, setPrevInitialHabitLogs] =
    useState(initialHabitLogs);

  if (prevInitialHabits !== initialHabits) {
    setPrevInitialHabits(initialHabits);
    setHabits(sortHabits(initialHabits));
  }

  if (prevInitialHabitGoals !== initialHabitGoals) {
    setPrevInitialHabitGoals(initialHabitGoals);
    setHabitGoals([...initialHabitGoals]);
  }

  if (prevInitialHabitLogs !== initialHabitLogs) {
    setPrevInitialHabitLogs(initialHabitLogs);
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

  const goalsById = useMemo(() => {
    const map = new Map<string, GoalOption>();
    for (const goal of goals) {
      map.set(goal.id, goal);
    }
    return map;
  }, [goals]);

  const linkedGoalIdsByHabitId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of habitGoals) {
      const list = map.get(link.habit_id) ?? [];
      if (!list.includes(link.goal_id)) {
        list.push(link.goal_id);
      }
      map.set(link.habit_id, list);
    }
    return map;
  }, [habitGoals]);

  const logDatesByHabitId = useMemo(() => {
    const map = new Map<string, LocalDate[]>();
    for (const log of habitLogs) {
      const list = map.get(log.habit_id) ?? [];
      list.push(log.completed_date);
      map.set(log.habit_id, list);
    }
    return map;
  }, [habitLogs]);

  const metricsByHabitId = useMemo(() => {
    const map = new Map<string, HabitMetrics>();
    for (const habit of habits) {
      map.set(
        habit.id,
        computeHabitMetrics({
          habit,
          logDates: logDatesByHabitId.get(habit.id) ?? [],
          today,
          weekStartsOn,
        }),
      );
    }
    return map;
  }, [habits, logDatesByHabitId, today, weekStartsOn]);

  const activeHabits = useMemo(
    () => habits.filter((habit) => habit.archived_at === null),
    [habits],
  );
  const archivedHabits = useMemo(
    () => habits.filter((habit) => habit.archived_at !== null),
    [habits],
  );

  const completedTodayCount = useMemo(() => {
    let count = 0;
    for (const habit of activeHabits) {
      if (metricsByHabitId.get(habit.id)?.isCompletedToday) {
        count += 1;
      }
    }
    return count;
  }, [activeHabits, metricsByHabitId]);

  const filteredHabits = useMemo(() => {
    const base = statusView === "active" ? activeHabits : archivedHabits;
    return base.filter((habit) => {
      if (scheduleFilter !== "all" && habit.schedule_type !== scheduleFilter) {
        return false;
      }
      if (goalFilter === "unlinked") {
        const linked = linkedGoalIdsByHabitId.get(habit.id) ?? [];
        return linked.length === 0;
      }
      if (goalFilter !== "all") {
        const linked = linkedGoalIdsByHabitId.get(habit.id) ?? [];
        return linked.includes(goalFilter);
      }
      return true;
    });
  }, [
    statusView,
    activeHabits,
    archivedHabits,
    scheduleFilter,
    goalFilter,
    linkedGoalIdsByHabitId,
  ]);

  const hasActiveFilters = scheduleFilter !== "all" || goalFilter !== "all";
  const formattedToday = useMemo(() => formatLongLocalDate(today), [today]);

  function openCreateModal() {
    setFeedback({ kind: "idle" });
    setHabitModal((prev) => ({
      open: true,
      mode: "create",
      habit: null,
      openKey: prev.openKey + 1,
    }));
  }

  function openEditModal(habit: HabitRecord) {
    setFeedback({ kind: "idle" });
    setHabitModal((prev) => ({
      open: true,
      mode: "edit",
      habit,
      openKey: prev.openKey + 1,
    }));
  }

  function replaceHabitLinks(habitId: string, nextGoalIds: readonly string[]) {
    setHabitGoals((prev) => [
      ...prev.filter((link) => link.habit_id !== habitId),
      ...nextGoalIds.map((goalId) => ({ habit_id: habitId, goal_id: goalId })),
    ]);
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
        ? sortHabits([...prev, habit])
        : sortHabits(prev.map((item) => (item.id === habit.id ? habit : item))),
    );
    replaceHabitLinks(habit.id, goalIds);

    if (warning) {
      setFeedback({ kind: warning.kind, message: warning.message });
    } else {
      setFeedback({
        kind: "success",
        message:
          mode === "create"
            ? `Created "${habit.title}".`
            : `Updated "${habit.title}".`,
      });
    }

    router.refresh();
  }

  function handleHabitPartialSync(
    habit: HabitRecord,
    reconciledGoalIds: readonly string[],
  ) {
    setHabits((prev) =>
      sortHabits(prev.map((item) => (item.id === habit.id ? habit : item))),
    );
    replaceHabitLinks(habit.id, reconciledGoalIds);
    router.refresh();
  }

  function handleHabitDeleted(habitId: string) {
    const deleted = habits.find((item) => item.id === habitId);
    setHabits((prev) => prev.filter((item) => item.id !== habitId));
    setHabitGoals((prev) => prev.filter((link) => link.habit_id !== habitId));
    setHabitLogs((prev) => prev.filter((log) => log.habit_id !== habitId));
    setFeedback({
      kind: "success",
      message: deleted ? `Deleted "${deleted.title}".` : "Habit deleted.",
    });
    router.refresh();
  }

  async function handleToggleCheckIn(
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
            // Treat 23505 unique conflict idempotently: today's check-in is already persisted.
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
      setTogglingHabitIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  async function handleToggleArchive(habit: HabitRecord) {
    if (archivingHabitIds[habit.id]) return;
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

    setArchivingHabitIds((prev) => ({ ...prev, [habit.id]: true }));

    try {
      const supabase = createBrowserSupabaseClient();
      const nextArchivedAt = isCurrentlyArchived
        ? null
        : new Date().toISOString();

      const { data, error } = await supabase
        .from("habits")
        .update({ archived_at: nextArchivedAt })
        .eq("id", habit.id)
        .select(
          "id, title, schedule_type, days_of_week, target_per_week, archived_at, created_at, updated_at",
        )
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
        sortHabits(
          prev.map((item) => (item.id === updated.id ? updated : item)),
        ),
      );
      setFeedback({
        kind: "success",
        message: isCurrentlyArchived
          ? `Restored "${updated.title}" to active habits.`
          : `Archived "${updated.title}".`,
      });
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapHabitError(error, action, online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
    } finally {
      setArchivingHabitIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  return (
    <section aria-labelledby="habits-heading" className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <h1
            id="habits-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Habits
          </h1>
          <p className="text-sm text-muted-foreground">
            {formattedToday} ·{" "}
            {activeHabits.length === 0
              ? "No active habits yet"
              : `${completedTodayCount} of ${activeHabits.length} active ${
                  activeHabits.length === 1 ? "habit" : "habits"
                } checked in today`}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Habit</span>
        </button>
      </header>

      {/* Offline Banner */}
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
            You are currently offline. You can browse your habits, but creating,
            editing, and checking in require an internet connection.
          </p>
        </div>
      ) : null}

      {/* Secondary Warning (e.g. goals couldn't load) */}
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

      {/* Mutation Feedback Banner */}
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

      {/* SSR Load Error State */}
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
                Could not load your habits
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
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter habits by archive state"
              className="inline-flex rounded-lg border border-border bg-card p-1"
            >
              <button
                type="button"
                aria-pressed={statusView === "active"}
                onClick={() => setStatusView("active")}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  statusView === "active"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                Active ({activeHabits.length})
              </button>
              <button
                type="button"
                aria-pressed={statusView === "archived"}
                onClick={() => setStatusView("archived")}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  statusView === "archived"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                Archived ({archivedHabits.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="habits-schedule-filter"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Schedule
                </label>
                <select
                  id="habits-schedule-filter"
                  value={scheduleFilter}
                  onChange={(event) =>
                    setScheduleFilter(event.target.value as ScheduleFilter)
                  }
                  className="rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All schedules</option>
                  <option value="fixed_days">Fixed days</option>
                  <option value="weekly_target">Weekly target</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="habits-goal-filter"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Goal
                </label>
                <select
                  id="habits-goal-filter"
                  value={goalFilter}
                  onChange={(event) => setGoalFilter(event.target.value)}
                  className="max-w-56 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All goals</option>
                  <option value="unlinked">Unlinked habits</option>
                  {goals.map((goal) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title} ({goal.life_area_name})
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setScheduleFilter("all");
                    setGoalFilter("all");
                  }}
                  className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          </div>

          {/* Content: Empty States or Habit Grid */}
          {filteredHabits.length === 0 ? (
            statusView === "active" && activeHabits.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-foreground">
                  <Flame className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <h2 className="text-base font-semibold text-foreground">
                    Build your first habit
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Track steady routines with either{" "}
                    <span className="font-medium text-foreground">
                      Fixed days
                    </span>{" "}
                    (specific days like Mon, Wed, Fri) or a{" "}
                    <span className="font-medium text-foreground">
                      Weekly target
                    </span>{" "}
                    (flexible 1–7 times per week), and link them to one or more
                    goals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>New Habit</span>
                </button>
              </div>
            ) : statusView === "archived" && archivedHabits.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center">
                <Repeat
                  className="h-5 w-5 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">
                    No archived habits
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    When you pause a habit, archive it to keep its check-in
                    history without cluttering your daily list.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center">
                <h2 className="text-sm font-semibold text-foreground">
                  No habits match these filters
                </h2>
                <p className="text-xs text-muted-foreground">
                  Try clearing your schedule or goal filter to see more habits.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setScheduleFilter("all");
                    setGoalFilter("all");
                  }}
                  className="rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Clear filters
                </button>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredHabits.map((habit) => {
                const metrics = metricsByHabitId.get(habit.id);
                if (!metrics) return null;
                const linkedIds = linkedGoalIdsByHabitId.get(habit.id) ?? [];
                const linkedGoals = linkedIds
                  .map((id) => goalsById.get(id))
                  .filter((goal): goal is GoalOption => goal !== undefined);

                return (
                  <HabitCard
                    key={habit.id}
                    habit={habit}
                    metrics={metrics}
                    linkedGoals={linkedGoals}
                    isTogglingCheckIn={Boolean(togglingHabitIds[habit.id])}
                    isArchiving={Boolean(archivingHabitIds[habit.id])}
                    onToggleCheckIn={(target, done) =>
                      void handleToggleCheckIn(target, done)
                    }
                    onEdit={openEditModal}
                    onToggleArchive={(target) =>
                      void handleToggleArchive(target)
                    }
                    onDelete={(target) => setDeleteTarget(target)}
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create / Edit Habit Modal */}
      {habitModal.open ? (
        <HabitModal
          key={`${habitModal.mode}-${habitModal.habit?.id ?? "new"}-${habitModal.openKey}`}
          open={habitModal.open}
          onClose={() =>
            setHabitModal((prev) => ({ ...prev, open: false, habit: null }))
          }
          mode={habitModal.mode}
          initialHabit={habitModal.habit}
          initialLinkedGoalIds={
            habitModal.habit
              ? (linkedGoalIdsByHabitId.get(habitModal.habit.id) ?? [])
              : []
          }
          defaultGoalId={
            goalFilter !== "all" && goalFilter !== "unlinked"
              ? goalFilter
              : null
          }
          goals={goals}
          weekStartsOn={weekStartsOn}
          onSaved={handleHabitSaved}
          onPartialSync={handleHabitPartialSync}
          onRequestToggleArchive={(target) => void handleToggleArchive(target)}
          onRequestDelete={(target) => setDeleteTarget(target)}
        />
      ) : null}

      {/* Delete Habit Confirmation Dialog */}
      {deleteTarget ? (
        <DeleteHabitDialog
          key={deleteTarget.id}
          open={Boolean(deleteTarget)}
          habit={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={handleHabitDeleted}
        />
      ) : null}
    </section>
  );
}
