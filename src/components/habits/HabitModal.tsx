"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CalendarDays,
  Loader2,
  Repeat,
  Trash2,
  WifiOff,
} from "lucide-react";

import { ModalDialog } from "@/components/ui/ModalDialog";
import {
  getOrderedWeekdays,
  type Weekday,
  type WeekStartsOn,
} from "@/lib/domain/dates";
import {
  normalizeHabitRecord,
  type GoalOption,
  type HabitRecord,
} from "@/lib/habits/habit-metrics";
import { syncHabitGoalLinks } from "@/lib/habits/sync-helpers";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  HABIT_TITLE_MAX,
  habitSchema,
  mapHabitError,
  WEEKDAY_LABELS,
  type HabitScheduleType,
} from "@/lib/validation/habits";
import type { MappedCrudError } from "@/lib/validation/life-areas";

interface HabitModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly initialHabit?: HabitRecord | null;
  readonly initialLinkedGoalIds?: readonly string[];
  readonly defaultGoalId?: string | null;
  readonly goals: readonly GoalOption[];
  readonly weekStartsOn: WeekStartsOn;
  readonly onSaved: (params: {
    readonly habit: HabitRecord;
    readonly goalIds: readonly string[];
    readonly mode: "create" | "edit";
    readonly warning?: MappedCrudError;
  }) => void;
  readonly onPartialSync?: (
    habit: HabitRecord,
    reconciledGoalIds: readonly string[],
  ) => void;
  readonly onRequestToggleArchive?: (habit: HabitRecord) => void;
  readonly onRequestDelete?: (habit: HabitRecord) => void;
}

type FieldErrors = {
  title?: string;
  schedule_type?: string;
  days_of_week?: string;
  target_per_week?: string;
  goal_ids?: string;
};

type SubmitError = {
  kind: "error" | "offline";
  message: string;
} | null;

const WEEKDAY_PRESETS: readonly {
  readonly label: string;
  readonly days: readonly Weekday[];
}[] = [
  { label: "Every day", days: [0, 1, 2, 3, 4, 5, 6] },
  { label: "Weekdays", days: [1, 2, 3, 4, 5] },
  { label: "Weekends", days: [0, 6] },
];

const WEEKLY_TARGET_VALUES = [1, 2, 3, 4, 5, 6, 7] as const;

const GOAL_STATUS_ORDER = {
  active: 0,
  completed: 1,
  archived: 2,
} as const;

