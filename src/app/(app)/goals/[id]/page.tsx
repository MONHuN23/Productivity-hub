import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowLeft, Target } from "lucide-react";

import { GoalDetailWorkspace } from "@/components/goals/GoalDetailWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import {
  getTodayLocal,
  isLocalDate,
  isValidTimeZone,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import {
  normalizeGoalRecord,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import {
  normalizeHabitRecord,
  type HabitGoalRecord,
  type HabitLogRecord,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  normalizeProjectRecord,
  normalizeTaskRecord,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/validation/projects";

export const metadata: Metadata = {
  title: "Goal Hub — ProductivityHub",
};

interface GoalDetailPageProps {
  readonly params: Promise<{ id: string }>;
}

function GoalNotFoundView() {
  return (
    <section
      aria-labelledby="goal-not-found-heading"
      className="mx-auto max-w-xl py-12"
    >
      <div className="rounded-xl border border-border bg-card px-8 py-10 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
          <Target className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1
          id="goal-not-found-heading"
          className="mt-4 text-lg font-semibold tracking-tight text-foreground"
        >
          Goal not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This goal may have been deleted or the link is no longer valid.
        </p>
        <div className="mt-6">
          <Link
            href="/goals"
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Goals</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default async function GoalDetailPage({ params }: GoalDetailPageProps) {
  const { id } = await params;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  if (!isValidUuid(id)) {
    return <GoalNotFoundView />;
  }

  let goal: GoalRecord | null = null;
  let lifeAreas: LifeAreaRecord[] = [];
  let allGoals: GoalRecord[] = [];
  let projects: ProjectRecord[] = [];
  let tasks: TaskRecord[] = [];
  let habits: HabitRecord[] = [];
  let habitGoals: HabitGoalRecord[] = [];
  let habitLogs: HabitLogRecord[] = [];
  let today = getTodayLocal("UTC");
  let weekStartsOn: WeekStartsOn = 1;
  let goalLoadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [
      settingsRes,
      goalRes,
      lifeAreasRes,
      allGoalsRes,
      projectsRes,
      tasksRes,
      habitsRes,
      habitGoalsRes,
      habitLogsRes,
    ] = await Promise.all([
      supabase
        .from("user_settings")
        .select("timezone, week_starts_on")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("goals")
        .select(
          "id, life_area_id, title, status, target_date, progress_mode, manual_progress, created_at, updated_at",
        )
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("life_areas")
        .select("id, name, color, sort_order, created_at, updated_at")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("goals")
        .select(
          "id, life_area_id, title, status, target_date, progress_mode, manual_progress, created_at, updated_at",
        )
        .order("created_at", { ascending: true }),
      supabase
        .from("projects")
        .select(
          "id, title, status, target_date, goal_id, life_area_id, created_at, updated_at",
        )
        .order("created_at", { ascending: true }),
      supabase
        .from("tasks")
        .select(
          "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at",
        )
        .order("created_at", { ascending: true }),
      supabase
        .from("habits")
        .select(
          "id, title, schedule_type, days_of_week, target_per_week, archived_at, created_at, updated_at",
        )
        .order("created_at", { ascending: true }),
      supabase.from("habit_goals").select("habit_id, goal_id"),
      supabase
        .from("habit_logs")
        .select("id, habit_id, completed_date")
        .order("completed_date", { ascending: false }),
    ]);

    const rawTimezone = settingsRes.data?.timezone;
    const timezone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    today = getTodayLocal(timezone);
    weekStartsOn = settingsRes.data?.week_starts_on === 0 ? 0 : 1;

    if (goalRes.error) {
      goalLoadError =
        "We could not load this goal right now. Check your connection and try again.";
    } else if (goalRes.data) {
      const normalizedGoal = normalizeGoalRecord(goalRes.data);
      goal = normalizedGoal;
      lifeAreas = lifeAreasRes.data ?? [];

      const normalizedAllGoals = (allGoalsRes.data ?? []).map(
        normalizeGoalRecord,
      );
      allGoals = normalizedAllGoals.some((item) => item.id === normalizedGoal.id)
        ? normalizedAllGoals
        : [normalizedGoal, ...normalizedAllGoals];

      projects = (projectsRes.data ?? []).map(normalizeProjectRecord);
      tasks = (tasksRes.data ?? []).map(normalizeTaskRecord);
      habits = (habitsRes.data ?? []).map(normalizeHabitRecord);
      habitGoals = habitGoalsRes.data ?? [];
      habitLogs = (habitLogsRes.data ?? []).flatMap((row) =>
        isLocalDate(row.completed_date)
          ? [
              {
                id: row.id,
                habit_id: row.habit_id,
                completed_date: row.completed_date,
              },
            ]
          : [],
      );

      if (
        lifeAreasRes.error ||
        allGoalsRes.error ||
        projectsRes.error ||
        tasksRes.error ||
        habitsRes.error ||
        habitGoalsRes.error ||
        habitLogsRes.error
      ) {
        secondaryWarning =
          "Some linked projects, tasks, habits, or life area details could not be loaded right now. Automatic progress and linked items may be incomplete until you reload.";
      }
    }
  } catch {
    goalLoadError =
      "We could not reach the server to load this goal. Check your connection and try again.";
  }

  if (goalLoadError) {
    return (
      <section aria-labelledby="goal-error-heading" className="space-y-6">
        <Link
          href="/goals"
          className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Goals</span>
        </Link>

        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h1 id="goal-error-heading" className="font-semibold">
              Could not load goal
            </h1>
            <p className="text-muted-foreground">{goalLoadError}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!goal) {
    return <GoalNotFoundView />;
  }

  return (
    <GoalDetailWorkspace
      initialGoal={goal}
      initialLifeAreas={lifeAreas}
      initialAllGoals={allGoals}
      initialProjects={projects}
      initialTasks={tasks}
      initialHabits={habits}
      initialHabitGoals={habitGoals}
      initialHabitLogs={habitLogs}
      today={today}
      weekStartsOn={weekStartsOn}
      secondaryWarning={secondaryWarning}
    />
  );
}
