import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ProjectsWorkspace } from "@/components/projects/ProjectsWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { getTodayLocal, isValidTimeZone } from "@/lib/domain/dates";
import {
  buildProjectCompletionMap,
  normalizeGoalOption,
  normalizeProjectRecord,
  type GoalOption,
  type LifeAreaOption,
  type ProjectCompletionStats,
  type ProjectRecord,
} from "@/lib/projects/project-helpers";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Projects — ProductivityHub",
};

export default async function ProjectsPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let projects: ProjectRecord[] = [];
  let completionMap: Record<string, ProjectCompletionStats> = {};
  let goals: GoalOption[] = [];
  let lifeAreas: LifeAreaOption[] = [];
  let today = getTodayLocal("UTC");
  let loadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [settingsRes, projectsRes, tasksRes, goalsRes, areasRes] =
      await Promise.all([
        supabase
          .from("user_settings")
          .select("timezone")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("projects")
          .select(
            "id, title, status, target_date, goal_id, life_area_id, created_at, updated_at",
          )
          .order("created_at", { ascending: true }),
        supabase
          .from("tasks")
          .select("project_id, status")
          .not("project_id", "is", null),
        supabase
          .from("goals")
          .select("id, title, life_area_id, status")
          .order("title", { ascending: true }),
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

    if (projectsRes.error) {
      loadError =
        "We could not load your projects right now. Check your connection and try again.";
    } else {
      projects = (projectsRes.data ?? []).map(normalizeProjectRecord);
      goals = (goalsRes.data ?? []).map(normalizeGoalOption);
      lifeAreas = areasRes.data ?? [];
      completionMap = buildProjectCompletionMap(projects, tasksRes.data ?? []);

      if (tasksRes.error || goalsRes.error || areasRes.error) {
        secondaryWarning =
          "Some project task progress, goal, or life area links could not be loaded right now. Reload to refresh all details.";
      }
    }
  } catch {
    loadError =
      "We could not reach the server to load your projects. Check your connection and try again.";
  }

  return (
    <ProjectsWorkspace
      initialProjects={projects}
      initialCompletionMap={completionMap}
      goals={goals}
      lifeAreas={lifeAreas}
      today={today}
      loadError={loadError}
      secondaryWarning={secondaryWarning}
    />
  );
}
