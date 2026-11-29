import { describe, expect, it, vi } from "vitest";

import {
  diffHabitGoalLinks,
  syncHabitGoalLinks,
} from "@/lib/habits/sync-helpers";

const G1 = "00000000-0000-0000-0000-000000000001";
const G2 = "00000000-0000-0000-0000-000000000002";
const G3 = "00000000-0000-0000-0000-000000000003";

describe("diffHabitGoalLinks", () => {
  it("computes minimal toAdd and toRemove sets with deduplication", () => {
    const diff = diffHabitGoalLinks([G1, G2, G1], [G2, G3, G3]);
    expect(diff.previous).toEqual([G1, G2]);
    expect(diff.next).toEqual([G2, G3]);
    expect(diff.toAdd).toEqual([G3]);
    expect(diff.toRemove).toEqual([G1]);
  });

  it("returns empty diffs when sets match regardless of order", () => {
    const diff = diffHabitGoalLinks([G1, G2], [G2, G1]);
    expect(diff.toAdd).toEqual([]);
    expect(diff.toRemove).toEqual([]);
  });
});

describe("syncHabitGoalLinks", () => {
  it("is a no-op when previous and next links match", async () => {
    const insertGoalIds = vi.fn(async () => ({ error: null }));
    const deleteGoalIds = vi.fn(async () => ({ error: null }));

    const result = await syncHabitGoalLinks({
      previousGoalIds: [G1, G2],
      nextGoalIds: [G2, G1],
      adapter: { insertGoalIds, deleteGoalIds },
    });

    expect(result).toEqual({
      ok: true,
      goalIds: [G1, G2],
      addedCount: 0,
      removedCount: 0,
    });
    expect(insertGoalIds).not.toHaveBeenCalled();
    expect(deleteGoalIds).not.toHaveBeenCalled();
  });

  it("inserts new links before deleting removed links", async () => {
    const order: string[] = [];
    const insertGoalIds = vi.fn(async (ids: readonly string[]) => {
      order.push(`insert:${ids.join(",")}`);
      return { error: null };
    });
    const deleteGoalIds = vi.fn(async (ids: readonly string[]) => {
      order.push(`delete:${ids.join(",")}`);
      return { error: null };
    });

    const result = await syncHabitGoalLinks({
      previousGoalIds: [G1, G2],
      nextGoalIds: [G2, G3],
      adapter: { insertGoalIds, deleteGoalIds },
    });

    expect(result).toEqual({
      ok: true,
      goalIds: [G2, G3],
      addedCount: 1,
      removedCount: 1,
    });
    expect(order).toEqual([`insert:${G3}`, `delete:${G1}`]);
  });

  it("preserves existing links and skips deletes when insert fails on update", async () => {
    const insertGoalIds = vi.fn(async () => ({
      error: { code: "23503", message: "fk violation" },
    }));
    const deleteGoalIds = vi.fn(async () => ({ error: null }));

    const result = await syncHabitGoalLinks({
      previousGoalIds: [G1, G2],
      nextGoalIds: [G2, G3],
      context: "update",
      adapter: { insertGoalIds, deleteGoalIds },
    });

    expect(deleteGoalIds).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.stage).toBe("insert");
      expect(result.reconciledGoalIds).toEqual([G1, G2]);
      expect(result.mappedError.kind).toBe("error");
      expect(result.mappedError.message).toMatch(/existing goal links were kept unchanged/i);
      expect(result.mappedError.message).toMatch(/no longer available/i);
    }
  });

  it("returns empty reconciledGoalIds and create recovery copy when insert fails on create", async () => {
    const insertGoalIds = vi.fn(async () => ({
      error: { code: "42501" },
    }));
    const deleteGoalIds = vi.fn(async () => ({ error: null }));

    const result = await syncHabitGoalLinks({
      previousGoalIds: [],
      nextGoalIds: [G1, G2],
      context: "create",
      adapter: { insertGoalIds, deleteGoalIds },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.stage).toBe("insert");
      expect(result.reconciledGoalIds).toEqual([]);
      expect(result.mappedError.message).toMatch(/habit was created/i);
      expect(result.mappedError.message).toMatch(/edit the habit/i);
    }
  });

  it("returns reconciled union (previous + added) when insert succeeds but delete fails", async () => {
    const insertGoalIds = vi.fn(async () => ({ error: null }));
    const deleteGoalIds = vi.fn(async () => ({
      error: { code: "500", message: "transient failure" },
    }));

    const result = await syncHabitGoalLinks({
      previousGoalIds: [G1, G2],
      nextGoalIds: [G2, G3],
      context: "update",
      adapter: { insertGoalIds, deleteGoalIds },
    });

    expect(insertGoalIds).toHaveBeenCalledWith([G3]);
    expect(deleteGoalIds).toHaveBeenCalledWith([G1]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.stage).toBe("delete");
      // G3 was committed, G1 failed to delete, G2 was already present -> [G1, G2, G3]
      expect(result.reconciledGoalIds).toEqual([G1, G2, G3]);
      expect(result.mappedError.kind).toBe("error");
      expect(result.mappedError.message).toMatch(/new goal links were saved/i);
      expect(result.mappedError.message).toMatch(/removing unchecked goal links failed/i);
    }
  });

  it("maps thrown network errors during insert or delete to offline kind", async () => {
    const insertGoalIds = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const deleteGoalIds = vi.fn(async () => ({ error: null }));

    const insertFailure = await syncHabitGoalLinks({
      previousGoalIds: [G1],
      nextGoalIds: [G1, G2],
      adapter: { insertGoalIds, deleteGoalIds },
    });

    expect(insertFailure.ok).toBe(false);
    if (!insertFailure.ok) {
      expect(insertFailure.mappedError.kind).toBe("offline");
      expect(insertFailure.reconciledGoalIds).toEqual([G1]);
    }

    const deleteFailure = await syncHabitGoalLinks({
      previousGoalIds: [G1, G2],
      nextGoalIds: [G2],
      adapter: {
        insertGoalIds: vi.fn(async () => ({ error: null })),
        deleteGoalIds: vi.fn(async () => {
          throw new TypeError("NetworkError when attempting to fetch");
        }),
      },
    });

    expect(deleteFailure.ok).toBe(false);
    if (!deleteFailure.ok) {
      expect(deleteFailure.stage).toBe("delete");
      expect(deleteFailure.mappedError.kind).toBe("offline");
      expect(deleteFailure.reconciledGoalIds).toEqual([G1, G2]);
    }
  });
});
