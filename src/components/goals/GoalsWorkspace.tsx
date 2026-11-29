"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FolderPlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  WifiOff,
} from "lucide-react";

import { DeleteGoalDialog } from "@/components/goals/DeleteGoalDialog";
import { GoalCard } from "@/components/goals/GoalCard";
import { GoalModal } from "@/components/goals/GoalModal";
import { DeleteLifeAreaDialog } from "@/components/life-areas/DeleteLifeAreaDialog";
import { LifeAreaModal } from "@/components/life-areas/LifeAreaModal";
import type { LocalDate } from "@/lib/domain/dates";
import {
  EMPTY_GOAL_PROGRESS_SUMMARY,
  normalizeGoalRecord,
  type GoalProgressSummary,
  type GoalRecord,
  type LifeAreaRecord,
} from "@/lib/goals/progress-summary";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  goalProgressUpdateSchema,
  mapGoalError,
  type GoalProgressMode,
  type GoalStatus,
} from "@/lib/validation/goals";
import {
  mapLifeAreaError,
  STARTER_LIFE_AREAS,
} from "@/lib/validation/life-areas";

type StatusFilter = "all" | GoalStatus;

type FeedbackBanner =
  | { readonly kind: "idle" }
  | { readonly kind: "success"; readonly message: string }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "offline"; readonly message: string };

interface GoalsWorkspaceProps {
  readonly initialLifeAreas: readonly LifeAreaRecord[];
  readonly initialGoals: readonly GoalRecord[];
  readonly initialProgressSummaries: Readonly<
    Record<string, GoalProgressSummary>
  >;
  readonly today: LocalDate;
  readonly loadError: string | null;
  readonly progressWarning: string | null;
}

function sortLifeAreas(areas: readonly LifeAreaRecord[]): LifeAreaRecord[] {
  return [...areas].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.name.localeCompare(b.name);
  });
}

