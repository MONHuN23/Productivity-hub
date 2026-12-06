"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { ProgressRing } from "@/components/ui/ProgressRing";
import {
  buildMonthMatrix,
  formatMonthLabel,
  getMonthRange,
  shiftMonth,
  type DaySummary,
  type MonthKey,
} from "@/lib/calendar/calendar-helpers";
import {
  addDays,
  compareDates,
  getOrderedWeekdays,
  getWeekRange,
  getWeekStart,
  type LocalDate,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import { formatLongLocalDate } from "@/lib/habits/habit-metrics";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS } from "@/lib/validation/habits";

interface MonthGridProps {
  readonly monthKey: MonthKey;
  readonly weekStartsOn: WeekStartsOn;
  readonly today: LocalDate;
  readonly selectedDate: LocalDate;
  readonly summaries: ReadonlyMap<LocalDate, DaySummary>;
  readonly onSelectDate: (date: LocalDate) => void;
  readonly onChangeMonth: (monthKey: MonthKey) => void;
  readonly onGoToToday: () => void;
}

function describeDay(
  date: LocalDate,
  today: LocalDate,
  summary: DaySummary | undefined,
): string {
  const parts: string[] = [formatLongLocalDate(date)];
  if (date === today) {
    parts.push("today");
  }
  if (summary && summary.tasksDue > 0) {
    const overdue = compareDates(date, today) < 0 && summary.tasksOpen > 0;
    parts.push(
      overdue
        ? `${summary.tasksDue} ${summary.tasksDue === 1 ? "task" : "tasks"} due, ${summary.tasksOpen} overdue`
        : `${summary.tasksDue} ${summary.tasksDue === 1 ? "task" : "tasks"} due, ${summary.tasksOpen} open`,
    );
  }
  if (summary && summary.habitsScheduled > 0) {
    parts.push(
      `${summary.habitsDone} of ${summary.habitsScheduled} habits checked in`,
    );
  }
  if (parts.length === 1 || (parts.length === 2 && date === today)) {
    parts.push("nothing scheduled");
  }
  return parts.join(", ");
}

