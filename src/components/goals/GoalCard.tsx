"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CircleDot,
  Loader2,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";

import { compareDates, type LocalDate } from "@/lib/domain/dates";
import {
  EMPTY_GOAL_PROGRESS_SUMMARY,
  formatLocalDateDisplay,
  resolveEffectiveGoalPercent,
  type GoalProgressSummary,
  type GoalRecord,
} from "@/lib/goals/progress-summary";
import { cn } from "@/lib/utils";
import type { GoalProgressMode, GoalStatus } from "@/lib/validation/goals";

interface GoalCardProps {
  readonly goal: GoalRecord;
  readonly summary: GoalProgressSummary | undefined;
  readonly accentColor: string | null;
  readonly today: LocalDate;
  readonly isUpdatingProgress: boolean;
  readonly onQuickProgressChange: (
    goal: GoalRecord,
    nextMode: GoalProgressMode,
    nextManualProgress: number | null,
  ) => Promise<void>;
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
  isUpdatingProgress,
  onQuickProgressChange,
  onEdit,
  onDelete,
}: GoalCardProps) {
  const summary = rawSummary ?? EMPTY_GOAL_PROGRESS_SUMMARY;
  const savedManual = goal.manual_progress ?? summary.autoPercent;
  const [draftState, setDraftState] = useState<{
    readonly base: number;
    readonly value: number;
  } | null>(null);

  const draftManual =
    draftState !== null && draftState.base === savedManual
      ? draftState.value
      : savedManual;

  const effectivePercent =
    goal.progress_mode === "manual"
      ? draftManual
      : resolveEffectiveGoalPercent(goal, summary);

  const isManualDirty =
    goal.progress_mode === "manual" &&
    draftManual !== (goal.manual_progress ?? 0);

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
                  <Calendar className="h-3 w-3" aria-hidden="true" />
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

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold tabular-nums text-foreground">
              {effectivePercent}%
            </span>
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              {goal.progress_mode === "auto" ? (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              ) : (
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{goal.progress_mode === "auto" ? "Auto" : "Manual"}</span>
            </span>
          </div>

          <div
            role="progressbar"
            aria-label={`Progress for ${goal.title}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={effectivePercent}
            aria-valuetext={`${effectivePercent}% (${
              goal.progress_mode === "auto" ? "Automatic" : "Manual"
            })`}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${effectivePercent}%`,
                backgroundColor: accentColor ?? "var(--primary)",
              }}
            />
          </div>

          <p className="text-xs text-muted-foreground">{breakdownText}</p>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-2">
          <div
            className="inline-flex rounded-md border border-border bg-background p-0.5"
            role="group"
            aria-label={`Progress mode for ${goal.title}`}
          >
            <button
              type="button"
              disabled={isUpdatingProgress}
              aria-pressed={goal.progress_mode === "auto"}
              onClick={() => {
                if (goal.progress_mode === "auto") return;
                void onQuickProgressChange(
                  goal,
                  "auto",
                  goal.manual_progress,
                );
              }}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50",
                goal.progress_mode === "auto"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Auto
            </button>
            <button
              type="button"
              disabled={isUpdatingProgress}
              aria-pressed={goal.progress_mode === "manual"}
              onClick={() => {
                if (goal.progress_mode === "manual") return;
                const seedValue = goal.manual_progress ?? summary.autoPercent;
                setDraftState({ base: savedManual, value: seedValue });
                void onQuickProgressChange(goal, "manual", seedValue);
              }}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50",
                goal.progress_mode === "manual"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Manual
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {isUpdatingProgress ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Saving…</span>
              </span>
            ) : null}

            <Link
              href={`/goals/${goal.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-foreground transition-colors hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span>Open hub</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {goal.progress_mode === "manual" ? (
          <div className="flex items-center gap-2.5">
            <label
              htmlFor={`goal-slider-${goal.id}`}
              className="sr-only"
            >
              Manual progress for {goal.title}
            </label>
            <input
              id={`goal-slider-${goal.id}`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={draftManual}
              disabled={isUpdatingProgress}
              onChange={(event) =>
                setDraftState({
                  base: savedManual,
                  value: Number(event.target.value),
                })
              }
              aria-valuetext={`${draftManual}%`}
              className="flex-1 cursor-pointer accent-primary disabled:opacity-50"
            />
            <button
              type="button"
              disabled={isUpdatingProgress || !isManualDirty}
              onClick={() =>
                void onQuickProgressChange(goal, "manual", draftManual)
              }
              className="shrink-0 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-45"
            >
              Save
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}
