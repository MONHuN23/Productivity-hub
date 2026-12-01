"use client";

import { useRef, useState } from "react";
import { AlertCircle, Loader2, Trash2, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import type { TaskStatus } from "@/lib/domain/goal-progress";
import {
  normalizeTaskRecord,
  type GoalOption,
  type ProjectOption,
  type TaskRecord,
} from "@/lib/projects/project-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  mapTaskError,
  resolveTaskCompletedAt,
  TASK_MILESTONE_LABEL_MAX,
  TASK_TITLE_MAX,
  taskSchema,
  type TaskPriority,
} from "@/lib/validation/tasks";

interface TaskModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly goals: readonly GoalOption[];
  readonly projects: readonly ProjectOption[];
  readonly initialTask?: TaskRecord | null;
  readonly defaultProjectId?: string | null;
  readonly defaultGoalId?: string | null;
  readonly defaultMilestoneLabel?: string | null;
  readonly defaultDueDate?: string | null;
  readonly milestoneSuggestions?: readonly string[];
  readonly onSaved: (task: TaskRecord, mode: "create" | "edit") => void;
  readonly onRequestDelete?: (task: TaskRecord) => void;
}

type FieldErrors = {
  title?: string;
  status?: string;
  priority?: string;
  due_date?: string;
  goal_id?: string;
  project_id?: string;
  milestone_label?: string;
};

type SubmitError = {
  kind: "error" | "offline";
  message: string;
} | null;

const STATUS_OPTIONS: readonly {
  readonly value: TaskStatus;
  readonly label: string;
}[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "archived", label: "Archived" },
];