export function MonthGrid({
  monthKey,
  weekStartsOn,
  today,
  selectedDate,
  summaries,
  onSelectDate,
  onChangeMonth,
  onGoToToday,
}: MonthGridProps) {
  const gridRef = useRef<HTMLTableElement>(null);
  const focusAfterRender = useRef(false);

  const weeks = useMemo(
    () => buildMonthMatrix(monthKey, weekStartsOn),
    [monthKey, weekStartsOn],
  );
  const weekdays = useMemo(
    () => getOrderedWeekdays(weekStartsOn),
    [weekStartsOn],
  );
  const monthLabel = formatMonthLabel(monthKey);

  // The roving tab stop is the selected day when visible, otherwise the first
  // day of the month so the grid is always reachable with Tab.
  const tabStopDate = useMemo(() => {
    const visible = weeks.some((week) =>
      week.some((cell) => cell.date === selectedDate),
    );
    return visible ? selectedDate : `${monthKey}-01`;
  }, [weeks, selectedDate, monthKey]);

  useEffect(() => {
    if (!focusAfterRender.current) return;
    focusAfterRender.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`button[data-date="${selectedDate}"]`)
      ?.focus();
  }, [selectedDate, monthKey]);

  function moveSelection(next: LocalDate) {
    focusAfterRender.current = true;
    onSelectDate(next);
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    date: LocalDate,
  ) {
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        moveSelection(addDays(date, -1));
        break;
      case "ArrowRight":
        event.preventDefault();
        moveSelection(addDays(date, 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        moveSelection(addDays(date, -7));
        break;
      case "ArrowDown":
        event.preventDefault();
        moveSelection(addDays(date, 7));
        break;
      case "Home":
        event.preventDefault();
        moveSelection(getWeekStart(date, weekStartsOn));
        break;
      case "End":
        event.preventDefault();
        moveSelection(getWeekRange(date, weekStartsOn).end);
        break;
      case "PageUp":
      case "PageDown": {
        event.preventDefault();
        const delta = event.key === "PageUp" ? -1 : 1;
        const target = shiftMonth(date.slice(0, 7), delta);
        // Clamp to the target month's last day (e.g. Mar 31 → Feb 28).
        const lastDay = Number(getMonthRange(target).end.slice(8, 10));
        const day = Math.min(Number(date.slice(8, 10)), lastDay);
        moveSelection(`${target}-${String(day).padStart(2, "0")}`);
        break;
      }
      default:
        break;
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-3.5">
        <h2
          id="calendar-month-heading"
          aria-live="polite"
          className="text-lg font-semibold tracking-tight text-foreground"
        >
          {monthLabel}
        </h2>

        <div
          role="group"
          aria-label="Month navigation"
          className="inline-flex items-center overflow-hidden rounded-lg border border-border/80 bg-background"
        >
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, -1))}
            aria-label="Previous month"
            className="inline-flex h-8 w-8 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onGoToToday}
            className="inline-flex h-8 items-center border-x border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, 1))}
            aria-label="Next month"
            className="inline-flex h-8 w-8 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <table
        ref={gridRef}
        role="grid"
        aria-labelledby="calendar-month-heading"
        className="w-full table-fixed border-collapse"
      >
        <thead>
          <tr role="row">
            {weekdays.map((weekday) => (
              <th
                key={weekday}
                role="columnheader"
                scope="col"
                abbr={WEEKDAY_LABELS[weekday].full}
                className="border-b border-border/60 bg-muted/25 px-2 py-2.5 text-center text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                {WEEKDAY_LABELS[weekday].short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, weekIndex) => {
            const isLastWeek = weekIndex === weeks.length - 1;
            return (
              <tr key={week[0]?.date} role="row">
                {week.map((cell) => {
                  const summary = summaries.get(cell.date);
                  const isSelected = cell.date === selectedDate;
                  const isToday = cell.date === today;

                  const hasHabits = Boolean(
                    summary && summary.habitsScheduled > 0,
                  );
                  const habitPercent =
                    summary && summary.habitsScheduled > 0
                      ? Math.round(
                          (summary.habitsDone / summary.habitsScheduled) * 100,
                        )
                      : 0;
                  const allHabitsDone = Boolean(
                    summary &&
                      summary.habitsScheduled > 0 &&
                      summary.habitsDone >= summary.habitsScheduled,
                  );

                  const hasTasks = Boolean(summary && summary.tasksDue > 0);
                  const isPastDay = compareDates(cell.date, today) < 0;
                  const hasOverdueTasks = Boolean(
                    summary && summary.tasksOpen > 0 && isPastDay,
                  );
                  const hasOpenTasks = Boolean(
                    summary && summary.tasksOpen > 0,
                  );

                  return (
                    <td
                      key={cell.date}
                      role="gridcell"
                      aria-selected={isSelected}
                      className={cn(
                        "border-r border-border/50 p-0 align-top last:border-r-0",
                        !isLastWeek && "border-b border-border/50",
                      )}
                    >
                      <button
                        type="button"
                        data-date={cell.date}
                        tabIndex={cell.date === tabStopDate ? 0 : -1}
                        aria-label={describeDay(cell.date, today, summary)}
                        aria-pressed={isSelected}
                        aria-current={isToday ? "date" : undefined}
                        onClick={() => onSelectDate(cell.date)}
                        onKeyDown={(event) => handleKeyDown(event, cell.date)}
                        className={cn(
                          "flex h-28 w-full flex-col justify-between p-2.5 text-left transition-colors hover:bg-accent/45 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                          isSelected &&
                            "bg-accent/70 ring-1 ring-inset ring-primary/55",
                          !cell.inMonth &&
                            !isSelected &&
                            "opacity-45 hover:opacity-75",
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className={cn(
                              "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums",
                              isToday
                                ? "bg-primary font-semibold text-primary-foreground ring-2 ring-primary/20"
                                : cell.inMonth
                                  ? "font-medium text-foreground"
                                  : "font-normal text-muted-foreground",
                            )}
                          >
                            {Number(cell.date.slice(8, 10))}
                          </span>
                        </div>

                        {hasHabits || hasTasks ? (
                          <div
                            aria-hidden="true"
                            className="flex w-full items-center justify-between gap-1.5"
                          >
                            {hasHabits && summary ? (
                              <span
                                title={`${summary.habitsDone} of ${summary.habitsScheduled} habits done`}
                                className="inline-flex min-w-0 items-center"
                              >
                                <ProgressRing
                                  size="xs"
                                  value={habitPercent}
                                  tone={allHabitsDone ? "success" : "primary"}
                                  showValue
                                  valueText={`${summary.habitsDone}/${summary.habitsScheduled}`}
                                  ariaLabel={`${summary.habitsDone} of ${summary.habitsScheduled} habits done`}
                                  valueClassName={cn(
                                    "text-[11px]",
                                    allHabitsDone
                                      ? "font-medium text-success"
                                      : "text-muted-foreground",
                                  )}
                                />
                              </span>
                            ) : (
                              <span />
                            )}

                            {hasTasks && summary ? (
                              <span
                                title={
                                  hasOverdueTasks
                                    ? `${summary.tasksOpen} overdue ${summary.tasksOpen === 1 ? "task" : "tasks"}`
                                    : hasOpenTasks
                                      ? `${summary.tasksOpen} open ${summary.tasksOpen === 1 ? "task" : "tasks"}`
                                      : `All ${summary.tasksDue} ${summary.tasksDue === 1 ? "task" : "tasks"} done`
                                }
                                className={cn(
                                  "inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums",
                                  hasOverdueTasks
                                    ? "font-semibold text-destructive"
                                    : hasOpenTasks
                                      ? "font-medium text-foreground"
                                      : "text-muted-foreground",
                                )}
                              >
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 shrink-0 rounded-full",
                                    hasOverdueTasks
                                      ? "bg-destructive"
                                      : hasOpenTasks
                                        ? "bg-warning"
                                        : "bg-success",
                                  )}
                                />
                                <span>
                                  {hasOpenTasks
                                    ? summary.tasksOpen
                                    : summary.tasksDue}
                                </span>
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/15 px-5 py-2.5 text-[11px] text-muted-foreground">
        <span>
          Arrow keys move days · Home / End jump week · Page Up / Down change
          month.
        </span>
        <div
          className="flex items-center gap-3"
          aria-label="Calendar cue legend"
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border-2 border-success"
              aria-hidden="true"
            />
            <span>Habits</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full bg-warning"
              aria-hidden="true"
            />
            <span>Open tasks</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full bg-destructive"
              aria-hidden="true"
            />
            <span>Overdue</span>
          </span>
        </div>
      </div>
    </div>
  );
}
