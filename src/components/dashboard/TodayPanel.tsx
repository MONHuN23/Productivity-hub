"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckSquare,
  Flame,
  FolderKanban,
  Loader2,
  Repeat,
  Target,
} from "lucide-react";

import type {
  DashboardTodayHabits,
  DashboardTodayTasks,
} from "@/lib/dashboard/dashboard-helpers";
import { isLocalDate } from "@/lib/domain/dates";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import type { HabitRecord } from "@/lib/habits/habit-metrics";
import type { TaskRecord } from "@/lib/projects/project-helpers";
import { cn } from "@/lib/utils";
import type { TaskPriority } from "@/lib/validation/tasks";

interface TodayPanelProps {
  readonly todayTasks: DashboardTodayTasks;
  readonly todayHabits: DashboardTodayHabits;
  readonly projectTitlesById: ReadonlyMap<string, string>;
  readonly goalTitlesById: ReadonlyMap<string, string>;
  readonly togglingTaskIds: Readonly<Record<string, boolean>>;
  readonly togglingHabitIds: Readonly<Record<string, boolean>>;
  readonly isOffline: boolean;
  readonly onToggleTask: (task: TaskRecord) => void;
  readonly onToggleHabit: (habit: HabitRecord, currentlyDone: boolean) => void;
}

const PRIORITY_STYLES: Record<
  TaskPriority,
  { readonly label: string; readonly className: string }
> = {
  high: {
    label: "High",
    className:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300",
  },
  medium: {
    label: "Medium",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300",
  },
  low: {
    label: "Low",
    className: "border-border bg-muted/60 text-muted-foreground",
  },
};

