"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Flame,
  FolderKanban,
  Target,
} from "lucide-react";

import type {
  DashboardActiveProjectItem,
  DashboardGoalOverview,
  DashboardHabitConsistency,
} from "@/lib/dashboard/dashboard-helpers";
import { isLocalDate } from "@/lib/domain/dates";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import { cn } from "@/lib/utils";
import { normalizeHexColor } from "@/lib/validation/life-areas";

interface ProgressOverviewProps {
  readonly goalOverview: DashboardGoalOverview;
  readonly habitConsistency: DashboardHabitConsistency;
  readonly activeProjects: readonly DashboardActiveProjectItem[];
}

const MAX_HABIT_BREAKDOWN_ROWS = 6;
const MAX_ACTIVE_PROJECT_CARDS = 6;

export function ProgressOverview({
  goalOverview,
  habitConsistency,
  activeProjects,
}: ProgressOverviewProps) {
  const visibleHabitBreakdown = habitConsistency.perHabit.slice(
    0,
    MAX_HABIT_BREAKDOWN_ROWS,
  );
  const hiddenHabitCount =
    habitConsistency.perHabit.length - visibleHabitBreakdown.length;

  const visibleProjects = activeProjects.slice(0, MAX_ACTIVE_PROJECT_CARDS);
  const hiddenProjectCount = activeProjects.length - visibleProjects.length;

  return (
    <section
      aria-labelledby="dashboard-progress-heading"
      className="space-y-4"
    >
      <div className="space-y-0.5">
        <h2
          id="dashboard-progress-heading"
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Progress Overview
        </h2>
        <p className="text-xs text-muted-foreground">
          Live roll-ups across your Life Areas, 7-day habit consistency, and
          active projects.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Card 1: Life Areas & Goals */}
        <article
          aria-labelledby="overview-goals-heading"
          className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <Target
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <h3
                id="overview-goals-heading"
                className="truncate text-sm font-semibold text-foreground"
              >
                Life Areas &amp; Goals
              </h3>
            </div>
            <Link
              href="/goals"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Goals
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 flex-1 space-y-4">
            {goalOverview.activeGoalCount === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5">
                <p className="text-sm font-medium text-foreground">
                  {goalOverview.completedGoalCount > 0
                    ? `${goalOverview.completedGoalCount} completed goal${goalOverview.completedGoalCount === 1 ? "" : "s"}, none active`
                    : "No active goals yet"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Group your long-term goals under Life Areas to track automatic
                  progress from tasks and projects.
                </p>
                <Link
                  href="/goals"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Target className="h-3.5 w-3.5" aria-hidden="true" />
                  Set up Goals
                </Link>
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-2xl font-semibold tracking-tight text-foreground">
                      {goalOverview.averagePercent ?? 0}%
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Average across {goalOverview.activeGoalCount} active goal
                      {goalOverview.activeGoalCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  {goalOverview.completedGoalCount > 0 ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {goalOverview.completedGoalCount} completed
                    </span>
                  ) : null}
                </div>

                <div className="space-y-4">
                  {goalOverview.groups.map((group) => {
                    const dotColor =
                      normalizeHexColor(group.lifeArea.color) ?? "#6b7280";

                    return (
                      <div key={group.lifeArea.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-semibold text-foreground">
                              {group.lifeArea.name}
                            </span>
                          </div>
                          <span className="shrink-0 text-xs font-medium text-muted-foreground">
                            {group.averagePercent}%
                          </span>
                        </div>

                        <ul className="space-y-2 pl-4">
                          {group.goals.map(({ goal, summary }) => (
                            <li key={goal.id} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <Link
                                  href={`/goals/${goal.id}`}
                                  className="truncate text-foreground transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                  title={goal.title}
                                >
                                  {goal.title}
                                </Link>
                                <span className="shrink-0 font-medium tabular-nums text-muted-foreground">
                                  {summary.percent}%
                                </span>
                              </div>
                              <div
                                role="progressbar"
                                aria-label={`${goal.title} progress`}
                                aria-valuenow={summary.percent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                              >
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${summary.percent}%`,
                                    backgroundColor: dotColor,
                                  }}
                                />
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </article>

        {/* Card 2: 7-Day Habit Consistency */}
        <article
          aria-labelledby="overview-habits-heading"
          className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <Flame
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <h3
                id="overview-habits-heading"
                className="truncate text-sm font-semibold text-foreground"
              >
                7-Day Habit Consistency
              </h3>
            </div>
            <Link
              href="/habits"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Habits
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 flex-1 space-y-4">
            {habitConsistency.activeHabitCount === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5">
                <p className="text-sm font-medium text-foreground">
                  No habits tracked yet
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Your rolling 7-day consistency score appears once you create
                  active habits and log check-ins.
                </p>
                <Link
                  href="/habits"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  Add a Habit
                </Link>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-semibold tracking-tight text-foreground">
                      {habitConsistency.averagePercent !== null
                        ? `${habitConsistency.averagePercent}%`
                        : "—"}
                    </p>
                    <span className="text-xs text-muted-foreground">
                      {habitConsistency.measurableHabitCount > 0
                        ? `${habitConsistency.totalCompleted} / ${habitConsistency.totalPossible} check-ins`
                        : "Waiting for first scheduled day"}
                    </span>
                  </div>

                  {habitConsistency.averagePercent !== null ? (
                    <div
                      role="progressbar"
                      aria-label="Overall 7-day habit consistency"
                      aria-valuenow={habitConsistency.averagePercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          habitConsistency.averagePercent >= 80
                            ? "bg-emerald-600 dark:bg-emerald-500"
                            : habitConsistency.averagePercent >= 50
                              ? "bg-amber-500"
                              : "bg-foreground/70",
                        )}
                        style={{
                          width: `${habitConsistency.averagePercent}%`,
                        }}
                      />
                    </div>
                  ) : null}

                  <p className="text-xs text-muted-foreground">
                    Across {habitConsistency.measurableHabitCount} of{" "}
                    {habitConsistency.activeHabitCount} active habit
                    {habitConsistency.activeHabitCount === 1 ? "" : "s"} in the
                    last 7 days
                  </p>
                </div>

                <ul
                  className="space-y-2.5 border-t border-border/70 pt-3"
                  aria-label="Per-habit 7-day consistency"
                >
                  {visibleHabitBreakdown.map((item) => (
                    <li key={item.habitId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className="truncate text-foreground"
                          title={item.title}
                        >
                          {item.title}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {item.percent !== null
                            ? `${item.percent}% (${item.completed}/${item.possible})`
                            : "Pending today"}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${item.title} 7-day consistency`}
                        aria-valuenow={item.percent ?? 0}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                      >
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-300",
                            item.percent === null
                              ? "bg-muted-foreground/30"
                              : item.percent >= 80
                                ? "bg-emerald-600 dark:bg-emerald-500"
                                : "bg-foreground/70",
                          )}
                          style={{ width: `${item.percent ?? 0}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>

                {hiddenHabitCount > 0 ? (
                  <Link
                    href="/habits"
                    className="inline-block text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    +{hiddenHabitCount} more habit
                    {hiddenHabitCount === 1 ? "" : "s"} in Habits
                  </Link>
                ) : null}
              </>
            )}
          </div>
        </article>

        {/* Card 3: Active Projects */}
        <article
          aria-labelledby="overview-projects-heading"
          className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <FolderKanban
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <h3
                id="overview-projects-heading"
                className="truncate text-sm font-semibold text-foreground"
              >
                Active Projects
              </h3>
              {activeProjects.length > 0 ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {activeProjects.length}
                </span>
              ) : null}
            </div>
            <Link
              href="/projects"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Projects
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 flex-1 space-y-3">
            {visibleProjects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5">
                <p className="text-sm font-medium text-foreground">
                  No active projects yet
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Break larger goals into milestone-driven projects and sync
                  project docs as you go.
                </p>
                <Link
                  href="/projects"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  Create a Project
                </Link>
              </div>
            ) : (
              <>
                <ul className="space-y-3" aria-label="Active projects">
                  {visibleProjects.map((item) => {
                    const dotColor = normalizeHexColor(item.lifeAreaColor);

                    return (
                      <li key={item.project.id}>
                        <Link
                          href={`/projects/${item.project.id}`}
                          className="block space-y-2 rounded-lg border border-border bg-background p-3 transition-colors hover:border-foreground/30 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <p
                                className="truncate text-sm font-medium text-foreground"
                                title={item.project.title}
                              >
                                {item.project.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                {item.lifeAreaName ? (
                                  <span className="inline-flex items-center gap-1">
                                    {dotColor ? (
                                      <span
                                        className="h-2 w-2 rounded-full"
                                        style={{ backgroundColor: dotColor }}
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                    {item.lifeAreaName}
                                  </span>
                                ) : null}
                                {item.goalTitle ? (
                                  <span className="truncate">
                                    {item.lifeAreaName ? "· " : ""}
                                    {item.goalTitle}
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                              {item.stats.percent}%
                            </span>
                          </div>

                          <div
                            role="progressbar"
                            aria-label={`${item.project.title} completion`}
                            aria-valuenow={item.stats.percent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-300",
                                item.stats.percent === 100
                                  ? "bg-emerald-600 dark:bg-emerald-500"
                                  : "bg-foreground/80",
                              )}
                              style={{ width: `${item.stats.percent}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span>
                              {item.stats.doneCount} / {item.stats.totalCount}{" "}
                              task{item.stats.totalCount === 1 ? "" : "s"} done
                            </span>
                            <div className="flex items-center gap-2">
                              {item.overdueTaskCount > 0 ? (
                                <span className="inline-flex items-center gap-0.5 font-medium text-amber-700 dark:text-amber-400">
                                  <AlertTriangle
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  {item.overdueTaskCount} overdue
                                </span>
                              ) : null}
                              {item.project.target_date &&
                              isLocalDate(item.project.target_date) ? (
                                <span>
                                  Target{" "}
                                  {formatLocalDateDisplay(
                                    item.project.target_date,
                                  )}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>

                {hiddenProjectCount > 0 ? (
                  <Link
                    href="/projects"
                    className="inline-block text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    +{hiddenProjectCount} more active project
                    {hiddenProjectCount === 1 ? "" : "s"}
                  </Link>
                ) : null}
              </>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
