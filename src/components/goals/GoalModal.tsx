"use client";

import { useRef, useState } from "react";
import { AlertCircle, Loader2, Trash2, WifiOff } from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import {
  normalizeGoalRecord,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  GOAL_STATUSES,
  GOAL_TITLE_MAX,
  goalSchema,
  mapGoalError,
  type GoalProgressMode,
  type GoalStatus,
} from "@/lib/validation/goals";

interface GoalModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly lifeAreas: readonly LifeAreaRecord[];
  readonly defaultLifeAreaId?: string | null;
  readonly initialGoal?: GoalRecord | null;
  readonly currentAutoPercent?: number;
  readonly onSaved: (goal: GoalRecord, mode: "create" | "edit") => void;
  readonly onRequestDelete?: (goal: GoalRecord) => void;
}

type FieldErrors = {
  title?: string;
  life_area_id?: string;
  status?: string;
  target_date?: string;
  progress_mode?: string;
  manual_progress?: string;
};

type SubmitError = {
  kind: "error" | "offline";
  message: string;
} | null;

const STATUS_OPTIONS: readonly {
  readonly value: GoalStatus;
  readonly label: string;
}[] = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export function GoalModal({
  open,
  onClose,
  mode,
  lifeAreas,
  defaultLifeAreaId,
  initialGoal,
  currentAutoPercent = 0,
  onSaved,
  onRequestDelete,
}: GoalModalProps) {
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(() =>
    mode === "edit" && initialGoal ? initialGoal.title : "",
  );
  const [lifeAreaId, setLifeAreaId] = useState(() => {
    if (mode === "edit" && initialGoal) return initialGoal.life_area_id;
    if (
      defaultLifeAreaId &&
      lifeAreas.some((area) => area.id === defaultLifeAreaId)
    ) {
      return defaultLifeAreaId;
    }
    return lifeAreas[0]?.id ?? "";
  });
  const [status, setStatus] = useState<GoalStatus>(() =>
    mode === "edit" && initialGoal ? initialGoal.status : "active",
  );
  const [targetDate, setTargetDate] = useState(() =>
    mode === "edit" && initialGoal ? (initialGoal.target_date ?? "") : "",
  );
  const [progressMode, setProgressMode] = useState<GoalProgressMode>(() =>
    mode === "edit" && initialGoal ? initialGoal.progress_mode : "auto",
  );
  const [manualProgress, setManualProgress] = useState<number>(() =>
    mode === "edit" && initialGoal
      ? (initialGoal.manual_progress ?? currentAutoPercent)
      : 0,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = goalSchema.safeParse({
      title,
      life_area_id: lifeAreaId,
      status,
      target_date: targetDate.trim() === "" ? null : targetDate.trim(),
      progress_mode: progressMode,
      manual_progress:
        progressMode === "manual"
          ? manualProgress
          : (initialGoal?.manual_progress ?? null),
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "title" && !nextErrors.title)
          nextErrors.title = issue.message;
        if (key === "life_area_id" && !nextErrors.life_area_id) {
          nextErrors.life_area_id = issue.message;
        }
        if (key === "status" && !nextErrors.status)
          nextErrors.status = issue.message;
        if (key === "target_date" && !nextErrors.target_date) {
          nextErrors.target_date = issue.message;
        }
        if (key === "progress_mode" && !nextErrors.progress_mode) {
          nextErrors.progress_mode = issue.message;
        }
        if (key === "manual_progress" && !nextErrors.manual_progress) {
          nextErrors.manual_progress = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSubmitError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save this goal.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createBrowserSupabaseClient();

      if (mode === "edit" && initialGoal) {
        const { data, error } = await supabase
          .from("goals")
          .update({
            title: parsed.data.title,
            life_area_id: parsed.data.life_area_id,
            status: parsed.data.status,
            target_date: parsed.data.target_date,
            progress_mode: parsed.data.progress_mode,
            manual_progress: parsed.data.manual_progress,
          })
          .eq("id", initialGoal.id)
          .select(
            "id, life_area_id, title, status, target_date, progress_mode, manual_progress, created_at, updated_at",
          )
          .single();

        if (error || !data) {
          const online =
            typeof navigator === "undefined" ? true : navigator.onLine;
          setSubmitError(mapGoalError(error, "update", online));
          setIsSaving(false);
          return;
        }

        onSaved(normalizeGoalRecord(data), "edit");
        onClose();
        return;
      }

      const { data, error } = await supabase
        .from("goals")
        .insert({
          title: parsed.data.title,
          life_area_id: parsed.data.life_area_id,
          status: parsed.data.status,
          target_date: parsed.data.target_date,
          progress_mode: parsed.data.progress_mode,
          manual_progress: parsed.data.manual_progress,
        })
        .select(
          "id, life_area_id, title, status, target_date, progress_mode, manual_progress, created_at, updated_at",
        )
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        setSubmitError(mapGoalError(error, "create", online));
        setIsSaving(false);
        return;
      }

      onSaved(normalizeGoalRecord(data), "create");
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setSubmitError(
        mapGoalError(error, mode === "edit" ? "update" : "create", online),
      );
      setIsSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isSaving}
      title={mode === "edit" ? "Edit Goal" : "New Goal"}
      titleId="goal-modal-title"
      description="Define a clear outcome and choose automatic or manual progress tracking."
      descriptionId="goal-modal-desc"
      initialFocusRef={titleInputRef}
      maxWidthClassName="max-w-xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="goal-title"
              className="text-sm font-medium text-foreground"
            >
              Goal title
            </label>
            <span className="text-xs text-muted-foreground">
              {title.trim().length}/{GOAL_TITLE_MAX}
            </span>
          </div>
          <input
            ref={titleInputRef}
            id="goal-title"
            name="title"
            type="text"
            maxLength={GOAL_TITLE_MAX}
            value={title}
            disabled={isSaving}
            onChange={(event) => {
              setTitle(event.target.value);
              if (fieldErrors.title) {
                setFieldErrors((prev) => ({ ...prev, title: undefined }));
              }
            }}
            placeholder="e.g., Run a half-marathon under 2 hours"
            aria-invalid={Boolean(fieldErrors.title)}
            aria-describedby={fieldErrors.title ? "goal-title-error" : undefined}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.title ? (
            <p id="goal-title-error" className="text-xs text-destructive">
              {fieldErrors.title}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="goal-life-area"
              className="block text-sm font-medium text-foreground"
            >
              Life area
            </label>
            <select
              id="goal-life-area"
              name="life_area_id"
              value={lifeAreaId}
              disabled={isSaving || lifeAreas.length === 0}
              onChange={(event) => {
                setLifeAreaId(event.target.value);
                if (fieldErrors.life_area_id) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    life_area_id: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.life_area_id)}
              aria-describedby={
                fieldErrors.life_area_id ? "goal-life-area-error" : undefined
              }
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {lifeAreas.length === 0 ? (
                <option value="">No life areas available</option>
              ) : (
                lifeAreas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))
              )}
            </select>
            {fieldErrors.life_area_id ? (
              <p id="goal-life-area-error" className="text-xs text-destructive">
                {fieldErrors.life_area_id}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="goal-target-date"
                className="text-sm font-medium text-foreground"
              >
                Target date
              </label>
              {targetDate !== "" ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setTargetDate("");
                    if (fieldErrors.target_date) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        target_date: undefined,
                      }));
                    }
                  }}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Clear
                </button>
              ) : (
                <span className="text-xs text-muted-foreground">Optional</span>
              )}
            </div>
            <input
              id="goal-target-date"
              name="target_date"
              type="date"
              value={targetDate}
              disabled={isSaving}
              onChange={(event) => {
                setTargetDate(event.target.value);
                if (fieldErrors.target_date) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    target_date: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.target_date)}
              aria-describedby={
                fieldErrors.target_date ? "goal-target-date-error" : undefined
              }
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            />
            {fieldErrors.target_date ? (
              <p id="goal-target-date-error" className="text-xs text-destructive">
                {fieldErrors.target_date}
              </p>
            ) : null}
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">Status</legend>
          <div className="grid grid-cols-3 gap-2.5">
            {STATUS_OPTIONS.map((option) => {
              const selected = status === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                    selected
                      ? "border-primary bg-accent text-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    isSaving && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="status"
                    value={option.value}
                    checked={selected}
                    disabled={isSaving}
                    onChange={() => {
                      if (GOAL_STATUSES.includes(option.value)) {
                        setStatus(option.value);
                      }
                    }}
                    className="accent-primary"
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
          {fieldErrors.status ? (
            <p className="text-xs text-destructive">{fieldErrors.status}</p>
          ) : null}
        </fieldset>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-foreground">
            Progress tracking
          </legend>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                {
                  value: "auto",
                  label: "Automatic",
                  detail: `Calculated from linked tasks & projects (${currentAutoPercent}%)`,
                },
                {
                  value: "manual",
                  label: "Manual",
                  detail: "Set your own completion percentage",
                },
              ] as const
            ).map((option) => {
              const selected = progressMode === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-sm transition-colors",
                    selected
                      ? "border-primary bg-accent/70 text-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent/40",
                    isSaving && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="progress_mode"
                    value={option.value}
                    checked={selected}
                    disabled={isSaving}
                    onChange={() => setProgressMode(option.value)}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {option.detail}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          {progressMode === "manual" ? (
            <div className="space-y-2 rounded-lg border border-border bg-secondary/40 px-4 py-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="goal-manual-progress-range"
                  className="text-xs font-medium text-foreground"
                >
                  Manual completion
                </label>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="goal-manual-progress-number" className="sr-only">
                    Manual completion percentage
                  </label>
                  <input
                    id="goal-manual-progress-number"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={manualProgress}
                    disabled={isSaving}
                    onChange={(event) => {
                      const raw = Number(event.target.value);
                      if (Number.isFinite(raw)) {
                        setManualProgress(
                          Math.min(100, Math.max(0, Math.round(raw))),
                        );
                      }
                    }}
                    className="w-16 rounded-md border border-input bg-background px-2 py-1 text-right text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  <span className="text-xs font-medium text-muted-foreground">
                    %
                  </span>
                </div>
              </div>
              <input
                id="goal-manual-progress-range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={manualProgress}
                disabled={isSaving}
                onChange={(event) =>
                  setManualProgress(Number(event.target.value))
                }
                aria-valuetext={`${manualProgress}%`}
                className="w-full cursor-pointer accent-primary"
              />
              {fieldErrors.manual_progress ? (
                <p className="text-xs text-destructive">
                  {fieldErrors.manual_progress}
                </p>
              ) : null}
            </div>
          ) : null}
        </fieldset>

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          {mode === "edit" && initialGoal && onRequestDelete ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                onClose();
                onRequestDelete(initialGoal);
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Goal</span>
            </button>
          ) : (
            <div />
          )}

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
              disabled={isSaving || lifeAreas.length === 0}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>{mode === "edit" ? "Save Changes" : "Create Goal"}</span>
              )}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
