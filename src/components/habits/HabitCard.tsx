"use client";

import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Check,
  ChevronRight,
  Circle,
  Flame,
  Link2,
  Loader2,
  Pencil,
  Repeat,
  Trash2,
} from "lucide-react";

import {
  ProgressRing,
  type ProgressRingTone,
} from "@/components/ui/ProgressRing";

import type {
  GoalOption,
  HabitMetrics,
  HabitRecord,
} from "@/lib/habits/habit-metrics";
import { cn } from "@/lib/utils";

interface HabitCardProps {
  readonly habit: HabitRecord;
  readonly metrics: HabitMetrics;
  readonly linkedGoals: readonly GoalOption[];
  readonly isTogglingCheckIn: boolean;
  readonly isArchiving: boolean;
  readonly onToggleCheckIn: (habit: HabitRecord, currentlyDone: boolean) => void;
  readonly onEdit: (habit: HabitRecord) => void;
  readonly onToggleArchive: (habit: HabitRecord) => void;
  readonly onDelete: (habit: HabitRecord) => void;
}

export function HabitCard({
  habit,
  metrics,
  linkedGoals,
  isTogglingCheckIn,
  isArchiving,
  onToggleCheckIn,
  onEdit,
  onToggleArchive,
  onDelete,
}: HabitCardProps) {
  const isArchived = habit.archived_at !== null;
  const isFixedDays = habit.schedule_type === "fixed_days";
  const isRestDay = !isArchived && isFixedDays && !metrics.isScheduledToday;

  const checkInAriaLabel = isArchived
    ? `${habit.title} is archived`
    : metrics.isCompletedToday
      ? `Mark "${habit.title}" as not done today`
      : `Check in "${habit.title}" for today`;

  const consistencyTone: ProgressRingTone =
    metrics.consistency7d.percent === null
      ? "muted"
      : metrics.consistency7d.percent >= 80
        ? "success"
        : metrics.consistency7d.percent >= 50
          ? "warning"
          : "primary";

  return (
    <article
      className={cn(
        "flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 transition-colors",
        metrics.isCompletedToday && !isArchived
          ? "border-primary/35"
          : "border-border hover:border-input",
        isArchived && "opacity-80",
      )}
    >
      {/* Top Row: Check-In + Title + Actions */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <button
              type="button"
              disabled={isArchived || isTogglingCheckIn}
              aria-pressed={metrics.isCompletedToday}
              aria-label={checkInAriaLabel}
              onClick={() => onToggleCheckIn(habit, metrics.isCompletedToday)}
              className={cn(
                "mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
                metrics.isCompletedToday
                  ? "border-primary bg-primary text-primary-foreground hover:opacity-90"
                  : "border-border bg-background text-foreground hover:bg-accent",
              )}
            >
              {isTogglingCheckIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : metrics.isCompletedToday ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Circle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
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
                    <CalendarDays className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Repeat className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{metrics.scheduleSummary}</span>
                </span>

                {isArchived ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                    <Archive className="h-3 w-3" aria-hidden="true" />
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

          {/* Card Action Buttons */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(habit)}
              aria-label={`Edit habit ${habit.title}`}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={isArchiving}
              onClick={() => onToggleArchive(habit)}
              aria-label={
                isArchived
                  ? `Restore habit ${habit.title}`
                  : `Archive habit ${habit.title}`
              }
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              {isArchiving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : isArchived ? (
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDelete(habit)}
              aria-label={`Delete habit ${habit.title}`}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                  <span className="ml-1.5 text-success">· Target met</span>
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
              tone={consistencyTone}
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

      {/* Linked Goal Badges */}
      <div className="border-t border-border/70 pt-3">
        {linkedGoals.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {linkedGoals.map((goal) => (
              <Link
                key={goal.id}
                href={`/goals/${goal.id}`}
                className="group inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full border border-border"
                  style={{
                    backgroundColor: goal.life_area_color ?? "var(--muted)",
                  }}
                  aria-hidden="true"
                />
                <span className="truncate">{goal.title}</span>
                <ChevronRight
                  className="h-3 w-3 shrink-0 text-muted-foreground motion-safe:transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>No linked goals</span>
            </span>
            <button
              type="button"
              onClick={() => onEdit(habit)}
              className="font-medium text-foreground underline underline-offset-2 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Link goals
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