function sortGoals(goals: readonly GoalRecord[]): GoalRecord[] {
  return [...goals].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function GoalsWorkspace({
  initialLifeAreas,
  initialGoals,
  initialProgressSummaries,
  today,
  loadError,
  progressWarning,
}: GoalsWorkspaceProps) {
  const router = useRouter();
  const [lifeAreas, setLifeAreas] = useState<LifeAreaRecord[]>(() =>
    sortLifeAreas(initialLifeAreas),
  );
  const [goals, setGoals] = useState<GoalRecord[]>(() =>
    sortGoals(initialGoals),
  );
  const [progressSummaries, setProgressSummaries] = useState<
    Readonly<Record<string, GoalProgressSummary>>
  >(initialProgressSummaries);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner>({ kind: "idle" });
  const [isAddingStarters, setIsAddingStarters] = useState(false);
  const [reorderingAreaId, setReorderingAreaId] = useState<string | null>(null);
  const [updatingGoalIds, setUpdatingGoalIds] = useState<
    Readonly<Record<string, boolean>>
  >({});

  // Modal states
  const [areaModal, setAreaModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    area: LifeAreaRecord | null;
  }>({ open: false, mode: "create", area: null });

  const [deleteAreaTarget, setDeleteAreaTarget] =
    useState<LifeAreaRecord | null>(null);

  const [goalModal, setGoalModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    goal: GoalRecord | null;
    defaultLifeAreaId: string | null;
  }>({ open: false, mode: "create", goal: null, defaultLifeAreaId: null });

  const [deleteGoalTarget, setDeleteGoalTarget] = useState<GoalRecord | null>(
    null,
  );

  const [prevInitialLifeAreas, setPrevInitialLifeAreas] =
    useState(initialLifeAreas);
  const [prevInitialGoals, setPrevInitialGoals] = useState(initialGoals);
  const [prevInitialSummaries, setPrevInitialSummaries] = useState(
    initialProgressSummaries,
  );

  if (prevInitialLifeAreas !== initialLifeAreas) {
    setPrevInitialLifeAreas(initialLifeAreas);
    setLifeAreas(sortLifeAreas(initialLifeAreas));
  }

  if (prevInitialGoals !== initialGoals) {
    setPrevInitialGoals(initialGoals);
    setGoals(sortGoals(initialGoals));
  }

  if (prevInitialSummaries !== initialProgressSummaries) {
    setPrevInitialSummaries(initialProgressSummaries);
    setProgressSummaries(initialProgressSummaries);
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

  const goalsByAreaId = useMemo(() => {
    const map = new Map<string, GoalRecord[]>();
    for (const goal of goals) {
      const list = map.get(goal.life_area_id) ?? [];
      list.push(goal);
      map.set(goal.life_area_id, list);
    }
    return map;
  }, [goals]);

  const statusCounts = useMemo(() => {
    const counts = { all: goals.length, active: 0, completed: 0, archived: 0 };
    for (const goal of goals) {
      counts[goal.status] += 1;
    }
    return counts;
  }, [goals]);

  const visibleGoalsCount = useMemo(() => {
    if (statusFilter === "all") return goals.length;
    return statusCounts[statusFilter];
  }, [goals.length, statusFilter, statusCounts]);

  const suggestedNextSortOrder = useMemo(() => {
    if (lifeAreas.length === 0) return 10;
    const maxSort = lifeAreas.reduce(
      (max, area) => Math.max(max, area.sort_order),
      0,
    );
    return maxSort + 10;
  }, [lifeAreas]);

  async function handleAddStarterAreas() {
    setFeedback({ kind: "idle" });

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to add starter life areas.",
      });
      return;
    }

    setIsAddingStarters(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const existingNames = new Set(
        lifeAreas.map((area) => area.name.trim().toLowerCase()),
      );
      const toInsert = STARTER_LIFE_AREAS.filter(
        (starter) => !existingNames.has(starter.name.toLowerCase()),
      );

      if (toInsert.length === 0) {
        setFeedback({
          kind: "success",
          message: "All starter life areas are already in your workspace.",
        });
        setIsAddingStarters(false);
        return;
      }

      const { data, error } = await supabase
        .from("life_areas")
        .insert(
          toInsert.map((area) => ({
            name: area.name,
            color: area.color,
            sort_order: area.sort_order,
          })),
        )
        .select("id, name, color, sort_order, created_at, updated_at");

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapLifeAreaError(error, "starter", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setIsAddingStarters(false);
        return;
      }

      setLifeAreas((prev) => sortLifeAreas([...prev, ...data]));
      setFeedback({
        kind: "success",
        message: `Added ${data.length} starter life areas.`,
      });
      setIsAddingStarters(false);
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapLifeAreaError(error, "starter", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setIsAddingStarters(false);
    }
  }

  async function handleMoveLifeArea(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    const current = lifeAreas[index];
    const neighbor = lifeAreas[targetIndex];
    if (!current || !neighbor) return;

    setFeedback({ kind: "idle" });

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to reorder life areas.",
      });
      return;
    }

    const previousAreas = lifeAreas;
    const nextCurrentOrder =
      current.sort_order !== neighbor.sort_order
        ? neighbor.sort_order
        : direction < 0
          ? neighbor.sort_order - 10
          : neighbor.sort_order + 10;
    const nextNeighborOrder =
      current.sort_order !== neighbor.sort_order
        ? current.sort_order
        : current.sort_order;

    const optimistic = sortLifeAreas(
      lifeAreas.map((area) => {
        if (area.id === current.id) {
          return { ...area, sort_order: nextCurrentOrder };
        }
        if (area.id === neighbor.id) {
          return { ...area, sort_order: nextNeighborOrder };
        }
        return area;
      }),
    );

    setLifeAreas(optimistic);
    setReorderingAreaId(current.id);

    try {
      const supabase = createBrowserSupabaseClient();
      const [resCurrent, resNeighbor] = await Promise.all([
        supabase
          .from("life_areas")
          .update({ sort_order: nextCurrentOrder })
          .eq("id", current.id),
        supabase
          .from("life_areas")
          .update({ sort_order: nextNeighborOrder })
          .eq("id", neighbor.id),
      ]);

      const firstError = resCurrent.error ?? resNeighbor.error;
      if (firstError) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapLifeAreaError(firstError, "reorder", online);
        setLifeAreas(previousAreas);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setReorderingAreaId(null);
        return;
      }

      setReorderingAreaId(null);
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapLifeAreaError(error, "reorder", online);
      setLifeAreas(previousAreas);
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setReorderingAreaId(null);
    }
  }

  async function handleQuickProgressChange(
    goal: GoalRecord,
    nextMode: GoalProgressMode,
    nextManualProgress: number | null,
  ) {
    setFeedback({ kind: "idle" });

    const parsed = goalProgressUpdateSchema.safeParse({
      progress_mode: nextMode,
      manual_progress: nextManualProgress,
    });

    if (!parsed.success) {
      setFeedback({
        kind: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Enter a valid progress percentage from 0 to 100.",
      });
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setFeedback({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to update goal progress.",
      });
      return;
    }

    setUpdatingGoalIds((prev) => ({ ...prev, [goal.id]: true }));
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("goals")
        .update({
          progress_mode: parsed.data.progress_mode,
          manual_progress: parsed.data.manual_progress,
        })
        .eq("id", goal.id)
        .select(
          "id, life_area_id, title, status, target_date, progress_mode, manual_progress, created_at, updated_at",
        )
        .single();

      if (error || !data) {
        const online =
          typeof navigator === "undefined" ? true : navigator.onLine;
        const mapped = mapGoalError(error, "progress", online);
        setFeedback({ kind: mapped.kind, message: mapped.message });
        setUpdatingGoalIds((prev) => ({ ...prev, [goal.id]: false }));
        return;
      }

      const updatedGoal = normalizeGoalRecord(data);
      setGoals((prev) =>
        prev.map((item) => (item.id === updatedGoal.id ? updatedGoal : item)),
      );
      setUpdatingGoalIds((prev) => ({ ...prev, [goal.id]: false }));
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      const mapped = mapGoalError(error, "progress", online);
      setFeedback({ kind: mapped.kind, message: mapped.message });
      setUpdatingGoalIds((prev) => ({ ...prev, [goal.id]: false }));
    }
  }

  function handleAreaSaved(savedArea: LifeAreaRecord, mode: "create" | "edit") {
    setLifeAreas((prev) => {
      if (mode === "edit") {
        return sortLifeAreas(
          prev.map((item) => (item.id === savedArea.id ? savedArea : item)),
        );
      }
      return sortLifeAreas([...prev, savedArea]);
    });
    setFeedback({
      kind: "success",
      message:
        mode === "edit"
          ? `Updated life area "${savedArea.name}".`
          : `Created life area "${savedArea.name}".`,
    });
    router.refresh();
  }

  function handleAreaDeleted(areaId: string) {
    const removed = lifeAreas.find((area) => area.id === areaId);
    setLifeAreas((prev) => prev.filter((item) => item.id !== areaId));
    setFeedback({
      kind: "success",
      message: removed
        ? `Deleted life area "${removed.name}".`
        : "Life area deleted.",
    });
    router.refresh();
  }

  function handleGoalSaved(savedGoal: GoalRecord, mode: "create" | "edit") {
    setGoals((prev) => {
      if (mode === "edit") {
        return sortGoals(
          prev.map((item) => (item.id === savedGoal.id ? savedGoal : item)),
        );
      }
      return sortGoals([...prev, savedGoal]);
    });
    if (mode === "create") {
      setProgressSummaries((prev) => ({
        ...prev,
        [savedGoal.id]: {
          ...EMPTY_GOAL_PROGRESS_SUMMARY,
          percent:
            savedGoal.progress_mode === "manual"
              ? (savedGoal.manual_progress ?? 0)
              : 0,
        },
      }));
    }
    setFeedback({
      kind: "success",
      message:
        mode === "edit"
          ? `Updated goal "${savedGoal.title}".`
          : `Created goal "${savedGoal.title}".`,
    });
    router.refresh();
  }

  function handleGoalDeleted(goalId: string) {
    const removed = goals.find((goal) => goal.id === goalId);
    setGoals((prev) => prev.filter((item) => item.id !== goalId));
    setFeedback({
      kind: "success",
      message: removed ? `Deleted goal "${removed.title}".` : "Goal deleted.",
    });
    router.refresh();
  }

  const showOfflineBanner = isOffline || feedback.kind === "offline";
  const deleteAreaGoalCount = deleteAreaTarget
    ? (goalsByAreaId.get(deleteAreaTarget.id)?.length ?? 0)
    : 0;

  return (
    <section aria-labelledby="goals-heading" className="space-y-8">
      <header className="flex items-start justify-between gap-6 border-b border-border pb-6">
        <div className="space-y-2">
          <h1
            id="goals-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Goals
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Organize long-term goals by life area and track progress
            automatically from linked tasks and projects or with a manual
            override.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              setAreaModal({ open: true, mode: "create", area: null })
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            <span>New Life Area</span>
          </button>

          <button
            type="button"
            disabled={lifeAreas.length === 0}
            title={
              lifeAreas.length === 0
                ? "Add a life area before creating a goal."
                : undefined
            }
            onClick={() =>
              setGoalModal({
                open: true,
                mode: "create",
                goal: null,
                defaultLifeAreaId: lifeAreas[0]?.id ?? null,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Goal</span>
          </button>
        </div>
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
              <p className="font-medium">Could not load your goals</p>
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

      {progressWarning && !loadError ? (
        <div
          role="status"
          className="flex items-start justify-between gap-4 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-muted-foreground">{progressWarning}</p>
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
                  : "You are currently offline. Changes cannot be saved until you reconnect."}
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

      {lifeAreas.length === 0 && !loadError ? (
        <div className="rounded-xl border border-border bg-card px-8 py-12 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
            Start with your Life Areas
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            Life areas group your goals into clear domains such as Health &amp;
            Fitness, Career &amp; Work, and Finance. Add our starter set in one
            click or create your own.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isAddingStarters}
              onClick={() => void handleAddStarterAreas()}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAddingStarters ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Adding Starter Areas…</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Add Starter Areas</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isAddingStarters}
              onClick={() =>
                setAreaModal({ open: true, mode: "create", area: null })
              }
              className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
              <span>Create Custom Life Area</span>
            </button>
          </div>
        </div>
      ) : null}

      {lifeAreas.length > 0 ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1"
              role="group"
              aria-label="Filter goals by status"
            >
              {(
                [
                  { value: "all", label: "All" },
                  { value: "active", label: "Active" },
                  { value: "completed", label: "Completed" },
                  { value: "archived", label: "Archived" },
                ] as const
              ).map((tab) => {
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
                    <span className="rounded-full bg-background/80 px-1.5 py-0.2 text-[11px] tabular-nums text-muted-foreground">
                      {statusCounts[tab.value]}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-muted-foreground">
              {lifeAreas.length}{" "}
              {lifeAreas.length === 1 ? "life area" : "life areas"} ·{" "}
              {goals.length} {goals.length === 1 ? "goal" : "goals"}
            </p>
          </div>

          {goals.length > 0 && visibleGoalsCount === 0 ? (
            <div className="rounded-xl border border-border bg-card px-6 py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                No {statusFilter} goals right now
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Switch back to all goals to view your other active, completed,
                or archived goals.
              </p>
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className="mt-4 inline-flex items-center rounded-md border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Show all goals
              </button>
            </div>
          ) : null}

          <div className="space-y-8">
            {lifeAreas.map((area, index) => {
              const allAreaGoals = goalsByAreaId.get(area.id) ?? [];
              const filteredAreaGoals =
                statusFilter === "all"
                  ? allAreaGoals
                  : allAreaGoals.filter((goal) => goal.status === statusFilter);

              if (
                statusFilter !== "all" &&
                visibleGoalsCount > 0 &&
                filteredAreaGoals.length === 0
              ) {
                return null;
              }

              const isFirst = index === 0;
              const isLast = index === lifeAreas.length - 1;
              const isReorderingThis = reorderingAreaId === area.id;

              return (
                <section
                  key={area.id}
                  aria-labelledby={`life-area-heading-${area.id}`}
                  className="space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full border border-border/60"
                        style={{
                          backgroundColor: area.color ?? "var(--primary)",
                        }}
                      />
                      <h2
                        id={`life-area-heading-${area.id}`}
                        className="truncate text-base font-semibold tracking-tight text-foreground"
                      >
                        {area.name}
                      </h2>
                      <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                        {allAreaGoals.length}{" "}
                        {allAreaGoals.length === 1 ? "goal" : "goals"}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isFirst || reorderingAreaId !== null}
                        onClick={() => void handleMoveLifeArea(index, -1)}
                        aria-label={`Move ${area.name} up`}
                        title="Move up"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={isLast || reorderingAreaId !== null}
                        onClick={() => void handleMoveLifeArea(index, 1)}
                        aria-label={`Move ${area.name} down`}
                        title="Move down"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {isReorderingThis ? (
                        <Loader2
                          className="mx-1 h-3.5 w-3.5 animate-spin text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          setAreaModal({ open: true, mode: "edit", area })
                        }
                        aria-label={`Edit life area ${area.name}`}
                        title="Edit life area"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAreaTarget(area)}
                        aria-label={`Delete life area ${area.name}`}
                        title="Delete life area"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setGoalModal({
                            open: true,
                            mode: "create",
                            goal: null,
                            defaultLifeAreaId: area.id,
                          })
                        }
                        className="ml-1.5 inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add Goal</span>
                      </button>
                    </div>
                  </div>

                  {filteredAreaGoals.length === 0 ? (
                    <div className="flex items-center justify-between gap-4 rounded-xl border border-dashed border-border bg-card/50 px-5 py-4">
                      <div className="flex items-center gap-3 text-sm text-muted-foreground">
                        <Target
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>No goals in {area.name} yet.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setGoalModal({
                            open: true,
                            mode: "create",
                            goal: null,
                            defaultLifeAreaId: area.id,
                          })
                        }
                        className="shrink-0 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        Create first goal
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      {filteredAreaGoals.map((goal) => (
                        <GoalCard
                          key={goal.id}
                          goal={goal}
                          summary={progressSummaries[goal.id]}
                          accentColor={area.color}
                          today={today}
                          isUpdatingProgress={Boolean(updatingGoalIds[goal.id])}
                          onQuickProgressChange={handleQuickProgressChange}
                          onEdit={(target) =>
                            setGoalModal({
                              open: true,
                              mode: "edit",
                              goal: target,
                              defaultLifeAreaId: target.life_area_id,
                            })
                          }
                          onDelete={(target) => setDeleteGoalTarget(target)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      ) : null}

      {areaModal.open ? (
        <LifeAreaModal
          key={areaModal.mode === "edit" ? `edit-${areaModal.area?.id ?? ""}` : "create-area"}
          open
          mode={areaModal.mode}
          initialArea={areaModal.area}
          suggestedSortOrder={suggestedNextSortOrder}
          onClose={() =>
            setAreaModal((prev) => ({ ...prev, open: false, area: null }))
          }
          onSaved={handleAreaSaved}
        />
      ) : null}

      {deleteAreaTarget !== null ? (
        <DeleteLifeAreaDialog
          key={`delete-area-${deleteAreaTarget.id}`}
          open
          area={deleteAreaTarget}
          goalCount={deleteAreaGoalCount}
          onClose={() => setDeleteAreaTarget(null)}
          onDeleted={handleAreaDeleted}
        />
      ) : null}

      {goalModal.open ? (
        <GoalModal
          key={
            goalModal.mode === "edit"
              ? `edit-goal-${goalModal.goal?.id ?? ""}`
              : `create-goal-${goalModal.defaultLifeAreaId ?? "default"}`
          }
          open
          mode={goalModal.mode}
          lifeAreas={lifeAreas}
          defaultLifeAreaId={goalModal.defaultLifeAreaId}
          initialGoal={goalModal.goal}
          currentAutoPercent={
            goalModal.goal
              ? (progressSummaries[goalModal.goal.id]?.autoPercent ?? 0)
              : 0
          }
          onClose={() =>
            setGoalModal((prev) => ({ ...prev, open: false, goal: null }))
          }
          onSaved={handleGoalSaved}
          onRequestDelete={(target) => setDeleteGoalTarget(target)}
        />
      ) : null}

      {deleteGoalTarget !== null ? (
        <DeleteGoalDialog
          key={`delete-goal-${deleteGoalTarget.id}`}
          open
          goal={deleteGoalTarget}
          onClose={() => setDeleteGoalTarget(null)}
          onDeleted={handleGoalDeleted}
        />
      ) : null}
    </section>
  );
}
