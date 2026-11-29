"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FolderKanban,
  Plus,
  RefreshCw,
  RotateCcw,
  WifiOff,
} from "lucide-react";

import { DeleteProjectDialog } from "@/components/projects/DeleteProjectDialog";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { ProjectModal } from "@/components/projects/ProjectModal";
import type { LocalDate } from "@/lib/domain/dates";
import type { ProjectStatus } from "@/lib/domain/goal-progress";
import {
  computeProjectCompletionStats,
  sortProjects,
  type GoalOption,
  type LifeAreaOption,
  type ProjectCompletionStats,
  type ProjectRecord,
} from "@/lib/projects/project-helpers";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | ProjectStatus;

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface ProjectsWorkspaceProps {
  readonly initialProjects: readonly ProjectRecord[];
  readonly initialCompletionMap: Readonly<
    Record<string, ProjectCompletionStats>
  >;
  readonly goals: readonly GoalOption[];
  readonly lifeAreas: readonly LifeAreaOption[];
  readonly today: LocalDate;
  readonly loadError: string | null;
  readonly secondaryWarning: string | null;
}

const STATUS_TABS: readonly {
  readonly value: StatusFilter;
  readonly label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export function ProjectsWorkspace({
  initialProjects,
  initialCompletionMap,
  goals,
  lifeAreas,
  today,
  loadError,
  secondaryWarning,
}: ProjectsWorkspaceProps) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRecord[]>(() =>
    sortProjects(initialProjects),
  );
  const [completionMap, setCompletionMap] = useState<
    Readonly<Record<string, ProjectCompletionStats>>
  >(initialCompletionMap);

  const [prevInitialProjects, setPrevInitialProjects] =
    useState(initialProjects);
  const [prevInitialCompletionMap, setPrevInitialCompletionMap] =
    useState(initialCompletionMap);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [lifeAreaFilter, setLifeAreaFilter] = useState<string>("all");
  const [goalFilter, setGoalFilter] = useState<string>("all");
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });

  const [projectModal, setProjectModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    project: ProjectRecord | null;
  }>({ open: false, mode: "create", project: null });

  const [deleteProjectTarget, setDeleteProjectTarget] =
    useState<ProjectRecord | null>(null);

  if (prevInitialProjects !== initialProjects) {
    setPrevInitialProjects(initialProjects);
    setProjects(sortProjects(initialProjects));
  }

  if (prevInitialCompletionMap !== initialCompletionMap) {
    setPrevInitialCompletionMap(initialCompletionMap);
    setCompletionMap(initialCompletionMap);
  }

  useEffect(() => {
    const syncOnline = () => setIsOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const goalsById = useMemo(
    () => new Map(goals.map((goal) => [goal.id, goal])),
    [goals],
  );
  const lifeAreasById = useMemo(
    () => new Map(lifeAreas.map((area) => [area.id, area])),
    [lifeAreas],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: projects.length,
      active: 0,
      completed: 0,
      archived: 0,
    };
    for (const project of projects) {
      counts[project.status] += 1;
    }
    return counts;
  }, [projects]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== "all") count += 1;
    if (lifeAreaFilter !== "all") count += 1;
    if (goalFilter !== "all") count += 1;
    return count;
  }, [statusFilter, lifeAreaFilter, goalFilter]);

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      if (statusFilter !== "all" && project.status !== statusFilter) {
        return false;
      }
      if (lifeAreaFilter === "none") {
        if (project.life_area_id !== null) return false;
      } else if (
        lifeAreaFilter !== "all" &&
        project.life_area_id !== lifeAreaFilter
      ) {
        return false;
      }
      if (goalFilter === "none") {
        if (project.goal_id !== null) return false;
      } else if (goalFilter !== "all" && project.goal_id !== goalFilter) {
        return false;
      }
      return true;
    });
  }, [projects, statusFilter, lifeAreaFilter, goalFilter]);

  function clearFilters() {
    setStatusFilter("all");
    setLifeAreaFilter("all");
    setGoalFilter("all");
  }

  function handleProjectSaved(
    savedProject: ProjectRecord,
    mode: "create" | "edit",
  ) {
    setProjects((prev) => {
      if (mode === "edit") {
        return sortProjects(
          prev.map((item) => (item.id === savedProject.id ? savedProject : item)),
        );
      }
      return sortProjects([...prev, savedProject]);
    });

    setCompletionMap((prev) => {
      const existing = prev[savedProject.id];
      if (!existing) {
        return {
          ...prev,
          [savedProject.id]: computeProjectCompletionStats(
            savedProject.status,
            [],
          ),
        };
      }
      const nextPercent =
        savedProject.status === "completed"
          ? 100
          : existing.totalCount === 0
            ? 0
            : Math.round((existing.doneCount / existing.totalCount) * 100);
      return {
        ...prev,
        [savedProject.id]: {
          ...existing,
          percent: nextPercent,
        },
      };
    });

    setFeedback({
      kind: "success",
      message:
        mode === "edit"
          ? `Updated project "${savedProject.title}".`
          : `Created project "${savedProject.title}".`,
    });
    router.refresh();
  }

  function handleProjectDeleted(projectId: string) {
    const removed = projects.find((item) => item.id === projectId);
    setProjects((prev) => prev.filter((item) => item.id !== projectId));
    setFeedback({
      kind: "success",
      message: removed
        ? `Deleted project "${removed.title}".`
        : "Project deleted.",
    });
    router.refresh();
  }

  const showOfflineBanner = isOffline || feedback.kind === "offline";

  return (
    <section aria-labelledby="projects-heading" className="space-y-7">
      <header className="flex items-start justify-between gap-6 border-b border-border pb-6">
        <div className="space-y-2">
          <h1
            id="projects-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Projects
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Organize multi-step work by milestone, track completion
            automatically from project tasks, and connect projects to your goals
            and life areas.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            setProjectModal({ open: true, mode: "create", project: null })
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Project</span>
        </button>
      </header>

      {loadError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium">Could not load your projects</p>
              <p className="text-muted-foreground">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      {secondaryWarning && !loadError ? (
        <div
          role="status"
          className="flex items-start justify-between gap-4 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-muted-foreground">{secondaryWarning}</p>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Reload</span>
          </button>
        </div>
      ) : null}

      {showOfflineBanner ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-lg border border-border bg-secondary/70 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-3">
            <WifiOff
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium">No internet connection</p>
              <p className="text-muted-foreground">
                {feedback.kind === "offline"
                  ? feedback.message
                  : "You are currently offline. Project changes cannot be saved until you reconnect."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setFeedback({ kind: "idle" });
              router.refresh();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      {feedback.kind === "error" ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            className="text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {feedback.kind === "success" ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-foreground"
              aria-hidden="true"
            />
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ kind: "idle" })}
            className="text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {projects.length === 0 && !loadError ? (
        <div className="rounded-xl border border-border bg-card px-8 py-12 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
            <FolderKanban className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
            No projects yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            Create your first project to organize related tasks into milestones,
            track progress automatically, and prepare for project document sync.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() =>
                setProjectModal({ open: true, mode: "create", project: null })
              }
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create your first project</span>
            </button>
          </div>
        </div>
      ) : null}

      {projects.length > 0 ? (
        <div className="space-y-5">
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1"
                role="group"
                aria-label="Filter projects by status"
              >
                {STATUS_TABS.map((tab) => {
                  const active = statusFilter === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(tab.value)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className="rounded-full bg-card px-1.5 py-0.2 text-[11px] tabular-nums text-muted-foreground">
                        {statusCounts[tab.value]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3">
                <p className="text-xs text-muted-foreground">
                  Showing {filteredProjects.length} of {projects.length}{" "}
                  {projects.length === 1 ? "project" : "projects"}
                </p>

                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Clear filters</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="projects-filter-area"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Life area
                </label>
                <select
                  id="projects-filter-area"
                  value={lifeAreaFilter}
                  onChange={(event) => setLifeAreaFilter(event.target.value)}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All life areas</option>
                  <option value="none">No life area</option>
                  {lifeAreas.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="projects-filter-goal"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Goal
                </label>
                <select
                  id="projects-filter-goal"
                  value={goalFilter}
                  onChange={(event) => setGoalFilter(event.target.value)}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  <option value="all">All goals</option>
                  <option value="none">No linked goal</option>
                  {goals.map((goal) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-xl border border-border bg-card px-6 py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                No projects match your current filters
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Adjust or clear your filters to view your other projects.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  stats={
                    completionMap[project.id] ??
                    computeProjectCompletionStats(project.status, [])
                  }
                  goal={
                    project.goal_id
                      ? (goalsById.get(project.goal_id) ?? null)
                      : null
                  }
                  lifeArea={
                    project.life_area_id
                      ? (lifeAreasById.get(project.life_area_id) ?? null)
                      : null
                  }
                  today={today}
                  onEdit={(item) =>
                    setProjectModal({ open: true, mode: "edit", project: item })
                  }
                  onDelete={(item) => setDeleteProjectTarget(item)}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {projectModal.open ? (
        <ProjectModal
          key={`${projectModal.mode}-${projectModal.project?.id ?? "new"}`}
          open={projectModal.open}
          onClose={() =>
            setProjectModal({ open: false, mode: "create", project: null })
          }
          mode={projectModal.mode}
          goals={goals}
          lifeAreas={lifeAreas}
          initialProject={projectModal.project}
          onSaved={handleProjectSaved}
          onRequestDelete={(item) => setDeleteProjectTarget(item)}
        />
      ) : null}

      {deleteProjectTarget ? (
        <DeleteProjectDialog
          key={deleteProjectTarget.id}
          open={Boolean(deleteProjectTarget)}
          project={deleteProjectTarget}
          onClose={() => setDeleteProjectTarget(null)}
          onDeleted={handleProjectDeleted}
        />
      ) : null}
    </section>
  );
}
