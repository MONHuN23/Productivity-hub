"use client";

import Link from "next/link";
import {
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  FolderKanban,
  Loader2,
  Milestone,
  Pencil,
  Target,
  Trash2,
  Unlink,
} from "lucide-react";

import { compareDates, isLocalDate, type LocalDate } from "@/lib/domain/dates";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import type {
  GoalOption,
  ProjectOption,
  TaskRecord,
} from "@/lib/projects/project-helpers";
import { cn } from "@/lib/utils";
import type { TaskPriority } from "@/lib/validation/tasks";

interface TaskRowProps {
  readonly task: TaskRecord;
  readonly today: LocalDate;
  readonly goal?: GoalOption | null;
  readonly project?: ProjectOption | null;
  readonly showGoalLink?: boolean;
  readonly showProjectLink?: boolean;
  readonly showMilestoneBadge?: boolean;
  readonly isToggling: boolean;
  readonly onQuickToggle: (task: TaskRecord) => Promise<void>;
  readonly onUnlink?: (task: TaskRecord) => void;
  readonly isUnlinking?: boolean;
  readonly onEdit: (task: TaskRecord) => void;
  readonly onDelete: (task: TaskRecord) => void;
}

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: "High priority",
  medium: "Medium",
  low: "Low",
};

export function TaskRow({
  task,
  today,
  goal,
  project,
  showGoalLink = true,
  showProjectLink = true,
  showMilestoneBadge = true,
  isToggling,
  onQuickToggle,
  onUnlink,
  isUnlinking = false,
  onEdit,
  onDelete,
}: TaskRowProps) {
  const isDone = task.status === "done";
  const isArchived = task.status === "archived";
  const isInProgress = task.status === "in_progress";

  const hasValidDueDate = task.due_date !== null && isLocalDate(task.due_date);
  const dueComparison =
    hasValidDueDate && task.due_date !== null
      ? compareDates(task.due_date, today)
      : null;
  const isOverdue = !isDone && !isArchived && dueComparison === -1;
  const isDueToday = !isDone && !isArchived && dueComparison === 0;

  return (
    <article
      className={cn(
        "flex items-start justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-input",
        isArchived && "opacity-75",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <button
          type="button"
          onClick={() => void onQuickToggle(task)}
          disabled={isToggling}
          aria-pressed={isDone}
          aria-label={
            isDone
              ? `Mark "${task.title}" as to do`
              : `Mark "${task.title}" as done`
          }
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
            isDone
              ? "border-primary bg-primary text-primary-foreground"
              : "border-input bg-background text-transparent hover:border-foreground",
          )}
        >
          {isToggling ? (
            <Loader2
              className={cn(
                "h-3 w-3 animate-spin",
                isDone ? "text-primary-foreground" : "text-muted-foreground",
              )}
              aria-hidden="true"
            />
          ) : (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <h3
            className={cn(
              "text-sm font-medium leading-snug text-foreground",
              isDone && "text-muted-foreground line-through",
            )}
          >
            {task.title}
          </h3>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {isInProgress ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <Clock
                  className="h-3 w-3 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>In progress</span>
              </span>
            ) : isDone ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Done</span>
              </span>
            ) : isArchived ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Archive className="h-3 w-3" aria-hidden="true" />
                <span>Archived</span>
              </span>
            ) : null}

            {task.priority === "high" ? (
              <span className="inline-flex items-center gap-1 font-medium text-destructive">
                <Flag className="h-3 w-3" aria-hidden="true" />
                <span>{PRIORITY_LABEL.high}</span>
              </span>
            ) : (
              <span>{PRIORITY_LABEL[task.priority]}</span>
            )}

            {hasValidDueDate && task.due_date ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1",
                  isOverdue
                    ? "font-medium text-destructive"
                    : isDueToday
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                )}
              >
                <Calendar className="h-3 w-3" aria-hidden="true" />
                <span>
                  {formatLocalDateDisplay(task.due_date)}
                  {isOverdue ? " · Overdue" : isDueToday ? " · Due today" : ""}
                </span>
              </span>
            ) : null}

            {showMilestoneBadge && task.milestone_label ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Milestone className="h-3 w-3" aria-hidden="true" />
                <span className="max-w-[180px] truncate">
                  {task.milestone_label}
                </span>
              </span>
            ) : null}

            {showProjectLink && project ? (
              <Link
                href={`/projects/${project.id}`}
                className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background/80 px-2 py-0.5 text-foreground/90 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <FolderKanban
                  className="h-3 w-3 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="max-w-[180px] truncate">{project.title}</span>
              </Link>
            ) : null}

            {showGoalLink && goal ? (
              <Link
                href={`/goals/${goal.id}`}
                className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background/80 px-2 py-0.5 text-foreground/90 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Target
                  className="h-3 w-3 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="max-w-[180px] truncate">{goal.title}</span>
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {onUnlink ? (
          <button
            type="button"
            onClick={() => onUnlink(task)}
            disabled={isUnlinking}
            aria-label={`Unlink task "${task.title}" from this goal`}
            title="Unlink from this goal (keeps task)"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUnlinking ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Unlink className="h-3 w-3" aria-hidden="true" />
            )}
            <span>Unlink</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Edit task ${task.title}`}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`Delete task ${task.title}`}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
