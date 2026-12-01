import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowLeft, FolderKanban } from "lucide-react";

import { ProjectDetailWorkspace } from "@/components/projects/ProjectDetailWorkspace";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { getTodayLocal, isValidTimeZone } from "@/lib/domain/dates";
import {
  normalizeGoalOption,
  normalizeProjectOption,
  normalizeProjectRecord,
  normalizeTaskRecord,
  type GoalOption,
  type LifeAreaOption,
  type ProjectOption,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/validation/projects";

export const metadata: Metadata = {
  title: "Project Hub — ProductivityHub",
};

interface ProjectDetailPageProps {
  readonly params: Promise<{ id: string }>;
}

function ProjectNotFoundView() {
  return (
    <section
      aria-labelledby="project-not-found-heading"
      className="mx-auto max-w-xl py-12"
    >
      <div className="rounded-xl border border-border bg-card px-8 py-10 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
          <FolderKanban className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1
          id="project-not-found-heading"
          className="mt-4 text-lg font-semibold tracking-tight text-foreground"
        >
          Project not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This project may have been deleted or the link is no longer valid.
        </p>
        <div className="mt-6">
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Projects</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default async function ProjectDetailPage({
  params,
}: ProjectDetailPageProps) {
  const { id } = await params;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  if (!isValidUuid(id)) {
    return <ProjectNotFoundView />;
  }

  let project: ProjectRecord | null = null;
  let tasks: TaskRecord[] = [];
  let goals: GoalOption[] = [];
  let projects: ProjectOption[] = [];
  let lifeAreas: LifeAreaOption[] = [];
  let timezone = "UTC";
  let today = getTodayLocal("UTC");
  let projectLoadError: string | null = null;
  let tasksLoadError: string | null = null;
  let secondaryWarning: string | null = null;

  try {
    const [
      settingsRes,
      projectRes,
      tasksRes,
      goalsRes,
      allProjectsRes,
      areasRes,
    ] = await Promise.all([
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
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("tasks")
        .select(
          "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at",
        )
        .eq("project_id", id)
        .order("created_at", { ascending: true }),
      supabase
        .from("goals")
        .select("id, title, life_area_id, status")
        .order("title", { ascending: true }),
      supabase
        .from("projects")
        .select("id, title, goal_id, status")
        .order("title", { ascending: true }),
      supabase
        .from("life_areas")
        .select("id, name, color, sort_order")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    const rawTimezone = settingsRes.data?.timezone;
    timezone =
      rawTimezone && isValidTimeZone(rawTimezone) ? rawTimezone : "UTC";
    today = getTodayLocal(timezone);

    if (projectRes.error) {
      projectLoadError =
        "We could not load this project right now. Check your connection and try again.";
    } else if (projectRes.data) {
      project = normalizeProjectRecord(projectRes.data);
      if (tasksRes.error) {
        tasksLoadError =
          "We could not load the tasks for this project right now. Reload to try again.";
      } else {
        tasks = (tasksRes.data ?? []).map(normalizeTaskRecord);
      }

      goals = (goalsRes.data ?? []).map(normalizeGoalOption);
      projects = (allProjectsRes.data ?? []).map(normalizeProjectOption);
      lifeAreas = areasRes.data ?? [];

      if (goalsRes.error || allProjectsRes.error || areasRes.error) {
        secondaryWarning =
          "Some goal or life area link details could not be loaded right now. Reload to refresh all details.";
      }
    }
  } catch {
    projectLoadError =
      "We could not reach the server to load this project. Check your connection and try again.";
  }

  if (projectLoadError) {
    return (
      <section aria-labelledby="project-error-heading" className="space-y-6">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Projects</span>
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
            <h1 id="project-error-heading" className="font-semibold">
              Could not load project
            </h1>
            <p className="text-muted-foreground">{projectLoadError}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!project) {
    return <ProjectNotFoundView />;
  }

  return (
    <ProjectDetailWorkspace
      initialProject={project}
      initialTasks={tasks}
      goals={goals}
      projects={projects}
      lifeAreas={lifeAreas}
      today={today}
      timezone={timezone}
      tasksLoadError={tasksLoadError}
      secondaryWarning={secondaryWarning}
    />
  );
}
