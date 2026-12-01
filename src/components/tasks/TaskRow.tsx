"use client";

import Link from "next/link";
import {
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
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
import type { TaskStatus } from "@/lib/domain/goal-progress";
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

const STATUS_META: Record<
  TaskStatus,
  { readonly label: string; readonly badgeClass: string }
> = {
  todo: {
    label: "To do",
    badgeClass: "border-border bg-secondary text-foreground",
  },
  in_progress: {
    label: "In progress",
    badgeClass: "border-primary/35 bg-primary/10 text-foreground",
  },
  done: {
    label: "Done",
    badgeClass: "border-primary/25 bg-accent text-foreground",
  },
  archived: {
    label: "Archived",
    badgeClass: "border-border bg-muted text-muted-foreground",
  },
};

const PRIORITY_META: Record<
  TaskPriority,
  { readonly label: string; readonly badgeClass: string }
> = {
  high: {
    label: "High priority",
    badgeClass: "border-destructive/30 bg-destructive/10 text-foreground",
  },
  medium: {
    label: "Medium priority",
    badgeClass: "border-border bg-secondary/70 text-foreground",
  },
  low: {
    label: "Low priority",
    badgeClass: "border-border bg-muted/60 text-muted-foreground",
  },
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
  const statusMeta = STATUS_META[task.status];
  const priorityMeta = PRIORITY_META[task.priority];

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
        "flex items-start justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5 transition-colors hover:border-input",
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

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3
              className={cn(
                "text-sm font-medium leading-snug text-foreground",
                isDone && "text-muted-foreground line-through",
              )}
            >
              {task.title}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
                statusMeta.badgeClass,
              )}
            >
              {task.status === "done" ? (
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              ) : task.status === "in_progress" ? (
                <Clock className="h-3 w-3" aria-hidden="true" />
              ) : task.status === "archived" ? (
                <Archive className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Circle className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{statusMeta.label}</span>
            </span>

            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
                priorityMeta.badgeClass,
              )}
            >
              <Flag className="h-3 w-3" aria-hidden="true" />
              <span>{priorityMeta.label}</span>
            </span>

            {hasValidDueDate && task.due_date ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5",
                  isOverdue
                    ? "border-destructive/35 bg-destructive/10 font-medium text-foreground"
                    : isDueToday
                      ? "border-primary/35 bg-primary/10 font-medium text-foreground"
                      : "border-border bg-background text-muted-foreground",
                )}
              >
                <Calendar className="h-3 w-3" aria-hidden="true" />
                <span>
                  {formatLocalDateDisplay(task.due_date)}
                  {isOverdue ? " · Overdue" : isDueToday ? " · Due today" : ""}
                </span>
              </span>
            ) : null}

            {showProjectLink && project ? (
              <Link
                href={`/projects/${project.id}`}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Target
                  className="h-3 w-3 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="max-w-[180px] truncate">{goal.title}</span>
              </Link>
            ) : null}

            {showMilestoneBadge && task.milestone_label ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/50 px-2 py-0.5 text-muted-foreground">
                <Milestone className="h-3 w-3" aria-hidden="true" />
                <span className="max-w-[180px] truncate">
                  {task.milestone_label}
                </span>
              </span>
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
