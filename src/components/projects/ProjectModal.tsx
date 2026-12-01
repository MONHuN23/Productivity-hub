"use client";

import { useRef, useState } from "react";
import { AlertCircle, Loader2, Trash2, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import type { ProjectStatus } from "@/lib/domain/goal-progress";
import {
  normalizeProjectRecord,
  type GoalOption,
  type LifeAreaOption,
  type ProjectRecord,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  mapProjectError,
  PROJECT_TITLE_MAX,
  projectSchema,
} from "@/lib/validation/projects";

interface ProjectModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly goals: readonly GoalOption[];
  readonly lifeAreas: readonly LifeAreaOption[];
  readonly initialProject?: ProjectRecord | null;
  readonly defaultGoalId?: string | null;
  readonly defaultLifeAreaId?: string | null;
  readonly onSaved: (project: ProjectRecord, mode: "create" | "edit") => void;
  readonly onRequestDelete?: (project: ProjectRecord) => void;
}

type FieldErrors = {
  title?: string;
  status?: string;
  target_date?: string;
  goal_id?: string;
  life_area_id?: string;
};

type SubmitError = {
  kind: "error" | "offline";
  message: string;
} | null;

const STATUS_OPTIONS: readonly {
  readonly value: ProjectStatus;
  readonly label: string;
}[] = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

const PROJECT_SELECT_COLUMNS =
  "id, title, status, target_date, goal_id, life_area_id, created_at, updated_at";

