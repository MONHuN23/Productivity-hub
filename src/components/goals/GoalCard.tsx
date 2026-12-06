"use client";

import Link from "next/link";
import {
  Archive,
  ArrowRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CircleDot,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";

import { ProgressRing } from "@/components/ui/ProgressRing";

import { compareDates, type LocalDate } from "@/lib/domain/dates";
import {
  EMPTY_GOAL_PROGRESS_SUMMARY,
  formatLocalDateDisplay,
  resolveEffectiveGoalPercent,
  type GoalProgressSummary,
  type GoalRecord,
} from "@/lib/goals/progress-summary";
import { cn } from "@/lib/utils";
import type { GoalStatus } from "@/lib/validation/goals";

interface GoalCardProps {
  readonly goal: GoalRecord;
  readonly summary: GoalProgressSummary | undefined;
  readonly accentColor: string | null;
  readonly today: LocalDate;
  readonly onEdit: (goal: GoalRecord) => void;
  readonly onDelete: (goal: GoalRecord) => void;
}

const STATUS_META: Record<
  GoalStatus,
  {
    readonly label: string;
    readonly badgeClass: string;
  }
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

function buildBreakdownText(
  goal: GoalRecord,
  summary: GoalProgressSummary,
): string {
  const parts: string[] = [];

  if (goal.progress_mode === "auto") {
    if (summary.directTasksTotal > 0) {
      parts.push(
        `${summary.directTasksDone}/${summary.directTasksTotal} ${
          summary.directTasksTotal === 1 ? "task" : "tasks"
        }`,
      );
    }
    if (summary.projectsTotal > 0) {
      parts.push(
        `${summary.projectsCompleted}/${summary.projectsTotal} ${
          summary.projectsTotal === 1 ? "project" : "projects"
        }`,
      );
    }
    if (parts.length === 0) {
      parts.push("No linked tasks or projects yet");
    }
  } else {
    parts.push("Manual override");
  }

  if (summary.linkedHabitsCount > 0) {
    if (summary.habitConsistency7d !== null) {
      parts.push(`7d habits: ${summary.habitConsistency7d}%`);
    } else {
      parts.push(
        `${summary.linkedHabitsCount} linked ${
          summary.linkedHabitsCount === 1 ? "habit" : "habits"
        }`,
      );
    }
  }

  return parts.join(" · ");
}

export function GoalCard({
  goal,
  summary: rawSummary,
  accentColor,
  today,
  onEdit,
  onDelete,
}: GoalCardProps) {
  const summary = rawSummary ?? EMPTY_GOAL_PROGRESS_SUMMARY;
  const effectivePercent = resolveEffectiveGoalPercent(goal, summary);

  const statusMeta = STATUS_META[goal.status];
  const isOverdue =
    goal.status === "active" &&
    goal.target_date !== null &&
    compareDates(goal.target_date, today) < 0;

  const breakdownText = buildBreakdownText(goal, summary);

  return (
    <article className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-input">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-sm font-semibold leading-snug text-foreground">
              <Link
                href={`/goals/${goal.id}`}
                className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {goal.title}
              </Link>
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
                  statusMeta.badgeClass,
                )}
              >
                {goal.status === "active" ? (
                  <CircleDot className="h-3 w-3" aria-hidden="true" />
                ) : goal.status === "completed" ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Archive className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{statusMeta.label}</span>
              </span>

              {goal.target_date ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5",
                    isOverdue
                      ? "border-destructive/35 bg-destructive/10 font-medium text-destructive"
                      : "border-border bg-background text-muted-foreground",
                  )}
                >
                  {isOverdue ? (
                    <CalendarClock className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {formatLocalDateDisplay(goal.target_date)}
                    {isOverdue ? " (Past target)" : ""}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(goal)}
              aria-label={`Edit goal ${goal.title}`}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(goal)}
              aria-label={`Delete goal ${goal.title}`}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3.5 pt-1">
          <ProgressRing
            size="md"
            value={effectivePercent}
            color={accentColor}
            tone={effectivePercent === 100 ? "success" : "primary"}
            ariaLabel={`Progress for ${goal.title}`}
            ariaValueText={`${effectivePercent}% (${
              goal.progress_mode === "auto" ? "Automatic" : "Manual"
            })`}
          />

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {goal.progress_mode === "auto" ? (
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <SlidersHorizontal
                  className="h-3 w-3 shrink-0"
                  aria-hidden="true"
                />
              )}
              <span className="font-medium text-foreground">
                {goal.progress_mode === "auto"
                  ? "Automatic progress"
                  : "Manual override"}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {breakdownText}
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
        <span className="text-muted-foreground">
          {goal.progress_mode === "auto"
            ? "Projects, tasks & habits"
            : `Auto progress: ${summary.autoPercent}%`}
        </span>
        <Link
          href={`/goals/${goal.id}`}
          className="group inline-flex shrink-0 items-center gap-1 rounded-sm font-medium text-foreground transition-colors hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span>Open hub</span>
          <ArrowRight
            className="h-3.5 w-3.5 motion-safe:transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>
    </article>
  );
}
