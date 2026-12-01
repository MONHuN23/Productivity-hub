"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, Repeat } from "lucide-react";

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
  getOrderedWeekdays,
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

function describeDay(date: LocalDate, summary: DaySummary | undefined): string {
  const parts: string[] = [formatLongLocalDate(date)];
  if (summary && summary.tasksDue > 0) {
    parts.push(
      `${summary.tasksDue} ${summary.tasksDue === 1 ? "task" : "tasks"} due, ${summary.tasksOpen} open`,
    );
  }
  if (summary && summary.habitsScheduled > 0) {
    parts.push(
      `${summary.habitsDone} of ${summary.habitsScheduled} habits checked in`,
    );
  }
  if (parts.length === 1) parts.push("nothing scheduled");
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
  const weekdays = useMemo(() => getOrderedWeekdays(weekStartsOn), [weekStartsOn]);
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

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, date: LocalDate) {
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
    <div className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2
          id="calendar-month-heading"
          aria-live="polite"
          className="text-lg font-semibold tracking-tight text-foreground"
        >
          {monthLabel}
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGoToToday}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, -1))}
            aria-label="Previous month"
            className="rounded-md border border-border bg-background p-1.5 text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, 1))}
            aria-label="Next month"
            className="rounded-md border border-border bg-background p-1.5 text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                className="border-b border-border px-2 py-2 text-center text-xs font-medium text-muted-foreground"
              >
                {WEEKDAY_LABELS[weekday].short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]?.date} role="row">
              {week.map((cell) => {
                const summary = summaries.get(cell.date);
                const isSelected = cell.date === selectedDate;
                const isToday = cell.date === today;
                return (
                  <td
                    key={cell.date}
                    role="gridcell"
                    aria-selected={isSelected}
                    className="border-b border-r border-border p-0 last:border-r-0"
                  >
                    <button
                      type="button"
                      data-date={cell.date}
                      tabIndex={cell.date === tabStopDate ? 0 : -1}
                      aria-label={describeDay(cell.date, summary)}
                      aria-pressed={isSelected}
                      aria-current={isToday ? "date" : undefined}
                      onClick={() => onSelectDate(cell.date)}
                      onKeyDown={(event) => handleKeyDown(event, cell.date)}
                      className={cn(
                        "flex h-24 w-full flex-col items-start gap-1.5 p-2 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                        isSelected && "bg-accent ring-2 ring-inset ring-primary",
                        !cell.inMonth && "text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-medium",
                          isToday
                            ? "bg-primary text-primary-foreground"
                            : cell.inMonth
                              ? "text-foreground"
                              : "text-muted-foreground",
                        )}
                      >
                        {Number(cell.date.slice(8, 10))}
                      </span>
                      <span className="flex flex-col items-start gap-0.5 text-[11px] leading-tight text-foreground">
                        {summary && summary.tasksDue > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5">
                            <CalendarCheck className="h-3 w-3" aria-hidden="true" />
                            {summary.tasksOpen > 0
                              ? `${summary.tasksOpen} due`
                              : `${summary.tasksDue} done`}
                          </span>
                        ) : null}
                        {summary && summary.habitsScheduled > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5">
                            <Repeat className="h-3 w-3" aria-hidden="true" />
                            {summary.habitsDone}/{summary.habitsScheduled}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        Use arrow keys to move between days, Page Up / Page Down to change
        month.
      </p>
    </div>
  );
}
