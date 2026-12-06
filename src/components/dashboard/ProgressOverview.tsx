"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  ChevronRight,
  Flame,
  FolderKanban,
  Target,
} from "lucide-react";

import {
  ProgressRing,
  type ProgressRingTone,
} from "@/components/ui/ProgressRing";
import type {
  DashboardActiveProjectItem,
  DashboardGoalOverview,
  DashboardHabitConsistency,
} from "@/lib/dashboard/dashboard-helpers";
import { isLocalDate } from "@/lib/domain/dates";
import { formatLocalDateDisplay } from "@/lib/goals/progress-summary";
import { normalizeHexColor } from "@/lib/validation/life-areas";

interface ProgressOverviewProps {
  readonly goalOverview: DashboardGoalOverview;
  readonly habitConsistency: DashboardHabitConsistency;
  readonly activeProjects: readonly DashboardActiveProjectItem[];
}

const MAX_HABIT_BREAKDOWN_ROWS = 6;
const MAX_ACTIVE_PROJECT_CARDS = 6;

function resolveConsistencyTone(percent: number | null): ProgressRingTone {
  if (percent === null) return "muted";
  if (percent >= 80) return "success";
  if (percent >= 50) return "warning";
  return "primary";
}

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

  const averageGoalPercent = goalOverview.averagePercent ?? 0;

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
              className="group inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span>Goals</span>
              <ArrowRight
                className="h-3.5 w-3.5 motion-safe:transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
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
                  className="group mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Target className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Set up Goals</span>
                  <ArrowRight
                    className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <ProgressRing
                    size="lg"
                    value={averageGoalPercent}
                    tone={averageGoalPercent === 100 ? "success" : "primary"}
                    ariaLabel="Average active goal progress"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {goalOverview.activeGoalCount} active{" "}
                      {goalOverview.activeGoalCount === 1 ? "goal" : "goals"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Average progress across Life Areas
                    </p>
                    {goalOverview.completedGoalCount > 0 ? (
                      <span className="inline-flex items-center rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                        {goalOverview.completedGoalCount} completed
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-4 border-t border-border/70 pt-3.5">
                  {goalOverview.groups.map((group) => {
                    const dotColor = normalizeHexColor(group.lifeArea.color);

                    return (
                      <div key={group.lifeArea.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor:
                                  dotColor ?? "var(--muted-foreground)",
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-semibold text-foreground">
                              {group.lifeArea.name}
                            </span>
                          </div>
                          <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                            {group.averagePercent}%
                          </span>
                        </div>

                        <ul className="space-y-1.5 pl-4">
                          {group.goals.map(({ goal, summary }) => (
                            <li
                              key={goal.id}
                              className="flex items-center justify-between gap-2.5 text-xs"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <ProgressRing
                                  size="xs"
                                  value={summary.percent}
                                  color={dotColor}
                                  tone={
                                    summary.percent === 100
                                      ? "success"
                                      : "primary"
                                  }
                                  ariaLabel={`${goal.title} progress`}
                                />
                                <Link
                                  href={`/goals/${goal.id}`}
                                  className="group inline-flex min-w-0 items-center gap-1 text-foreground transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                  title={goal.title}
                                >
                                  <span className="truncate">{goal.title}</span>
                                  <ChevronRight
                                    className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 motion-safe:transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                                    aria-hidden="true"
                                  />
                                </Link>
                              </div>
                              <span className="shrink-0 font-medium tabular-nums text-muted-foreground">
                                {summary.percent}%
                              </span>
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
              className="group inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span>Habits</span>
              <ArrowRight
                className="h-3.5 w-3.5 motion-safe:transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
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
                  className="group mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add a Habit</span>
                  <ArrowRight
                    className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <ProgressRing
                    size="lg"
                    value={habitConsistency.averagePercent ?? 0}
                    valueText={
                      habitConsistency.averagePercent !== null
                        ? `${habitConsistency.averagePercent}%`
                        : "—"
                    }
                    tone={resolveConsistencyTone(
                      habitConsistency.averagePercent,
                    )}
                    ariaLabel="Overall 7-day habit consistency"
                    ariaValueText={
                      habitConsistency.averagePercent !== null
                        ? `${habitConsistency.averagePercent}% (${habitConsistency.totalCompleted} of ${habitConsistency.totalPossible} check-ins)`
                        : "Waiting for first scheduled day"
                    }
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {habitConsistency.measurableHabitCount > 0
                        ? `${habitConsistency.totalCompleted} / ${habitConsistency.totalPossible} check-ins`
                        : "Waiting for first scheduled day"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Across {habitConsistency.measurableHabitCount} of{" "}
                      {habitConsistency.activeHabitCount} active{" "}
                      {habitConsistency.activeHabitCount === 1
                        ? "habit"
                        : "habits"}{" "}
                      in the last 7 days
                    </p>
                  </div>
                </div>

                <ul
                  className="space-y-2 border-t border-border/70 pt-3.5"
                  aria-label="Per-habit 7-day consistency"
                >
                  {visibleHabitBreakdown.map((item) => (
                    <li
                      key={item.habitId}
                      className="flex items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <ProgressRing
                          size="xs"
                          value={item.percent ?? 0}
                          tone={resolveConsistencyTone(item.percent)}
                          ariaLabel={`${item.title} 7-day consistency`}
                          ariaValueText={
                            item.percent !== null
                              ? `${item.percent}% (${item.completed} of ${item.possible})`
                              : "Pending today"
                          }
                        />
                        <span
                          className="truncate text-foreground"
                          title={item.title}
                        >
                          {item.title}
                        </span>
                      </div>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {item.percent !== null
                          ? `${item.percent}% (${item.completed}/${item.possible})`
                          : "Pending"}
                      </span>
                    </li>
                  ))}
                </ul>

                {hiddenHabitCount > 0 ? (
                  <Link
                    href="/habits"
                    className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <span>
                      +{hiddenHabitCount} more{" "}
                      {hiddenHabitCount === 1 ? "habit" : "habits"} in Habits
                    </span>
                    <ArrowRight
                      className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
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
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {activeProjects.length}
                </span>
              ) : null}
            </div>
            <Link
              href="/projects"
              className="group inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span>Projects</span>
              <ArrowRight
                className="h-3.5 w-3.5 motion-safe:transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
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
                  className="group mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create a Project</span>
                  <ArrowRight
                    className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            ) : (
              <>
                <ul className="space-y-2.5" aria-label="Active projects">
                  {visibleProjects.map((item) => {
                    const dotColor = normalizeHexColor(item.lifeAreaColor);

                    return (
                      <li key={item.project.id}>
                        <Link
                          href={`/projects/${item.project.id}`}
                          className="group flex items-center gap-3 rounded-lg border border-border bg-background p-3 transition-colors hover:border-foreground/30 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ProgressRing
                            size="sm"
                            value={item.stats.percent}
                            color={dotColor}
                            tone={
                              item.stats.percent === 100 ? "success" : "primary"
                            }
                            ariaLabel={`${item.project.title} completion`}
                          />

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <p
                                className="truncate text-sm font-medium text-foreground"
                                title={item.project.title}
                              >
                                {item.project.title}
                              </p>
                              <ChevronRight
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                                aria-hidden="true"
                              />
                            </div>

                            {item.lifeAreaName || item.goalTitle ? (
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
                            ) : null}

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="tabular-nums">
                                {item.stats.doneCount} / {item.stats.totalCount}{" "}
                                {item.stats.totalCount === 1 ? "task" : "tasks"}{" "}
                                done
                              </span>
                              <div className="flex items-center gap-2">
                                {item.overdueTaskCount > 0 ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-destructive">
                                    <CalendarClock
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
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>

                {hiddenProjectCount > 0 ? (
                  <Link
                    href="/projects"
                    className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <span>
                      +{hiddenProjectCount} more active{" "}
                      {hiddenProjectCount === 1 ? "project" : "projects"}
                    </span>
                    <ArrowRight
                      className="h-3 w-3 motion-safe:transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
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
