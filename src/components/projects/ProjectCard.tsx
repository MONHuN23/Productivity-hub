"use client";

import Link from "next/link";
import {
  Archive,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CircleDot,
  Pencil,
  Target,
  Trash2,
} from "lucide-react";

import { compareDates, isLocalDate, type LocalDate } from "@/lib/domain/dates";
import type { ProjectStatus } from "@/lib/domain/goal-progress";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import type {
  GoalOption,
  LifeAreaOption,
  ProjectCompletionStats,
  ProjectRecord,
} from "@/lib/projects/project-helpers";
import { cn } from "@/lib/utils";
import { normalizeHexColor } from "@/lib/validation/life-areas";

interface ProjectCardProps {
  readonly project: ProjectRecord;
  readonly stats: ProjectCompletionStats;
  readonly goal: GoalOption | null;
  readonly lifeArea: LifeAreaOption | null;
  readonly today: LocalDate;
  readonly onEdit: (project: ProjectRecord) => void;
  readonly onDelete: (project: ProjectRecord) => void;
}

const STATUS_META: Record<
  ProjectStatus,
  { readonly label: string; readonly badgeClass: string }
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

export function ProjectCard({
  project,
  stats,
  goal,
  lifeArea,
  today,
  onEdit,
  onDelete,
}: ProjectCardProps) {
  const statusMeta = STATUS_META[project.status];
  const accentColor = normalizeHexColor(lifeArea?.color);

  const hasValidTarget =
    project.target_date !== null && isLocalDate(project.target_date);
  const isOverdue =
    project.status === "active" &&
    hasValidTarget &&
    project.target_date !== null &&
    compareDates(project.target_date, today) < 0;

  return (
    <article
      className={cn(
        "flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-input",
        project.status === "archived" && "opacity-80",
      )}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h2 className="text-base font-semibold leading-snug tracking-tight text-foreground">
              <Link
                href={`/projects/${project.id}`}
                className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {project.title}
              </Link>
            </h2>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
                  statusMeta.badgeClass,
                )}
              >
                {project.status === "active" ? (
                  <CircleDot className="h-3 w-3" aria-hidden="true" />
                ) : project.status === "completed" ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Archive className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{statusMeta.label}</span>
              </span>

              {lifeArea ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-foreground">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full border border-border/60"
                    style={
                      accentColor
                        ? { backgroundColor: accentColor }
                        : undefined
                    }
                    aria-hidden="true"
                  />
                  <span className="max-w-[160px] truncate">
                    {lifeArea.name}
                  </span>
                </span>
              ) : null}

              {goal ? (
                <Link
                  href={`/goals/${goal.id}`}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Target className="h-3 w-3" aria-hidden="true" />
                  <span className="max-w-[180px] truncate">{goal.title}</span>
                </Link>
              ) : null}

              {hasValidTarget && project.target_date ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5",
                    isOverdue
                      ? "border-destructive/35 bg-destructive/10 font-medium text-foreground"
                      : "border-border bg-background text-muted-foreground",
                  )}
                >
                  <Calendar className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Target {formatLocalDateDisplay(project.target_date)}
                    {isOverdue ? " · Overdue" : ""}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(project)}
              aria-label={`Edit project ${project.title}`}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(project)}
              aria-label={`Delete project ${project.title}`}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {stats.totalCount > 0
                ? `${stats.doneCount} / ${stats.totalCount} ${
                    stats.totalCount === 1 ? "task" : "tasks"
                  } done`
                : project.status === "completed"
                  ? "Marked completed"
                  : "No active tasks yet"}
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {stats.percent}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label={`${project.title} completion`}
            aria-valuenow={stats.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-secondary"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{
                width: `${stats.percent}%`,
                ...(accentColor ? { backgroundColor: accentColor } : {}),
              }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
        <span className="text-muted-foreground">
          {stats.archivedCount > 0
            ? `${stats.archivedCount} archived`
            : "Milestones & tasks"}
        </span>
        <Link
          href={`/projects/${project.id}`}
          className="inline-flex items-center gap-1 font-medium text-foreground transition-colors hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span>Open hub</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
