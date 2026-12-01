import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import {
  getTodayLocal,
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

export const metadata: Metadata = {
  title: "Dashboard — ProductivityHub",
};

export default async function DashboardPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let lifeAreas: LifeAreaRecord[] = [];
  let goals: GoalRecord[] = [];
  let projects: ProjectRecord[] = [];
  let tasks: TaskRecord[] = [];
  let habits: HabitRecord[] = [];
  let habitGoals: HabitGoalRecord[] = [];
  let habitLogs: HabitLogRecord[] = [];
  let timezone = "UTC";
  let weekStartsOn: WeekStartsOn = 1;
  let today = getTodayLocal("UTC");
  let loadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [
      settingsRes,
      lifeAreasRes,
      goalsRes,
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
        .is("archived_at", null)
        .order("created_at", { ascending: true }),
      supabase.from("habit_goals").select("habit_id, goal_id"),
      supabase
        .from("habit_logs")
        .select("id, habit_id, completed_date")
        .order("completed_date", { ascending: true }),
    ]);

    const rawTimezone = settingsRes.data?.timezone;
    timezone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    weekStartsOn = settingsRes.data?.week_starts_on === 0 ? 0 : 1;
    today = getTodayLocal(timezone);

    const coreErrors = [
      lifeAreasRes.error,
      goalsRes.error,
      projectsRes.error,
      tasksRes.error,
      habitsRes.error,
    ].filter(Boolean);

    if (coreErrors.length === 5) {
      loadError =
        "We could not load your workspace data right now. Check your connection and try again.";
    } else {
      lifeAreas = lifeAreasRes.data ?? [];
      goals = (goalsRes.data ?? []).map(normalizeGoalRecord);
      projects = (projectsRes.data ?? []).map(normalizeProjectRecord);
      tasks = (tasksRes.data ?? []).map(normalizeTaskRecord);
      habits = (habitsRes.data ?? []).map(normalizeHabitRecord);
      habitGoals = habitGoalsRes.data ?? [];
      habitLogs = habitLogsRes.data ?? [];

      if (
        coreErrors.length > 0 ||
        habitGoalsRes.error ||
        habitLogsRes.error
      ) {
        secondaryWarning =
          "Some dashboard sections could not be fully loaded right now. Metrics may be incomplete until you retry.";
      }
    }
  } catch {
    loadError =
      "We could not reach the server to load your dashboard. Check your connection and try again.";
  }

  return (
    <DashboardWorkspace
      initialLifeAreas={lifeAreas}
      initialGoals={goals}
      initialProjects={projects}
      initialTasks={tasks}
      initialHabits={habits}
      initialHabitGoals={habitGoals}
      initialHabitLogs={habitLogs}
      today={today}
      weekStartsOn={weekStartsOn}
      timezone={timezone}
      loadError={loadError}
      secondaryWarning={secondaryWarning}
    />
  );
}
