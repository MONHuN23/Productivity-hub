import { mapHabitError } from "@/lib/validation/habits";
import type { MappedCrudError } from "@/lib/validation/life-areas";

export interface HabitGoalLinkDiff {
  readonly previous: readonly string[];
  readonly next: readonly string[];
  readonly toAdd: readonly string[];
  readonly toRemove: readonly string[];
}

export interface HabitGoalSyncAdapter {
  readonly insertGoalIds: (
    goalIds: readonly string[],
  ) => Promise<{ readonly error: unknown | null }>;
  readonly deleteGoalIds: (
    goalIds: readonly string[],
  ) => Promise<{ readonly error: unknown | null }>;
}

export type SyncHabitGoalLinksResult =
  | {
      readonly ok: true;
      readonly goalIds: readonly string[];
      readonly addedCount: number;
      readonly removedCount: number;
    }
  | {
      readonly ok: false;
      readonly stage: "insert" | "delete";
      /**
       * Exact goal IDs persisted in the database after a partial failure, so
       * client state stays aligned with DB truth.
       */
      readonly reconciledGoalIds: readonly string[];
      readonly error: unknown;
      readonly mappedError: MappedCrudError;
    };

function dedupeIds(ids: readonly string[]): string[] {
  return Array.from(new Set(ids));
}

/**
 * Computes the minimal insert (`toAdd`) and delete (`toRemove`) sets to move
 * a habit's linked goals from `previousGoalIds` to `nextGoalIds`.
 */
export function diffHabitGoalLinks(
  previousGoalIds: readonly string[],
  nextGoalIds: readonly string[],
): HabitGoalLinkDiff {
  const previous = dedupeIds(previousGoalIds);
  const next = dedupeIds(nextGoalIds);
  const prevSet = new Set(previous);
  const nextSet = new Set(next);

  const toAdd = next.filter((id) => !prevSet.has(id));
  const toRemove = previous.filter((id) => !nextSet.has(id));

  return { previous, next, toAdd, toRemove };
}

/**
 * Safely updates a habit's M:N `habit_goals` links:
 * 1. Inserts `toAdd` first so existing links are never wiped if an insert fails.
 * 2. Deletes `toRemove` only after inserts succeed.
 * 3. On partial failure, returns the exact reconciled `reconciledGoalIds` and a
 *    plain-English recovery message so UI state never drifts from DB truth.
 */
export async function syncHabitGoalLinks(params: {
  readonly previousGoalIds: readonly string[];
  readonly nextGoalIds: readonly string[];
  readonly adapter: HabitGoalSyncAdapter;
  readonly context?: "create" | "update";
  readonly isOnline?: boolean;
}): Promise<SyncHabitGoalLinksResult> {
  const {
    previousGoalIds,
    nextGoalIds,
    adapter,
    context = "update",
    isOnline = true,
  } = params;

  const diff = diffHabitGoalLinks(previousGoalIds, nextGoalIds);

  if (diff.toAdd.length === 0 && diff.toRemove.length === 0) {
    return {
      ok: true,
      goalIds: diff.previous,
      addedCount: 0,
      removedCount: 0,
    };
  }

  // Step 1: Insert new links first so existing links stay intact on failure.
  if (diff.toAdd.length > 0) {
    try {
      const insertResult = await adapter.insertGoalIds(diff.toAdd);
      if (insertResult.error) {
        const base = mapHabitError(insertResult.error, "links", isOnline);
        return {
          ok: false,
          stage: "insert",
          reconciledGoalIds: diff.previous,
          error: insertResult.error,
          mappedError: buildInsertFailureMessage(base, context),
        };
      }
    } catch (error) {
      const base = mapHabitError(error, "links", isOnline);
      return {
        ok: false,
        stage: "insert",
        reconciledGoalIds: diff.previous,
        error,
        mappedError: buildInsertFailureMessage(base, context),
      };
    }
  }

  // At this point `toAdd` is persisted in the DB.
  const persistedAfterInsert = [...diff.previous, ...diff.toAdd];

  // Step 2: Delete removed links.
  if (diff.toRemove.length > 0) {
    try {
      const deleteResult = await adapter.deleteGoalIds(diff.toRemove);
      if (deleteResult.error) {
        const base = mapHabitError(deleteResult.error, "links", isOnline);
        return {
          ok: false,
          stage: "delete",
          reconciledGoalIds: persistedAfterInsert,
          error: deleteResult.error,
          mappedError: buildDeleteFailureMessage(base, diff.toAdd.length > 0),
        };
      }
    } catch (error) {
      const base = mapHabitError(error, "links", isOnline);
      return {
        ok: false,
        stage: "delete",
        reconciledGoalIds: persistedAfterInsert,
        error,
        mappedError: buildDeleteFailureMessage(base, diff.toAdd.length > 0),
      };
    }
  }

  return {
    ok: true,
    goalIds: diff.next,
    addedCount: diff.toAdd.length,
    removedCount: diff.toRemove.length,
  };
}

function buildInsertFailureMessage(
  base: MappedCrudError,
  context: "create" | "update",
): MappedCrudError {
  if (base.kind === "offline") {
    return {
      kind: "offline",
      message:
        context === "create"
          ? "Your habit was created, but the connection dropped before goal links could be saved. Reconnect and edit the habit to link your goals."
          : "Habit details were saved, but the connection dropped before new goal links could be added. Your existing goal links were kept unchanged.",
    };
  }

  return {
    kind: "error",
    message:
      context === "create"
        ? `Your habit was created, but its goal links could not be saved yet. Edit the habit to add goal links. (${base.message})`
        : `Habit details were saved, but new goal links could not be added. Your existing goal links were kept unchanged. (${base.message})`,
  };
}

function buildDeleteFailureMessage(
  base: MappedCrudError,
  hadAddedLinks: boolean,
): MappedCrudError {
  if (base.kind === "offline") {
    return {
      kind: "offline",
      message: hadAddedLinks
        ? "Habit details and new goal links were saved, but the connection dropped before unchecked goal links could be removed. Reconnect and save again."
        : "Habit details were saved, but the connection dropped before unchecked goal links could be removed. Reconnect and save again.",
    };
  }

  return {
    kind: "error",
    message: hadAddedLinks
      ? `Habit details and new goal links were saved, but removing unchecked goal links failed. Showing your current saved links—save again to retry. (${base.message})`
      : `Habit details were saved, but removing unchecked goal links failed. Your previous goal links are still active—save again to retry. (${base.message})`,
  };
}
