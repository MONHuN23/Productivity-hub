"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";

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
  formatLongLocalDate,
  formatHabitSchedule,
} from "@/lib/habits/habit-metrics";
import type { TaskRecord } from "@/lib/projects/project-helpers";
import { cn } from "@/lib/utils";
import { TASK_TITLE_MAX, taskSchema } from "@/lib/validation/tasks";

interface SelectedDayPanelProps {
  readonly date: LocalDate;
  readonly today: LocalDate;
  readonly weekStartsOn: WeekStartsOn;
  readonly tasks: readonly TaskRecord[];
  readonly dayHabits: readonly DayHabit[];
  readonly weeklyProgress: readonly WeeklyHabitProgress[];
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

  const isFuture = compareDates(date, today) > 0;
  const weekRange = weeklyProgress[0]?.range ?? null;
  const longDate = formatLongLocalDate(date);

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
      className="space-y-6 rounded-xl border border-border bg-card p-5"
    >
      <header className="space-y-1">
        <h2
          id="selected-day-heading"
          aria-live="polite"
          className="text-base font-semibold text-foreground"
        >
          {longDate}
        </h2>
        {date === today ? (
          <p className="text-xs text-muted-foreground">Today</p>
        ) : null}
      </header>

      {/* Tasks due */}
      <section aria-labelledby="day-tasks-heading" className="space-y-2.5">
        <h3
          id="day-tasks-heading"
          className="text-sm font-semibold text-foreground"
        >
          Tasks due
        </h3>
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No tasks are due on this day.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {tasks.map((task) => {
              const busy = Boolean(togglingTaskIds[task.id]);
              const inputId = `day-task-${task.id}`;
              return (
                <li
                  key={task.id}
                  className="flex items-center gap-2.5 rounded-md border border-border bg-background px-3 py-2"
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={task.status === "done"}
                    disabled={busy || isOffline}
                    onChange={() => onToggleTask(task)}
                    className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  <label
                    htmlFor={inputId}
                    className={cn(
                      "min-w-0 flex-1 truncate text-sm text-foreground",
                      task.status === "done" &&
                        "text-muted-foreground line-through",
                    )}
                  >
                    {task.title}
                  </label>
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
                    className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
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
            className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            More options (priority, goal, project)
          </button>
        </form>
      </section>

      {/* Fixed-day habits */}
      <section aria-labelledby="day-habits-heading" className="space-y-2.5">
        <h3
          id="day-habits-heading"
          className="text-sm font-semibold text-foreground"
        >
          Habits
        </h3>
        {dayHabits.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No fixed-day habits are scheduled for this day.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {dayHabits.map((entry) => {
              const busy = Boolean(togglingHabitIds[entry.habit.id]);
              const inputId = `day-habit-${entry.habit.id}`;
              return (
                <li
                  key={entry.habit.id}
                  className="flex items-center gap-2.5 rounded-md border border-border bg-background px-3 py-2"
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={entry.done}
                    disabled={busy || isOffline || (isFuture && !entry.done)}
                    onChange={() => onToggleHabit(entry)}
                    className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  <label
                    htmlFor={inputId}
                    className="min-w-0 flex-1 text-sm text-foreground"
                  >
                    <span className="block truncate">{entry.habit.title}</span>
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
      <section aria-labelledby="day-weekly-heading" className="space-y-2.5">
        <h3
          id="day-weekly-heading"
          className="text-sm font-semibold text-foreground"
        >
          Weekly targets
          {weekRange ? (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {formatShortLocalDate(weekRange.start)} –{" "}
              {formatShortLocalDate(weekRange.end)}
            </span>
          ) : null}
        </h3>
        {weeklyProgress.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No weekly-target habits yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {weeklyProgress.map((progress) => (
              <li key={progress.habit.id} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-foreground">
                    {progress.habit.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {progress.completed} of {progress.target}
                    {progress.met ? " · met" : ""}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${progress.habit.title} weekly progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress.percent}
                  aria-valuetext={`${progress.completed} of ${progress.target} check-ins this week`}
                  className="h-2 overflow-hidden rounded-full bg-secondary"
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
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