export function TodayPanel({
  todayTasks,
  todayHabits,
  projectTitlesById,
  goalTitlesById,
  togglingTaskIds,
  togglingHabitIds,
  isOffline,
  onToggleTask,
  onToggleHabit,
}: TodayPanelProps) {
  const hasTasks = todayTasks.totalCount > 0;
  const openTasksCount =
    todayTasks.overdueCount + todayTasks.dueTodayIncompleteCount;

  function renderTaskItem(task: TaskRecord, isOverdueBucket: boolean) {
    const isDone = task.status === "done";
    const isToggling = Boolean(togglingTaskIds[task.id]);
    const priorityMeta = PRIORITY_STYLES[task.priority];
    const projectTitle = task.project_id
      ? projectTitlesById.get(task.project_id) ?? null
      : null;
    const goalTitle = task.goal_id
      ? goalTitlesById.get(task.goal_id) ?? null
      : null;

    return (
      <li
        key={task.id}
        className={cn(
          "flex items-start gap-3 rounded-lg border px-3.5 py-2.5 transition-colors",
          isDone
            ? "border-border/60 bg-muted/30"
            : isOverdueBucket
              ? "border-amber-200/80 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20"
              : "border-border bg-background",
        )}
      >
        <button
          type="button"
          onClick={() => onToggleTask(task)}
          disabled={isToggling || isOffline}
          aria-pressed={isDone}
          aria-label={
            isDone
              ? `Mark "${task.title}" as incomplete`
              : `Mark "${task.title}" as done`
          }
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
            isDone
              ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
              : "border-muted-foreground/50 bg-background text-transparent hover:border-foreground",
          )}
        >
          {isToggling ? (
            <Loader2
              className={cn(
                "h-3 w-3 animate-spin",
                isDone ? "text-white" : "text-muted-foreground",
              )}
              aria-hidden="true"
            />
          ) : (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <p
              className={cn(
                "truncate text-sm font-medium",
                isDone
                  ? "text-muted-foreground line-through"
                  : "text-foreground",
              )}
              title={task.title}
            >
              {task.title}
            </p>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                priorityMeta.className,
              )}
            >
              {priorityMeta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {isOverdueBucket && !isDone && task.due_date && isLocalDate(task.due_date) ? (
              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Overdue · {formatLocalDateDisplay(task.due_date)}
              </span>
            ) : task.due_date && isLocalDate(task.due_date) ? (
              <span>
                {isOverdueBucket
                  ? `Due ${formatLocalDateDisplay(task.due_date)}`
                  : "Due today"}
              </span>
            ) : null}

            {task.status === "in_progress" ? (
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                In progress
              </span>
            ) : null}

            {projectTitle && task.project_id ? (
              <Link
                href={`/projects/${task.project_id}`}
                className="inline-flex max-w-[180px] items-center gap-1 truncate rounded bg-muted px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
              >
                <FolderKanban className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{projectTitle}</span>
              </Link>
            ) : null}

            {goalTitle && task.goal_id ? (
              <Link
                href={`/goals/${task.goal_id}`}
                className="inline-flex max-w-[160px] items-center gap-1 truncate rounded bg-muted px-1.5 py-0.5 text-[11px] text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Target className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{goalTitle}</span>
              </Link>
            ) : null}
          </div>
        </div>
      </li>
    );
  }

  return (
    <section
      aria-labelledby="dashboard-today-heading"
      className="space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2
            id="dashboard-today-heading"
            className="text-base font-semibold tracking-tight text-foreground"
          >
            Today
          </h2>
          <p className="text-xs text-muted-foreground">
            Check off overdue tasks, due-today work, and daily routines.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Today's Tasks Card */}
        <div className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
            <div className="flex items-center gap-2">
              <CheckSquare
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-foreground">
                Tasks Due
              </h3>
              {hasTasks ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {openTasksCount === 0
                    ? "All done"
                    : `${openTasksCount} remaining`}
                </span>
              ) : null}
            </div>
            <Link
              href="/tasks"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              View tasks
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 flex-1 space-y-4">
            {!hasTasks ? (
              <div className="flex flex-col items-start justify-center rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-left">
                <p className="text-sm font-medium text-foreground">
                  Nothing overdue or due today
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Plan upcoming work in Tasks or schedule due dates on your
                  Calendar.
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <Link
                    href="/tasks"
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Go to Tasks
                  </Link>
                  <Link
                    href="/calendar"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Calendar
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {todayTasks.overdue.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        Overdue ({todayTasks.overdueCount})
                      </h4>
                    </div>
                    <ul className="space-y-2" aria-label="Overdue tasks">
                      {todayTasks.overdue.map((task) =>
                        renderTaskItem(task, true),
                      )}
                    </ul>
                  </div>
                ) : null}

                {todayTasks.dueToday.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Due Today ({todayTasks.dueTodayIncompleteCount}{" "}
                        open)
                      </h4>
                    </div>
                    <ul className="space-y-2" aria-label="Tasks due today">
                      {todayTasks.dueToday.map((task) =>
                        renderTaskItem(task, false),
                      )}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>

        {/* Today's Habits Card */}
        <div className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
            <div className="flex items-center gap-2">
              <Repeat
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-foreground">
                Today&apos;s Habits
              </h3>
              {todayHabits.totalCount > 0 ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {todayHabits.completedTodayCount} / {todayHabits.totalCount}{" "}
                  done
                </span>
              ) : null}
            </div>
            <Link
              href="/habits"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              View habits
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 flex-1">
            {todayHabits.items.length === 0 ? (
              <div className="flex flex-col items-start justify-center rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-left">
                <p className="text-sm font-medium text-foreground">
                  {todayHabits.activeHabitCount === 0
                    ? "No active habits yet"
                    : "No habits scheduled for today"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {todayHabits.activeHabitCount === 0
                    ? "Create fixed-day or weekly-target routines to build streaks and 7-day consistency."
                    : "Your fixed-day habits are resting today. You can review your full schedule in Habits."}
                </p>
                <Link
                  href="/habits"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                  {todayHabits.activeHabitCount === 0
                    ? "Create a habit"
                    : "Manage habits"}
                </Link>
              </div>
            ) : (
              <ul className="space-y-2.5" aria-label="Today's habits">
                {todayHabits.items.map(({ habit, metrics }) => {
                  const isDone = metrics.isCompletedToday;
                  const isToggling = Boolean(togglingHabitIds[habit.id]);
                  const isWeekly = habit.schedule_type === "weekly_target";

                  return (
                    <li
                      key={habit.id}
                      className={cn(
                        "flex items-start gap-3 rounded-lg border px-3.5 py-2.5 transition-colors",
                        isDone
                          ? "border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                          : "border-border bg-background",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleHabit(habit, isDone)}
                        disabled={isToggling || isOffline}
                        aria-pressed={isDone}
                        aria-label={
                          isDone
                            ? `Undo today's check-in for "${habit.title}"`
                            : `Check in "${habit.title}" for today`
                        }
                        className={cn(
                          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                          isDone
                            ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
                            : "border-muted-foreground/50 bg-background text-transparent hover:border-foreground",
                        )}
                      >
                        {isToggling ? (
                          <Loader2
                            className={cn(
                              "h-3 w-3 animate-spin",
                              isDone ? "text-white" : "text-muted-foreground",
                            )}
                            aria-hidden="true"
                          />
                        ) : (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={cn(
                              "truncate text-sm font-medium",
                              isDone
                                ? "text-muted-foreground line-through"
                                : "text-foreground",
                            )}
                            title={habit.title}
                          >
                            {habit.title}
                          </p>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                            <Flame
                              className="h-3 w-3 text-amber-600 dark:text-amber-400"
                              aria-hidden="true"
                            />
                            {metrics.streakLabel}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>{metrics.scheduleSummary}</span>
                          {isWeekly ? (
                            <span
                              className={cn(
                                "font-medium",
                                metrics.weeklyMet
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-foreground",
                              )}
                            >
                              {metrics.weeklyCompleted} / {metrics.weeklyTarget}{" "}
                              this week
                            </span>
                          ) : (
                            <span>
                              {isDone ? "Checked in today" : "Scheduled today"}
                            </span>
                          )}
                        </div>

                        {isWeekly ? (
                          <div
                            role="progressbar"
                            aria-label={`${habit.title} weekly progress`}
                            aria-valuenow={metrics.weeklyPercent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-300",
                                metrics.weeklyMet
                                  ? "bg-emerald-600 dark:bg-emerald-500"
                                  : "bg-foreground/75",
                              )}
                              style={{ width: `${metrics.weeklyPercent}%` }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
