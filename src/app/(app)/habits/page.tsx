import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { HabitsWorkspace } from "@/components/habits/HabitsWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import {
  getTodayLocal,
  isValidTimeZone,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import {
  normalizeHabitRecord,
  type GoalOption,
  type HabitGoalRecord,
  type HabitLogRecord,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizeGoalStatus } from "@/lib/validation/goals";

export const metadata: Metadata = {
  title: "Habits — ProductivityHub",
};

export default async function HabitsPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let habits: HabitRecord[] = [];
  let habitGoals: HabitGoalRecord[] = [];
  let habitLogs: HabitLogRecord[] = [];
  let goalOptions: GoalOption[] = [];
  let today = getTodayLocal("UTC");
  let weekStartsOn: WeekStartsOn = 1;
  let loadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [
      settingsRes,
      habitsRes,
      habitGoalsRes,
      habitLogsRes,
      goalsRes,
      lifeAreasRes,
    ] = await Promise.all([
      supabase
        .from("user_settings")
        .select("timezone, week_starts_on")
        .eq("user_id", user.id)
        .maybeSingle(),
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
        .order("completed_date", { ascending: true }),
      supabase
        .from("goals")
        .select("id, life_area_id, title, status, created_at")
        .order("created_at", { ascending: true }),
      supabase
        .from("life_areas")
        .select("id, name, color, sort_order")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    const rawTimezone = settingsRes.data?.timezone;
    const timezone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    today = getTodayLocal(timezone);
    weekStartsOn = settingsRes.data?.week_starts_on === 0 ? 0 : 1;

    if (habitsRes.error || habitGoalsRes.error || habitLogsRes.error) {
      loadError =
        "We could not load your habits and check-in history right now. Check your connection and try again.";
    } else {
      habits = (habitsRes.data ?? []).map(normalizeHabitRecord);
      habitGoals = habitGoalsRes.data ?? [];
      habitLogs = habitLogsRes.data ?? [];

      if (goalsRes.error || lifeAreasRes.error) {
        secondaryWarning =
          "Some goal labels could not be loaded right now. Your habits and check-ins are up to date—reload to refresh linked goal names.";
      }

      const areaById = new Map<
        string,
        {
          readonly name: string;
          readonly color: string | null;
          readonly sort_order: number;
        }
      >();
      for (const area of lifeAreasRes.data ?? []) {
        areaById.set(area.id, {
          name: area.name,
          color: area.color,
          sort_order: area.sort_order,
        });
      }

      goalOptions = (goalsRes.data ?? []).map((goal) => {
        const area = areaById.get(goal.life_area_id);
        return {
          id: goal.id,
          life_area_id: goal.life_area_id,
          title: goal.title,
          status: normalizeGoalStatus(goal.status),
          life_area_name: area?.name ?? "Life Area",
          life_area_color: area?.color ?? null,
          life_area_sort_order: area?.sort_order ?? 9999,
        };
      });
    }
  } catch {
    loadError =
      "We could not reach the server to load your habits. Check your connection and try again.";
  }

  return (
    <HabitsWorkspace
      initialHabits={habits}
      initialHabitGoals={habitGoals}
      initialHabitLogs={habitLogs}
      goals={goalOptions}
      today={today}
      weekStartsOn={weekStartsOn}
      loadError={loadError}
      secondaryWarning={secondaryWarning}
    />
  );
}