export function HabitModal({
  open,
  onClose,
  mode,
  initialHabit,
  initialLinkedGoalIds = [],
  defaultGoalId = null,
  goals,
  weekStartsOn,
  onSaved,
  onPartialSync,
  onRequestToggleArchive,
  onRequestDelete,
}: HabitModalProps) {
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(() =>
    mode === "edit" && initialHabit ? initialHabit.title : "",
  );
  const [scheduleType, setScheduleType] = useState<HabitScheduleType>(() =>
    mode === "edit" && initialHabit ? initialHabit.schedule_type : "fixed_days",
  );
  const [daysOfWeek, setDaysOfWeek] = useState<Weekday[]>(() => {
    if (
      mode === "edit" &&
      initialHabit &&
      initialHabit.days_of_week &&
      initialHabit.days_of_week.length > 0
    ) {
      return [...initialHabit.days_of_week];
    }
    return [1, 2, 3, 4, 5];
  });
  const [targetPerWeek, setTargetPerWeek] = useState<number>(() => {
    if (
      mode === "edit" &&
      initialHabit &&
      initialHabit.target_per_week !== null
    ) {
      return initialHabit.target_per_week;
    }
    return 3;
  });
  const [committedGoalIds, setCommittedGoalIds] = useState<string[]>(() =>
    mode === "edit" ? [...initialLinkedGoalIds] : [],
  );
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>(() => {
    if (mode === "edit") return [...initialLinkedGoalIds];
    if (defaultGoalId && goals.some((g) => g.id === defaultGoalId)) {
      return [defaultGoalId];
    }
    return [];
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError>(null);
  const [isSaving, setIsSaving] = useState(false);

  const orderedWeekdays = useMemo(
    () => getOrderedWeekdays(weekStartsOn),
    [weekStartsOn],
  );

  // Group goals by Life Area, keeping active goals first within each area.
  const groupedGoals = useMemo(() => {
    const groups = new Map<
      string,
      {
        readonly lifeAreaId: string;
        readonly name: string;
        readonly color: string | null;
        readonly sortOrder: number;
        readonly goals: GoalOption[];
      }
    >();

    for (const goal of goals) {
      const existing = groups.get(goal.life_area_id);
      if (existing) {
        existing.goals.push(goal);
      } else {
        groups.set(goal.life_area_id, {
          lifeAreaId: goal.life_area_id,
          name: goal.life_area_name,
          color: goal.life_area_color,
          sortOrder: goal.life_area_sort_order,
          goals: [goal],
        });
      }
    }

    return Array.from(groups.values())
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name);
      })
      .map((group) => ({
        ...group,
        goals: [...group.goals].sort((a, b) => {
          const statusDiff =
            GOAL_STATUS_ORDER[a.status] - GOAL_STATUS_ORDER[b.status];
          if (statusDiff !== 0) return statusDiff;
          return a.title.localeCompare(b.title);
        }),
      }));
  }, [goals]);

  function toggleWeekday(day: Weekday) {
    setDaysOfWeek((prev) => {
      if (prev.includes(day)) {
        return prev.filter((item) => item !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
    setFieldErrors((prev) =>
      prev.days_of_week ? { ...prev, days_of_week: undefined } : prev,
    );
  }

  function applyPreset(days: readonly Weekday[]) {
    setDaysOfWeek([...days]);
    setFieldErrors((prev) =>
      prev.days_of_week ? { ...prev, days_of_week: undefined } : prev,
    );
  }

  function toggleGoalSelection(goalId: string) {
    setSelectedGoalIds((prev) =>
      prev.includes(goalId)
        ? prev.filter((id) => id !== goalId)
        : [...prev, goalId],
    );
    setFieldErrors((prev) =>
      prev.goal_ids ? { ...prev, goal_ids: undefined } : prev,
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const payload =
      scheduleType === "fixed_days"
        ? {
            title,
            schedule_type: "fixed_days" as const,
            days_of_week: daysOfWeek,
            target_per_week: null,
            goal_ids: selectedGoalIds,
          }
        : {
            title,
            schedule_type: "weekly_target" as const,
            days_of_week: null,
            target_per_week: targetPerWeek,
            goal_ids: selectedGoalIds,
          };

    const parsed = habitSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "title" && !nextErrors.title) {
          nextErrors.title = issue.message;
        } else if (key === "schedule_type" && !nextErrors.schedule_type) {
          nextErrors.schedule_type = issue.message;
        } else if (key === "days_of_week" && !nextErrors.days_of_week) {
          nextErrors.days_of_week = issue.message;
        } else if (key === "target_per_week" && !nextErrors.target_per_week) {
          nextErrors.target_per_week = issue.message;
        } else if (key === "goal_ids" && !nextErrors.goal_ids) {
          nextErrors.goal_ids = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSubmitError({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save this habit.",
      });
      return;
    }

    const validated = parsed.data;
    setIsSaving(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const online = () =>
        typeof navigator === "undefined" ? true : navigator.onLine;

      if (mode === "create") {
        const { data, error } = await supabase
          .from("habits")
          .insert({
            title: validated.title,
            schedule_type: validated.schedule_type,
            days_of_week: validated.days_of_week,
            target_per_week: validated.target_per_week,
          })
          .select(
            "id, title, schedule_type, days_of_week, target_per_week, archived_at, created_at, updated_at",
          )
          .single();

        if (error || !data) {
          setSubmitError(mapHabitError(error, "create", online()));
          setIsSaving(false);
          return;
        }

        const createdHabit = normalizeHabitRecord(data);

        if (validated.goal_ids.length === 0) {
          onSaved({ habit: createdHabit, goalIds: [], mode: "create" });
          onClose();
          return;
        }

        const syncResult = await syncHabitGoalLinks({
          previousGoalIds: [],
          nextGoalIds: validated.goal_ids,
          context: "create",
          isOnline: online(),
          adapter: {
            insertGoalIds: async (ids) => {
              const { error: insertError } = await supabase
                .from("habit_goals")
                .insert(
                  ids.map((goalId) => ({
                    habit_id: createdHabit.id,
                    goal_id: goalId,
                  })),
                );
              return { error: insertError };
            },
            deleteGoalIds: async () => ({ error: null }),
          },
        });

        if (!syncResult.ok) {
          // Close the create modal and surface the newly created habit with its
          // actual saved links (empty) plus a recovery banner so the user never
          // accidentally creates a duplicate habit.
          onSaved({
            habit: createdHabit,
            goalIds: syncResult.reconciledGoalIds,
            mode: "create",
            warning: syncResult.mappedError,
          });
          onClose();
          return;
        }

        onSaved({
          habit: createdHabit,
          goalIds: syncResult.goalIds,
          mode: "create",
        });
        onClose();
        return;
      }

      if (!initialHabit) {
        setSubmitError({
          kind: "error",
          message: "Habit details are missing. Close this dialog and try again.",
        });
        setIsSaving(false);
        return;
      }

      const { data, error } = await supabase
        .from("habits")
        .update({
          title: validated.title,
          schedule_type: validated.schedule_type,
          days_of_week: validated.days_of_week,
          target_per_week: validated.target_per_week,
        })
        .eq("id", initialHabit.id)
        .select(
          "id, title, schedule_type, days_of_week, target_per_week, archived_at, created_at, updated_at",
        )
        .single();

      if (error || !data) {
        setSubmitError(mapHabitError(error, "update", online()));
        setIsSaving(false);
        return;
      }

      const updatedHabit = normalizeHabitRecord(data);

      const syncResult = await syncHabitGoalLinks({
        previousGoalIds: committedGoalIds,
        nextGoalIds: validated.goal_ids,
        context: "update",
        isOnline: online(),
        adapter: {
          insertGoalIds: async (ids) => {
            const { error: insertError } = await supabase
              .from("habit_goals")
              .insert(
                ids.map((goalId) => ({
                  habit_id: updatedHabit.id,
                  goal_id: goalId,
                })),
              );
            return { error: insertError };
          },
          deleteGoalIds: async (ids) => {
            const { error: deleteError } = await supabase
              .from("habit_goals")
              .delete()
              .eq("habit_id", updatedHabit.id)
              .in("goal_id", [...ids]);
            return { error: deleteError };
          },
        },
      });

      if (!syncResult.ok) {
        // Reconcile both the modal baseline and workspace state to DB truth so
        // retrying Save only attempts the remaining failed link diff.
        setCommittedGoalIds([...syncResult.reconciledGoalIds]);
        onPartialSync?.(updatedHabit, syncResult.reconciledGoalIds);
        setSubmitError(syncResult.mappedError);
        setIsSaving(false);
        return;
      }

      onSaved({
        habit: updatedHabit,
        goalIds: syncResult.goalIds,
        mode: "edit",
      });
      onClose();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setSubmitError(
        mapHabitError(error, mode === "create" ? "create" : "update", online),
      );
      setIsSaving(false);
    }
  }

  const isArchived = Boolean(initialHabit?.archived_at);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={isSaving}
      initialFocusRef={titleInputRef}
      title={mode === "create" ? "New Habit" : "Edit Habit"}
      titleId="habit-modal-title"
      description={
        mode === "create"
          ? "Set a steady schedule and link this habit to one or more goals."
          : "Update this habit's title, schedule, or linked goals."
      }
      descriptionId="habit-modal-description"
      maxWidthClassName="max-w-xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
          {/* Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="habit-title"
              className="block text-sm font-medium text-foreground"
            >
              Habit title
            </label>
            <input
              ref={titleInputRef}
              id="habit-title"
              type="text"
              value={title}
              maxLength={HABIT_TITLE_MAX}
              onChange={(event) => {
                setTitle(event.target.value);
                if (fieldErrors.title) {
                  setFieldErrors((prev) => ({ ...prev, title: undefined }));
                }
              }}
              placeholder="e.g. Morning walk, Read 20 pages, Strength training"
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={
                fieldErrors.title ? "habit-title-error" : undefined
              }
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            />
            {fieldErrors.title ? (
              <p
                id="habit-title-error"
                role="alert"
                className="text-xs text-destructive"
              >
                {fieldErrors.title}
              </p>
            ) : null}
          </div>

          {/* Schedule Type */}
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-foreground">
              Schedule
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={scheduleType === "fixed_days"}
                onClick={() => {
                  setScheduleType("fixed_days");
                  setFieldErrors((prev) => ({
                    ...prev,
                    target_per_week: undefined,
                    schedule_type: undefined,
                  }));
                }}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  scheduleType === "fixed_days"
                    ? "border-primary bg-secondary text-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <CalendarDays
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium">Fixed days</span>
                  <span className="block text-xs text-muted-foreground">
                    Specific days each week
                  </span>
                </span>
              </button>

              <button
                type="button"
                aria-pressed={scheduleType === "weekly_target"}
                onClick={() => {
                  setScheduleType("weekly_target");
                  setFieldErrors((prev) => ({
                    ...prev,
                    days_of_week: undefined,
                    schedule_type: undefined,
                  }));
                }}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  scheduleType === "weekly_target"
                    ? "border-primary bg-secondary text-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <Repeat
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium">
                    Weekly target
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Flexible 1–7 times per week
                  </span>
                </span>
              </button>
            </div>

            {scheduleType === "fixed_days" ? (
              <div className="space-y-3 rounded-lg border border-border bg-background/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Select days of the week
                  </span>
                  <div className="flex items-center gap-1.5">
                    {WEEKDAY_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyPreset(preset.days)}
                        className="rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Scheduled days of the week"
                  aria-describedby={
                    fieldErrors.days_of_week
                      ? "habit-days-error"
                      : undefined
                  }
                  className="grid grid-cols-7 gap-1.5"
                >
                  {orderedWeekdays.map((day) => {
                    const checked = daysOfWeek.includes(day);
                    const label = WEEKDAY_LABELS[day];
                    const checkboxId = `habit-day-${day}`;
                    return (
                      <label
                        key={day}
                        htmlFor={checkboxId}
                        className={cn(
                          "flex cursor-pointer flex-col items-center justify-center rounded-md border py-2 text-xs font-medium transition-colors focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ring",
                          checked
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:bg-accent",
                        )}
                      >
                        <input
                          id={checkboxId}
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleWeekday(day)}
                          aria-label={label.full}
                          className="sr-only"
                        />
                        <span>{label.short}</span>
                      </label>
                    );
                  })}
                </div>

                {fieldErrors.days_of_week ? (
                  <p
                    id="habit-days-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {fieldErrors.days_of_week}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-border bg-background/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Times per week
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {targetPerWeek}{" "}
                    {targetPerWeek === 1 ? "day" : "days"} / week
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Weekly target days per week"
                  aria-describedby={
                    fieldErrors.target_per_week
                      ? "habit-target-error"
                      : undefined
                  }
                  className="grid grid-cols-7 gap-1.5"
                >
                  {WEEKLY_TARGET_VALUES.map((value) => {
                    const selected = targetPerWeek === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${value} ${value === 1 ? "time" : "times"} per week`}
                        onClick={() => {
                          setTargetPerWeek(value);
                          setFieldErrors((prev) =>
                            prev.target_per_week
                              ? { ...prev, target_per_week: undefined }
                              : prev,
                          );
                        }}
                        className={cn(
                          "rounded-md border py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:bg-accent",
                        )}
                      >
                        {value}
                      </button>
                    );
                  })}
                </div>

                {fieldErrors.target_per_week ? (
                  <p
                    id="habit-target-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {fieldErrors.target_per_week}
                  </p>
                ) : null}
              </div>
            )}
          </fieldset>

          {/* Multi-Goal Linking */}
          <fieldset className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <legend className="text-sm font-medium text-foreground">
                Linked goals
              </legend>
              <span className="text-xs text-muted-foreground">
                {selectedGoalIds.length}{" "}
                {selectedGoalIds.length === 1 ? "goal" : "goals"} linked
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Connect this habit to one or more goals to surface its 7-day
              consistency on your Goals page.
            </p>

            {groupedGoals.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-background/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                You don&apos;t have any goals yet. You can save this habit now
                and link it later, or{" "}
                <Link
                  href="/goals"
                  onClick={onClose}
                  className="font-medium text-foreground underline underline-offset-2 hover:opacity-80"
                >
                  create a goal on the Goals page
                </Link>
                .
              </div>
            ) : (
              <div
                aria-describedby={
                  fieldErrors.goal_ids ? "habit-goals-error" : undefined
                }
                className="max-h-52 space-y-3 overflow-y-auto rounded-lg border border-border bg-background/60 p-3"
              >
                {groupedGoals.map((group) => (
                  <div key={group.lifeAreaId} className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-border"
                        style={{
                          backgroundColor: group.color ?? "var(--muted)",
                        }}
                        aria-hidden="true"
                      />
                      <span>{group.name}</span>
                    </div>
                    <div className="space-y-1 pl-4">
                      {group.goals.map((goal) => {
                        const checked = selectedGoalIds.includes(goal.id);
                        const checkboxId = `habit-goal-${goal.id}`;
                        return (
                          <label
                            key={goal.id}
                            htmlFor={checkboxId}
                            className={cn(
                              "flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors",
                              checked
                                ? "border-primary/40 bg-secondary text-foreground"
                                : "border-transparent hover:bg-accent/60 text-foreground",
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                id={checkboxId}
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleGoalSelection(goal.id)}
                                className="h-4 w-4 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              />
                              <span className="truncate text-sm">
                                {goal.title}
                              </span>
                            </span>
                            {goal.status !== "active" ? (
                              <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">
                                {goal.status}
                              </span>
                            ) : null}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {fieldErrors.goal_ids ? (
              <p
                id="habit-goals-error"
                role="alert"
                className="text-xs text-destructive"
              >
                {fieldErrors.goal_ids}
              </p>
            ) : null}
          </fieldset>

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
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex items-center gap-1.5">
            {mode === "edit" && initialHabit && onRequestToggleArchive ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  onClose();
                  onRequestToggleArchive(initialHabit);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              >
                {isArchived ? (
                  <>
                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Restore Habit</span>
                  </>
                ) : (
                  <>
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Archive Habit</span>
                  </>
                )}
              </button>
            ) : null}

            {mode === "edit" && initialHabit && onRequestDelete ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  onClose();
                  onRequestDelete(initialHabit);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-card px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Habit</span>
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
              ) : mode === "create" ? (
                <span>Create Habit</span>
              ) : (
                <span>Save Changes</span>
              )}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