export function ProjectModal({
  open,
  onClose,
  mode,
  goals,
  lifeAreas,
  initialProject,
  defaultGoalId = null,
  defaultLifeAreaId = null,
  onSaved,
  onRequestDelete,
}: ProjectModalProps) {
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(() =>
    mode === "edit" && initialProject ? initialProject.title : "",
  );
  const [status, setStatus] = useState<ProjectStatus>(() =>
    mode === "edit" && initialProject ? initialProject.status : "active",
  );
  const [targetDate, setTargetDate] = useState(() =>
    mode === "edit" && initialProject
      ? (initialProject.target_date ?? "")
      : "",
  );
  const [goalId, setGoalId] = useState(() => {
    if (mode === "edit" && initialProject) {
      return initialProject.goal_id ?? "";
    }
    if (defaultGoalId && goals.some((goal) => goal.id === defaultGoalId)) {
      return defaultGoalId;
    }
    return "";
  });
  const [lifeAreaId, setLifeAreaId] = useState(() => {
    if (mode === "edit" && initialProject) {
      return initialProject.life_area_id ?? "";
    }
    if (
      defaultLifeAreaId &&
      lifeAreas.some((area) => area.id === defaultLifeAreaId)
    ) {
      return defaultLifeAreaId;
    }
    if (defaultGoalId) {
      const selectedGoal = goals.find((goal) => goal.id === defaultGoalId);
      if (
        selectedGoal &&
        lifeAreas.some((area) => area.id === selectedGoal.life_area_id)
      ) {
        return selectedGoal.life_area_id;
      }
    }
    return "";
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError>(null);
  const [isSaving, setIsSaving] = useState(false);

  function handleGoalChange(nextGoalId: string) {
    setGoalId(nextGoalId);
    if (nextGoalId && lifeAreaId === "") {
      const selectedGoal = goals.find((goal) => goal.id === nextGoalId);
      if (selectedGoal) {
        setLifeAreaId(selectedGoal.life_area_id);
      }
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = projectSchema.safeParse({
      title,
      status,
      target_date: targetDate.trim() === "" ? null : targetDate.trim(),
      goal_id: goalId.trim() === "" ? null : goalId.trim(),
      life_area_id: lifeAreaId.trim() === "" ? null : lifeAreaId.trim(),
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "title" && !nextErrors.title)
          nextErrors.title = issue.message;
        if (key === "status" && !nextErrors.status)
          nextErrors.status = issue.message;
        if (key === "target_date" && !nextErrors.target_date) {
          nextErrors.target_date = issue.message;
        }
        if (key === "goal_id" && !nextErrors.goal_id)
          nextErrors.goal_id = issue.message;
        if (key === "life_area_id" && !nextErrors.life_area_id) {
          nextErrors.life_area_id = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSubmitError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save this project.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createBrowserSupabaseClient();

      if (mode === "edit" && initialProject) {
        const { data, error } = await supabase
          .from("projects")
          .update({
            title: parsed.data.title,
            status: parsed.data.status,
            target_date: parsed.data.target_date,
            goal_id: parsed.data.goal_id,
            life_area_id: parsed.data.life_area_id,
          })
          .eq("id", initialProject.id)
          .select(PROJECT_SELECT_COLUMNS)
          .single();

        if (error || !data) {
          const online =
            typeof navigator === "undefined" ? true : navigator.onLine;
          setSubmitError(mapProjectError(error, "update", online));
          setIsSaving(false);
          return;
        }

        onSaved(normalizeProjectRecord(data), "edit");
        onClose();
        return;
      }

      const { data, error } = await supabase
        .from("projects")
        .insert({
          title: parsed.data.title,
          status: parsed.data.status,
          target_date: parsed.data.target_date,
          goal_id: parsed.data.goal_id,
          life_area_id: parsed.data.life_area_id,
        })
        .select(PROJECT_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setSubmitError(mapProjectError(error, "create", online));
        setIsSaving(false);
        return;
      }

      onSaved(normalizeProjectRecord(data), "create");
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setSubmitError(
        mapProjectError(error, mode === "edit" ? "update" : "create", online),
      );
      setIsSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isSaving}
      initialFocusRef={titleInputRef}
      title={mode === "edit" ? "Edit Project" : "New Project"}
      titleId="project-modal-title"
      description={
        mode === "edit"
          ? "Update this project's status, target date, or goal and life area links."
          : "Group multi-step work under milestones and roll completion into a goal."
      }
      descriptionId="project-modal-desc"
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="project-title"
            className="block text-sm font-medium text-foreground"
          >
            Project title
          </label>
          <input
            ref={titleInputRef}
            id="project-title"
            name="title"
            type="text"
            maxLength={PROJECT_TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={isSaving}
            placeholder="For example, Website Redesign"
            aria-invalid={fieldErrors.title ? true : undefined}
            aria-describedby={
              fieldErrors.title ? "project-title-error" : undefined
            }
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
          />
          {fieldErrors.title ? (
            <p id="project-title-error" className="text-xs text-destructive">
              {fieldErrors.title}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="project-status"
              className="block text-sm font-medium text-foreground"
            >
              Status
            </label>
            <select
              id="project-status"
              name="status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as ProjectStatus)
              }
              disabled={isSaving}
              aria-invalid={fieldErrors.status ? true : undefined}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {fieldErrors.status ? (
              <p className="text-xs text-destructive">{fieldErrors.status}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="project-target-date"
              className="block text-sm font-medium text-foreground"
            >
              Target date (optional)
            </label>
            <input
              id="project-target-date"
              name="target_date"
              type="date"
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
              disabled={isSaving}
              aria-invalid={fieldErrors.target_date ? true : undefined}
              aria-describedby={
                fieldErrors.target_date ? "project-target-date-error" : undefined
              }
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            />
            {fieldErrors.target_date ? (
              <p
                id="project-target-date-error"
                className="text-xs text-destructive"
              >
                {fieldErrors.target_date}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="project-goal"
              className="block text-sm font-medium text-foreground"
            >
              Goal (optional)
            </label>
            <select
              id="project-goal"
              name="goal_id"
              value={goalId}
              onChange={(event) => handleGoalChange(event.target.value)}
              disabled={isSaving}
              aria-invalid={fieldErrors.goal_id ? true : undefined}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            >
              <option value="">None</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.status === "archived" ? " (Archived)" : ""}
                </option>
              ))}
            </select>
            {fieldErrors.goal_id ? (
              <p className="text-xs text-destructive">{fieldErrors.goal_id}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="project-life-area"
              className="block text-sm font-medium text-foreground"
            >
              Life area (optional)
            </label>
            <select
              id="project-life-area"
              name="life_area_id"
              value={lifeAreaId}
              onChange={(event) => setLifeAreaId(event.target.value)}
              disabled={isSaving}
              aria-invalid={fieldErrors.life_area_id ? true : undefined}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            >
              <option value="">None</option>
              {lifeAreas.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.name}
                </option>
              ))}
            </select>
            {fieldErrors.life_area_id ? (
              <p className="text-xs text-destructive">
                {fieldErrors.life_area_id}
              </p>
            ) : null}
          </div>
        </div>

        {submitError ? (
          <div
            role="alert"
            className={cn(
              "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm",
              submitError.kind === "offline"
                ? "border-border bg-secondary/70 text-foreground"
                : "border-destructive/30 bg-destructive/10 text-foreground",
            )}
          >
            {submitError.kind === "offline" ? (
              <WifiOff
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
            )}
            <p>{submitError.message}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === "edit" && initialProject && onRequestDelete ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  onClose();
                  onRequestDelete(initialProject);
                }}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Project</span>
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>
                  {mode === "edit" ? "Save Changes" : "Create Project"}
                </span>
              )}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
