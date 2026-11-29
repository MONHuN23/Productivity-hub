import { describe, expect, it } from "vitest";

import {
  GOAL_PROGRESS_MODES,
  GOAL_STATUSES,
  GOAL_TITLE_MAX,
  goalProgressUpdateSchema,
  goalSchema,
  mapGoalError,
  normalizeGoalStatus,
  normalizeProgressMode,
} from "@/lib/validation/goals";

const VALID_AREA_ID = "00000000-0000-0000-0000-000000000001";

describe("goalSchema", () => {
  it("accepts valid auto-progress goals with or without a target date", () => {
    const withDate = goalSchema.safeParse({
      title: "  Run a half marathon  ",
      life_area_id: VALID_AREA_ID,
      status: "active",
      target_date: "2026-10-15",
      progress_mode: "auto",
      manual_progress: null,
    });
    expect(withDate.success).toBe(true);
    if (withDate.success) {
      expect(withDate.data.title).toBe("Run a half marathon");
      expect(withDate.data.target_date).toBe("2026-10-15");
    }

    const withoutDate = goalSchema.safeParse({
      title: "Read 24 books",
      life_area_id: VALID_AREA_ID,
      status: "completed",
      target_date: "",
      progress_mode: "auto",
      manual_progress: null,
    });
    expect(withoutDate.success).toBe(true);
    if (withoutDate.success) {
      expect(withoutDate.data.target_date).toBeNull();
    }
  });

  it("matches DB status CHECK constraint (active | completed | archived)", () => {
    expect(GOAL_STATUSES).toEqual(["active", "completed", "archived"]);
    expect(GOAL_PROGRESS_MODES).toEqual(["auto", "manual"]);

    for (const status of GOAL_STATUSES) {
      expect(
        goalSchema.safeParse({
          title: "Goal",
          life_area_id: VALID_AREA_ID,
          status,
          target_date: null,
          progress_mode: "auto",
          manual_progress: null,
        }).success,
      ).toBe(true);
    }

    // "paused" is NOT allowed by public.goals CHECK constraint
    expect(
      goalSchema.safeParse({
        title: "Goal",
        life_area_id: VALID_AREA_ID,
        status: "paused",
        target_date: null,
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(false);
  });

  it("enforces title length (1..200) and UUID life_area_id", () => {
    expect(
      goalSchema.safeParse({
        title: "   ",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(false);

    expect(
      goalSchema.safeParse({
        title: "G".repeat(GOAL_TITLE_MAX),
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(true);

    expect(
      goalSchema.safeParse({
        title: "G".repeat(GOAL_TITLE_MAX + 1),
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(false);

    expect(
      goalSchema.safeParse({
        title: "Valid",
        life_area_id: "not-a-uuid",
        status: "active",
        target_date: null,
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(false);
  });

  it("validates calendar target_date strictly via isLocalDate", () => {
    expect(
      goalSchema.safeParse({
        title: "Leap year goal",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: "2024-02-29",
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(true);

    expect(
      goalSchema.safeParse({
        title: "Invalid calendar day",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: "2026-02-30",
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(false);

    expect(
      goalSchema.safeParse({
        title: "ISO timestamp rejected",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: "2026-06-01T00:00:00Z",
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(false);
  });

  it("enforces manual_progress 0..100 integer when progress_mode is manual", () => {
    expect(
      goalSchema.safeParse({
        title: "Manual goal",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "manual",
        manual_progress: 0,
      }).success,
    ).toBe(true);

    expect(
      goalSchema.safeParse({
        title: "Manual goal",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "manual",
        manual_progress: 100,
      }).success,
    ).toBe(true);

    expect(
      goalSchema.safeParse({
        title: "Manual missing number",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "manual",
        manual_progress: null,
      }).success,
    ).toBe(false);

    expect(
      goalSchema.safeParse({
        title: "Manual out of bounds",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "manual",
        manual_progress: 101,
      }).success,
    ).toBe(false);

    expect(
      goalSchema.safeParse({
        title: "Manual decimal",
        life_area_id: VALID_AREA_ID,
        status: "active",
        target_date: null,
        progress_mode: "manual",
        manual_progress: 42.5,
      }).success,
    ).toBe(false);
  });
});

describe("goalProgressUpdateSchema & normalizers", () => {
  it("validates quick progress updates", () => {
    expect(
      goalProgressUpdateSchema.safeParse({
        progress_mode: "auto",
        manual_progress: null,
      }).success,
    ).toBe(true);
    expect(
      goalProgressUpdateSchema.safeParse({
        progress_mode: "manual",
        manual_progress: 75,
      }).success,
    ).toBe(true);
    expect(
      goalProgressUpdateSchema.safeParse({
        progress_mode: "manual",
        manual_progress: null,
      }).success,
    ).toBe(false);
  });

  it("normalizes DB values safely", () => {
    expect(normalizeGoalStatus("active")).toBe("active");
    expect(normalizeGoalStatus("completed")).toBe("completed");
    expect(normalizeGoalStatus("archived")).toBe("archived");
    expect(normalizeGoalStatus("unexpected")).toBe("active");

    expect(normalizeProgressMode("manual")).toBe("manual");
    expect(normalizeProgressMode("auto")).toBe("auto");
    expect(normalizeProgressMode("other")).toBe("auto");
  });
});

describe("mapGoalError", () => {
  it("maps offline / network failures cleanly", () => {
    expect(mapGoalError(null, "create", false).kind).toBe("offline");
    expect(
      mapGoalError(new TypeError("Failed to fetch"), "progress", true).kind,
    ).toBe("offline");
  });

  it("maps foreign key 23503 and check 23514 without leaking raw DB messages", () => {
    const fk = mapGoalError(
      { code: "23503", message: "raw fk constraint detail" },
      "create",
      true,
    );
    expect(fk.kind).toBe("error");
    expect(fk.message).toMatch(/life area/i);
    expect(fk.message).not.toContain("raw fk");

    const check = mapGoalError(
      { code: "23514", message: "raw check constraint" },
      "update",
      true,
    );
    expect(check.kind).toBe("error");
    expect(check.message).not.toContain("23514");
  });
});
