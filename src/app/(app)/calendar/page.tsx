import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CalendarWorkspace } from "@/components/calendar/CalendarWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import {
  getTodayLocal,
  isValidTimeZone,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import {
  normalizeHabitRecord,
  type HabitLogRecord,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import {
  normalizeGoalOption,
  normalizeProjectOption,
  normalizeTaskRecord,
  type GoalOption,
  type ProjectOption,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Calendar — ProductivityHub",
};

export default async function CalendarPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let tasks: TaskRecord[] = [];
  let habits: HabitRecord[] = [];
  let habitLogs: HabitLogRecord[] = [];
  let goals: GoalOption[] = [];
  let projects: ProjectOption[] = [];
  let timeZone = "UTC";
  let today = getTodayLocal("UTC");
  let weekStartsOn: WeekStartsOn = 1;
  let loadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [settingsRes, tasksRes, habitsRes, habitLogsRes, goalsRes, projectsRes] =
      await Promise.all([
        supabase
          .from("user_settings")
          .select("timezone, week_starts_on")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("tasks")
          .select(
            "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at",
          )
          .not("due_date", "is", null)
          .order("due_date", { ascending: true }),
        supabase
          .from("habits")
          .select(
            "id, title, schedule_type, days_of_week, target_per_week, archived_at, created_at, updated_at",
          )
          .order("created_at", { ascending: true }),
        supabase
          .from("habit_logs")
          .select("id, habit_id, completed_date")
          .order("completed_date", { ascending: true }),
        supabase
          .from("goals")
          .select("id, title, life_area_id, status")
          .order("title", { ascending: true }),
        supabase
          .from("projects")
          .select("id, title, goal_id, status")
          .order("title", { ascending: true }),
      ]);

    const rawTimezone = settingsRes.data?.timezone;
    timeZone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    today = getTodayLocal(timeZone);
    weekStartsOn = settingsRes.data?.week_starts_on === 0 ? 0 : 1;

    if (tasksRes.error || habitsRes.error || habitLogsRes.error) {
      loadError =
        "We could not load your calendar right now. Check your connection and try again.";
    } else {
      tasks = (tasksRes.data ?? []).map(normalizeTaskRecord);
      habits = (habitsRes.data ?? []).map(normalizeHabitRecord);
      habitLogs = habitLogsRes.data ?? [];
      goals = (goalsRes.data ?? []).map(normalizeGoalOption);
      projects = (projectsRes.data ?? []).map(normalizeProjectOption);

      if (goalsRes.error || projectsRes.error) {
        secondaryWarning =
          "Some goals or projects could not be loaded right now. The task editor may show fewer link options until you reload.";
      }
    }
  } catch {
    loadError =
      "We could not reach the server to load your calendar. Check your connection and try again.";
  }

  return (
    <CalendarWorkspace
      initialTasks={tasks}
      initialHabits={habits}
      initialHabitLogs={habitLogs}
      goals={goals}
      projects={projects}
      today={today}
      timeZone={timeZone}
      weekStartsOn={weekStartsOn}
      loadError={loadError}
      secondaryWarning={secondaryWarning}
    />
  );
}