const PRIORITY_OPTIONS: readonly {
  readonly value: TaskPriority;
  readonly label: string;
}[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const TASK_SELECT_COLUMNS =
  "id, title, status, priority, due_date, completed_at, goal_id, project_id, milestone_label, created_at, updated_at";

export function TaskModal({
  open,
  onClose,
  mode,
  goals,
  projects,
  initialTask,
  defaultProjectId = null,
  defaultGoalId = null,
  defaultMilestoneLabel = null,
  defaultDueDate = null,
  milestoneSuggestions = [],
  onSaved,
  onRequestDelete,
}: TaskModalProps) {
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(() =>
    mode === "edit" && initialTask ? initialTask.title : "",
  );
  const [status, setStatus] = useState<TaskStatus>(() =>
    mode === "edit" && initialTask ? initialTask.status : "todo",
  );
  const [priority, setPriority] = useState<TaskPriority>(() =>
    mode === "edit" && initialTask ? initialTask.priority : "medium",
  );
  const [dueDate, setDueDate] = useState(() =>
    mode === "edit" && initialTask
      ? (initialTask.due_date ?? "")
      : (defaultDueDate ?? ""),
  );
  const [goalId, setGoalId] = useState(() => {
    if (mode === "edit" && initialTask) return initialTask.goal_id ?? "";
    if (defaultGoalId && goals.some((goal) => goal.id === defaultGoalId)) {
      return defaultGoalId;
    }
    return "";
  });
  const [projectId, setProjectId] = useState(() => {
    if (mode === "edit" && initialTask) return initialTask.project_id ?? "";
    if (
      defaultProjectId &&
      projects.some((project) => project.id === defaultProjectId)
    ) {
      return defaultProjectId;
    }
    return "";
  });
  const [milestoneLabel, setMilestoneLabel] = useState(() => {
    if (mode === "edit" && initialTask) return initialTask.milestone_label ?? "";
    return defaultMilestoneLabel ?? "";
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = taskSchema.safeParse({
      title,
      status,
      priority,
      due_date: dueDate.trim() === "" ? null : dueDate.trim(),
      goal_id: goalId.trim() === "" ? null : goalId.trim(),
      project_id: projectId.trim() === "" ? null : projectId.trim(),
      milestone_label:
        milestoneLabel.trim() === "" ? null : milestoneLabel.trim(),
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "title" && !nextErrors.title)
          nextErrors.title = issue.message;
        if (key === "status" && !nextErrors.status)
          nextErrors.status = issue.message;
        if (key === "priority" && !nextErrors.priority)
          nextErrors.priority = issue.message;
        if (key === "due_date" && !nextErrors.due_date)
          nextErrors.due_date = issue.message;
        if (key === "goal_id" && !nextErrors.goal_id)
          nextErrors.goal_id = issue.message;
        if (key === "project_id" && !nextErrors.project_id)
          nextErrors.project_id = issue.message;
        if (key === "milestone_label" && !nextErrors.milestone_label) {
          nextErrors.milestone_label = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSubmitError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save this task.",
      });
      return;
    }

    const completedAt = resolveTaskCompletedAt(
      parsed.data.status,
      mode === "edit" ? initialTask?.completed_at : null,
    );

    setIsSaving(true);
    try {
      const supabase = createBrowserSupabaseClient();

      if (mode === "edit" && initialTask) {
        const { data, error } = await supabase
          .from("tasks")
          .update({
            title: parsed.data.title,
            status: parsed.data.status,
            priority: parsed.data.priority,
            due_date: parsed.data.due_date,
            completed_at: completedAt,
            goal_id: parsed.data.goal_id,
            project_id: parsed.data.project_id,
            milestone_label: parsed.data.milestone_label,
          })
          .eq("id", initialTask.id)
          .select(TASK_SELECT_COLUMNS)
          .single();

        if (error || !data) {
          const online =
            typeof navigator === "undefined" ? true : navigator.onLine;
          setSubmitError(mapTaskError(error, "update", online));
          setIsSaving(false);
          return;
        }

        onSaved(normalizeTaskRecord(data), "edit");
        onClose();
        return;
      }

      const { data, error } = await supabase
        .from("tasks")
        .insert({
          title: parsed.data.title,
          status: parsed.data.status,
          priority: parsed.data.priority,
          due_date: parsed.data.due_date,
          completed_at: completedAt,
          goal_id: parsed.data.goal_id,
          project_id: parsed.data.project_id,
          milestone_label: parsed.data.milestone_label,
        })
        .select(TASK_SELECT_COLUMNS)
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setSubmitError(mapTaskError(error, "create", online));
        setIsSaving(false);
        return;
      }

      onSaved(normalizeTaskRecord(data), "create");
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setSubmitError(
        mapTaskError(error, mode === "edit" ? "update" : "create", online),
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
      title={mode === "edit" ? "Edit Task" : "New Task"}
      titleId="task-modal-title"
      description={
        mode === "edit"
          ? "Update task details, due date, milestone label, or links."
          : "Add a standalone task or connect it to a goal or project."
      }
      descriptionId="task-modal-desc"
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="task-title"
            className="block text-sm font-medium text-foreground"
          >
            Title
          </label>
          <input
            ref={titleInputRef}
            id="task-title"
            name="title"
            type="text"
            maxLength={TASK_TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={isSaving}
            placeholder="For example, Outline Q3 launch checklist"
            aria-invalid={fieldErrors.title ? true : undefined}
            aria-describedby={
              fieldErrors.title ? "task-title-error" : undefined
            }
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
          />
          {fieldErrors.title ? (
            <p id="task-title-error" className="text-xs text-destructive">
              {fieldErrors.title}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="task-status"
              className="block text-sm font-medium text-foreground"
            >
              Status
            </label>
            <select
              id="task-status"
              name="status"
              value={status}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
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
              htmlFor="task-priority"
              className="block text-sm font-medium text-foreground"
            >
              Priority
            </label>
            <select
              id="task-priority"
              name="priority"
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value as TaskPriority)
              }
              disabled={isSaving}
              aria-invalid={fieldErrors.priority ? true : undefined}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            >
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {fieldErrors.priority ? (
              <p className="text-xs text-destructive">{fieldErrors.priority}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-due-date"
              className="block text-sm font-medium text-foreground"
            >
              Due date
            </label>
            <input
              id="task-due-date"
              name="due_date"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              disabled={isSaving}
              aria-invalid={fieldErrors.due_date ? true : undefined}
              aria-describedby={
                fieldErrors.due_date ? "task-due-date-error" : undefined
              }
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            />
            {fieldErrors.due_date ? (
              <p id="task-due-date-error" className="text-xs text-destructive">
                {fieldErrors.due_date}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="task-project"
              className="block text-sm font-medium text-foreground"
            >
              Project (optional)
            </label>
            <select
              id="task-project"
              name="project_id"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              disabled={isSaving}
              aria-invalid={fieldErrors.project_id ? true : undefined}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
            >
              <option value="">None (Standalone)</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                  {project.status === "archived" ? " (Archived)" : ""}
                </option>
              ))}
            </select>
            {fieldErrors.project_id ? (
              <p className="text-xs text-destructive">
                {fieldErrors.project_id}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-goal"
              className="block text-sm font-medium text-foreground"
            >
              Goal (optional)
            </label>
            <select
              id="task-goal"
              name="goal_id"
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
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
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="task-milestone"
            className="block text-sm font-medium text-foreground"
          >
            Milestone label (optional)
          </label>
          <input
            id="task-milestone"
            name="milestone_label"
            type="text"
            list={
              milestoneSuggestions.length > 0
                ? "task-milestone-suggestions"
                : undefined
            }
            maxLength={TASK_MILESTONE_LABEL_MAX}
            value={milestoneLabel}
            onChange={(event) => setMilestoneLabel(event.target.value)}
            disabled={isSaving}
            placeholder="For example, Phase 1: Research"
            aria-invalid={fieldErrors.milestone_label ? true : undefined}
            aria-describedby="task-milestone-hint"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60"
          />
          {milestoneSuggestions.length > 0 ? (
            <datalist id="task-milestone-suggestions">
              {milestoneSuggestions.map((label) => (
                <option key={label} value={label} />
              ))}
            </datalist>
          ) : null}
          <p id="task-milestone-hint" className="text-xs text-muted-foreground">
            {projectId
              ? "Tasks with the same milestone label are grouped together inside the project hub."
              : "Link a project to group tasks under this milestone in the project hub."}
          </p>
          {fieldErrors.milestone_label ? (
            <p className="text-xs text-destructive">
              {fieldErrors.milestone_label}
            </p>
          ) : null}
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
            {mode === "edit" && initialTask && onRequestDelete ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  onClose();
                  onRequestDelete(initialTask);
                }}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Task</span>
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
                <span>{mode === "edit" ? "Save Changes" : "Create Task"}</span>
              )}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
