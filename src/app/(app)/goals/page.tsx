import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { GoalsWorkspace } from "@/components/goals/GoalsWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import {
  getTodayLocal,
  isValidTimeZone,
  subtractDays,
} from "@/lib/domain/dates";
import {
  buildGoalProgressSummaries,
  normalizeGoalRecord,
  type GoalProgressSummary,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Goals — ProductivityHub",
};

export default async function GoalsPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let lifeAreas: LifeAreaRecord[] = [];
  let goals: GoalRecord[] = [];
  let progressSummaries: Record<string, GoalProgressSummary> = {};
  let today = getTodayLocal("UTC");
  let loadError: string | null = null;
  let progressWarning: string | null = null;

  try {
    const [
      settingsRes,
      areasRes,
      goalsRes,
      projectsRes,
      tasksRes,
      habitsRes,
      habitGoalsRes,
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
      supabase.from("projects").select("id, goal_id, status"),
      supabase.from("tasks").select("id, goal_id, project_id, status"),
      supabase
        .from("habits")
        .select("id, schedule_type, days_of_week, target_per_week, archived_at")
        .is("archived_at", null),
      supabase.from("habit_goals").select("habit_id, goal_id"),
    ]);

    const rawTimezone = settingsRes.data?.timezone;
    const timezone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    today = getTodayLocal(timezone);

    if (areasRes.error || goalsRes.error) {
      loadError =
        "We could not load your life areas and goals right now. Check your connection and try again.";
    } else {
      lifeAreas = areasRes.data ?? [];
      goals = (goalsRes.data ?? []).map(normalizeGoalRecord);

      const windowStart = subtractDays(today, 6);
      const habitLogsRes = await supabase
        .from("habit_logs")
        .select("habit_id, completed_date")
        .gte("completed_date", windowStart)
        .lte("completed_date", today);

      if (
        projectsRes.error ||
        tasksRes.error ||
        habitsRes.error ||
        habitGoalsRes.error ||
        habitLogsRes.error
      ) {
        progressWarning =
          "Some linked task, project, or habit progress details could not be loaded right now. Automatic progress may be incomplete until you reload.";
      }

      progressSummaries = buildGoalProgressSummaries({
        goals,
        projects: projectsRes.data ?? [],
        tasks: tasksRes.data ?? [],
        habits: habitsRes.data ?? [],
        habitGoals: habitGoalsRes.data ?? [],
        habitLogs: habitLogsRes.data ?? [],
        today,
      });
    }
  } catch {
    loadError =
      "We could not reach the server to load your goals. Check your connection and try again.";
  }

  return (
    <GoalsWorkspace
      initialLifeAreas={lifeAreas}
      initialGoals={goals}
      initialProgressSummaries={progressSummaries}
      today={today}
      loadError={loadError}
      progressWarning={progressWarning}
    />
  );
}
