import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TasksWorkspace } from "@/components/tasks/TasksWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { getTodayLocal, isValidTimeZone } from "@/lib/domain/dates";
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
  title: "Tasks — ProductivityHub",
};

export default async function TasksPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let tasks: TaskRecord[] = [];
  let goals: GoalOption[] = [];
  let projects: ProjectOption[] = [];
  let today = getTodayLocal("UTC");
  let loadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [settingsRes, tasksRes, goalsRes, projectsRes] = await Promise.all([
      supabase
        .from("user_settings")
        .select("timezone")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("tasks")
        .select(
          "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at",
        )
        .order("created_at", { ascending: true }),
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
    const timezone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    today = getTodayLocal(timezone);

    if (tasksRes.error) {
      loadError =
        "We could not load your tasks right now. Check your connection and try again.";
    } else {
      tasks = (tasksRes.data ?? []).map(normalizeTaskRecord);
      goals = (goalsRes.data ?? []).map(normalizeGoalOption);
      projects = (projectsRes.data ?? []).map(normalizeProjectOption);

      if (goalsRes.error || projectsRes.error) {
        secondaryWarning =
          "Some linked goals or projects could not be loaded right now. Filter labels may be incomplete until you reload.";
      }
    }
  } catch {
    loadError =
      "We could not reach the server to load your tasks. Check your connection and try again.";
  }

  return (
    <TasksWorkspace
      initialTasks={tasks}
      goals={goals}
      projects={projects}
      today={today}
      loadError={loadError}
      secondaryWarning={secondaryWarning}
    />
  );
}
