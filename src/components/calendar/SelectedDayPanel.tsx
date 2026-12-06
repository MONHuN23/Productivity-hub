"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  FolderKanban,
  Loader2,
  Pencil,
  Plus,
  Target,
} from "lucide-react";

import { ProgressRing } from "@/components/ui/ProgressRing";
import type {
  DayHabit,
  WeeklyHabitProgress,
} from "@/lib/calendar/calendar-helpers";
import { formatShortLocalDate } from "@/lib/calendar/calendar-helpers";
import {
  compareDates,
  type LocalDate,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import {
  formatHabitSchedule,
  formatLongLocalDate,
} from "@/lib/habits/habit-metrics";
import type {
  GoalOption,
  ProjectOption,
  TaskRecord,
} from "@/lib/projects/project-helpers";
import { cn } from "@/lib/utils";
import { TASK_TITLE_MAX, taskSchema } from "@/lib/validation/tasks";

interface SelectedDayPanelProps {
  readonly date: LocalDate;
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
  readonly tasks: readonly TaskRecord[];
  readonly dayHabits: readonly DayHabit[];
  readonly weeklyProgress: readonly WeeklyHabitProgress[];
  readonly goalsById: ReadonlyMap<string, GoalOption>;
  readonly projectsById: ReadonlyMap<string, ProjectOption>;
  readonly togglingTaskIds: Readonly<Record<string, boolean>>;
  readonly togglingHabitIds: Readonly<Record<string, boolean>>;
  readonly isOffline: boolean;
  readonly onToggleTask: (task: TaskRecord) => void;
  readonly onEditTask: (task: TaskRecord) => void;
  readonly onToggleHabit: (dayHabit: DayHabit) => void;
  /** Resolves to `null` on success or a plain-English error message. */
  readonly onQuickAdd: (title: string) => Promise<string | null>;
  readonly onOpenFullForm: () => void;
}

export function SelectedDayPanel({
  date,
  today,
  weekStartsOn,
  tasks,
  dayHabits,
  weeklyProgress,
  goalsById,
  projectsById,
  togglingTaskIds,
  togglingHabitIds,
  isOffline,
  onToggleTask,
  onEditTask,
  onToggleHabit,
  onQuickAdd,
  onOpenFullForm,
}: SelectedDayPanelProps) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const dateComparison = compareDates(date, today);
  const isFuture = dateComparison > 0;
  const isPast = dateComparison < 0;
  const isToday = dateComparison === 0;
  const weekRange = weeklyProgress[0]?.range ?? null;
  const longDate = formatLongLocalDate(date);

  const tasksDoneCount = tasks.filter((task) => task.status === "done").length;
  const habitsDoneCount = dayHabits.filter((entry) => entry.done).length;
  const totalDayItems = tasks.length + dayHabits.length;
  const completedDayItems = tasksDoneCount + habitsDoneCount;
  const dayPercent =
    totalDayItems > 0
      ? Math.round((completedDayItems / totalDayItems) * 100)
      : 0;

  const summaryParts: string[] = [];
  if (tasks.length > 0) {
    summaryParts.push(
      `${tasksDoneCount}/${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`,
    );
  }
  if (dayHabits.length > 0) {
    summaryParts.push(
      `${habitsDoneCount}/${dayHabits.length} ${dayHabits.length === 1 ? "habit" : "habits"}`,
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isAdding) return;
    setError(null);

    const parsed = taskSchema.shape.title.safeParse(title);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a task title.");
      return;
    }

    setIsAdding(true);
    const failure = await onQuickAdd(parsed.data);
    setIsAdding(false);
    if (failure) {
      setError(failure);
      return;
    }
    setTitle("");
  }

  return (
    <aside
      aria-labelledby="selected-day-heading"
      className="space-y-6 rounded-xl border border-border/80 bg-card p-5 shadow-xs"
    >
      {/* Day Summary Header */}
      <header className="flex items-start justify-between gap-3 border-b border-border/60 pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="selected-day-heading"
              aria-live="polite"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              {longDate}
            </h2>
            {isToday ? (
              <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-foreground">
                Today
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {summaryParts.length > 0
              ? summaryParts.join(" · ")
              : "Clear day — nothing scheduled"}
          </p>
        </div>

        {totalDayItems > 0 ? (
          <ProgressRing
            size="sm"
            value={dayPercent}
            tone={dayPercent === 100 ? "success" : "primary"}
            ariaLabel={`Completion for ${longDate}`}
            ariaValueText={`${completedDayItems} of ${totalDayItems} items completed`}
          />
        ) : null}
      </header>

      {/* Tasks due */}
      <section aria-labelledby="day-tasks-heading" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="day-tasks-heading"
            className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Tasks due
          </h3>
          {tasks.length > 0 ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              {tasksDoneCount}/{tasks.length} done
            </span>
          ) : null}
        </div>

        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No tasks are due on this day.
          </p>
        ) : (
          <ul className="space-y-2">
            {tasks.map((task) => {
              const busy = Boolean(togglingTaskIds[task.id]);
              const inputId = `day-task-${task.id}`;
              const isDone = task.status === "done";
              const isOverdueTask = isPast && !isDone;
              const linkedProject = task.project_id
                ? (projectsById.get(task.project_id) ?? null)
                : null;
              const linkedGoal = task.goal_id
                ? (goalsById.get(task.goal_id) ?? null)
                : null;
              const hasContextMeta =
                isOverdueTask || linkedProject !== null || linkedGoal !== null;

              return (
                <li
                  key={task.id}
                  className={cn(
                    "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors",
                    isDone
                      ? "border-border/50 bg-muted/20"
                      : "border-border/70 bg-background/70 hover:border-border hover:bg-accent/30",
                  )}
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={isDone}
                    disabled={busy || isOffline}
                    onChange={() => onToggleTask(task)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label
                      htmlFor={inputId}
                      className={cn(
                        "block cursor-pointer text-sm leading-snug text-foreground",
                        isDone && "text-muted-foreground line-through",
                      )}
                    >
                      {task.title}
                    </label>

                    {hasContextMeta ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {isOverdueTask ? (
                          <span className="inline-flex items-center gap-1 font-medium text-destructive">
                            <CalendarClock
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>Overdue</span>
                          </span>
                        ) : null}

                        {linkedProject ? (
                          <Link
                            href={`/projects/${linkedProject.id}`}
                            className="inline-flex max-w-full items-center gap-1 rounded-md border border-border/80 bg-card px-1.5 py-0.5 text-foreground/90 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <FolderKanban
                              className="h-3 w-3 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="max-w-[140px] truncate">
                              {linkedProject.title}
                            </span>
                          </Link>
                        ) : null}

                        {linkedGoal ? (
                          <Link
                            href={`/goals/${linkedGoal.id}`}
                            className="inline-flex max-w-full items-center gap-1 rounded-md border border-border/80 bg-card px-1.5 py-0.5 text-foreground/90 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <Target
                              className="h-3 w-3 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="max-w-[140px] truncate">
                              {linkedGoal.title}
                            </span>
                          </Link>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {busy ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-muted-foreground"
                        role="img"
                        aria-label="Saving"
                      />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      aria-label={`Edit task: ${task.title}`}
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Quick add */}
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-1.5 pt-1"
          noValidate
        >
          <label
            htmlFor="calendar-quick-add"
            className="block text-xs font-medium text-muted-foreground"
          >
            Add a task due {formatShortLocalDate(date)}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="calendar-quick-add"
              type="text"
              value={title}
              maxLength={TASK_TITLE_MAX}
              onChange={(event) => setTitle(event.target.value)}
              disabled={isAdding}
              placeholder="Task title"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "calendar-quick-add-error" : undefined}
              className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isAdding || isOffline}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAdding ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isAdding ? "Adding…" : "Add"}</span>
            </button>
          </div>
          {error ? (
            <p
              id="calendar-quick-add-error"
              role="alert"
              className="text-xs text-destructive"
            >
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={onOpenFullForm}
            className="text-xs font-medium text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            More options (priority, goal, project)
          </button>
        </form>
      </section>

      {/* Fixed-day habits */}
      <section
        aria-labelledby="day-habits-heading"
        className="space-y-2.5 border-t border-border/60 pt-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id="day-habits-heading"
            className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Habits
          </h3>
          {dayHabits.length > 0 ? (
            <span
              className={cn(
                "text-xs tabular-nums",
                habitsDoneCount >= dayHabits.length
                  ? "font-medium text-success"
                  : "text-muted-foreground",
              )}
            >
              {habitsDoneCount}/{dayHabits.length} done
            </span>
          ) : null}
        </div>

        {dayHabits.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No fixed-day habits are scheduled for this day.
          </p>
        ) : (
          <ul className="space-y-2">
            {dayHabits.map((entry) => {
              const busy = Boolean(togglingHabitIds[entry.habit.id]);
              const inputId = `day-habit-${entry.habit.id}`;
              const disabled = busy || isOffline || (isFuture && !entry.done);
              return (
                <li
                  key={entry.habit.id}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors",
                    entry.done
                      ? "border-success/35 bg-success/5"
                      : "border-border/70 bg-background/70 hover:border-border hover:bg-accent/30",
                  )}
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={entry.done}
                    disabled={disabled}
                    onChange={() => onToggleHabit(entry)}
                    className="h-4 w-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed"
                  />
                  <label
                    htmlFor={inputId}
                    className={cn(
                      "min-w-0 flex-1 text-sm text-foreground",
                      !disabled && "cursor-pointer",
                    )}
                  >
                    <span
                      className={cn(
                        "block truncate leading-snug",
                        entry.done && "font-medium",
                      )}
                    >
                      {entry.habit.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {formatHabitSchedule(entry.habit, weekStartsOn)}
                      {entry.scheduled ? "" : " · not scheduled this day"}
                    </span>
                  </label>
                  {busy ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-muted-foreground"
                      role="img"
                      aria-label="Saving"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {isFuture && dayHabits.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            Check-ins open on the day itself.
          </p>
        ) : null}
      </section>

      {/* Weekly target summary */}
      <section
        aria-labelledby="day-weekly-heading"
        className="space-y-3 border-t border-border/60 pt-5"
      >
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h3
              id="day-weekly-heading"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Weekly targets
            </h3>
            {weekRange ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {formatShortLocalDate(weekRange.start)} –{" "}
                {formatShortLocalDate(weekRange.end)}
              </p>
            ) : null}
          </div>

          <Link
            href="/habits"
            className="group inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-foreground transition-colors hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span>Open Habits</span>
            <ArrowRight
              className="h-3.5 w-3.5 motion-safe:transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>

        {weeklyProgress.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No weekly-target habits yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {weeklyProgress.map((progress) => (
              <li
                key={progress.habit.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/50 px-3 py-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-sm font-medium text-foreground">
                    {progress.habit.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {progress.completed} of {progress.target} this week
                    {progress.met ? (
                      <span className="font-medium text-success"> · met</span>
                    ) : null}
                  </p>
                </div>

                <ProgressRing
                  size="sm"
                  value={progress.percent}
                  valueText={`${progress.completed}/${progress.target}`}
                  tone={progress.met ? "success" : "primary"}
                  ariaLabel={`${progress.habit.title} weekly progress`}
                  ariaValueText={`${progress.completed} of ${progress.target} check-ins this week`}
                />
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          Log weekly-target check-ins on the Habits page.
        </p>
      </section>
    </aside>
  );
}
