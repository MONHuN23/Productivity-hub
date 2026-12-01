import { describe, expect, it } from "vitest";

import {
  HABIT_SCHEDULE_TYPES,
  HABIT_TITLE_MAX,
  habitGoalLinkSchema,
  habitLogToggleSchema,
  habitSchema,
  isDuplicateKeyError,
  mapHabitError,
  normalizeHabitScheduleType,
} from "@/lib/validation/habits";

const GOAL_1 = "00000000-0000-0000-0000-000000000001";
const GOAL_2 = "00000000-0000-0000-0000-000000000002";
const HABIT_1 = "11111111-1111-1111-1111-111111111111";

describe("habitSchema", () => {
  it("accepts valid fixed_days habits, trimming title and deduplicating/sorting days_of_week and goal_ids", () => {
    const result = habitSchema.safeParse({
      title: "  Morning walk  ",
      schedule_type: "fixed_days",
      days_of_week: [5, 1, 3, 1, 5],
      target_per_week: null,
      goal_ids: [GOAL_1, GOAL_2, GOAL_1],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe("Morning walk");
      expect(result.data.schedule_type).toBe("fixed_days");
      expect(result.data.days_of_week).toEqual([1, 3, 5]);
      expect(result.data.target_per_week).toBeNull();
      expect(result.data.goal_ids).toEqual([GOAL_1, GOAL_2]);
    }
  });

  it("allows fixed_days boundary weekdays 0 (Sunday) through 6 (Saturday) and 0 linked goals", () => {
    const result = habitSchema.safeParse({
      title: "Stretch",
      schedule_type: "fixed_days",
      days_of_week: [6, 0],
      target_per_week: null,
      goal_ids: [],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.days_of_week).toEqual([0, 6]);
      expect(result.data.goal_ids).toEqual([]);
    }
  });

  it("rejects fixed_days with empty days_of_week, out-of-range days, floats, or non-null target_per_week", () => {
    expect(
      habitSchema.safeParse({
        title: "Read",
        schedule_type: "fixed_days",
        days_of_week: [],
        target_per_week: null,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "Read",
        schedule_type: "fixed_days",
        days_of_week: [-1, 2],
        target_per_week: null,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "Read",
        schedule_type: "fixed_days",
        days_of_week: [1, 7],
        target_per_week: null,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "Read",
        schedule_type: "fixed_days",
        days_of_week: [1.5],
        target_per_week: null,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "Read",
        schedule_type: "fixed_days",
        days_of_week: [1, 3, 5],
        target_per_week: 3,
        goal_ids: [],
      }).success,
    ).toBe(false);
  });

  it("accepts valid weekly_target habits (1..7) with days_of_week: null", () => {
    for (const target of [1, 3, 7]) {
      const result = habitSchema.safeParse({
        title: "Strength workout",
        schedule_type: "weekly_target",
        days_of_week: null,
        target_per_week: target,
        goal_ids: [GOAL_1],
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.days_of_week).toBeNull();
        expect(result.data.target_per_week).toBe(target);
      }
    }
  });

  it("rejects weekly_target with out-of-range target (0, 8, float, null) or non-null days_of_week", () => {
    for (const invalidTarget of [0, 8, -1, 2.5, null]) {
      expect(
        habitSchema.safeParse({
          title: "Gym",
          schedule_type: "weekly_target",
          days_of_week: null,
          target_per_week: invalidTarget,
          goal_ids: [],
        }).success,
      ).toBe(false);
    }

    expect(
      habitSchema.safeParse({
        title: "Gym",
        schedule_type: "weekly_target",
        days_of_week: [1, 3, 5],
        target_per_week: 3,
        goal_ids: [],
      }).success,
    ).toBe(false);
  });

  it("enforces title length (1..200), schedule_type enum, and UUID goal_ids", () => {
    expect(HABIT_SCHEDULE_TYPES).toEqual(["fixed_days", "weekly_target"]);

    expect(
      habitSchema.safeParse({
        title: "   ",
        schedule_type: "weekly_target",
        days_of_week: null,
        target_per_week: 3,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "a".repeat(HABIT_TITLE_MAX + 1),
        schedule_type: "weekly_target",
        days_of_week: null,
        target_per_week: 3,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "Valid",
        schedule_type: "daily",
        days_of_week: null,
        target_per_week: 7,
        goal_ids: [],
      }).success,
    ).toBe(false);

    expect(
      habitSchema.safeParse({
        title: "Valid",
        schedule_type: "weekly_target",
        days_of_week: null,
        target_per_week: 3,
        goal_ids: ["not-a-uuid"],
      }).success,
    ).toBe(false);
  });
});

describe("habitLogToggleSchema", () => {
  it("accepts a valid habit UUID and real YYYY-MM-DD local date", () => {
    const result = habitLogToggleSchema.safeParse({
      habit_id: HABIT_1,
      completed_date: "2026-11-29",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid UUIDs or malformed/impossible dates", () => {
    expect(
      habitLogToggleSchema.safeParse({
        habit_id: "bad-id",
        completed_date: "2026-11-29",
      }).success,
    ).toBe(false);

    expect(
      habitLogToggleSchema.safeParse({
        habit_id: HABIT_1,
        completed_date: "2026-02-30",
      }).success,
    ).toBe(false);

    expect(
      habitLogToggleSchema.safeParse({
        habit_id: HABIT_1,
        completed_date: "2026-11-29T12:00:00Z",
      }).success,
    ).toBe(false);
  });
});

describe("habitGoalLinkSchema", () => {
  it("accepts a valid habit_id and goal_id UUID pair and trims surrounding whitespace", () => {
    const result = habitGoalLinkSchema.safeParse({
      habit_id: `  ${HABIT_1}  `,
      goal_id: `  ${GOAL_1}  `,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        habit_id: HABIT_1,
        goal_id: GOAL_1,
      });
    }
  });

  it("rejects invalid, empty, null, or missing habit_id or goal_id", () => {
    const badHabit = habitGoalLinkSchema.safeParse({
      habit_id: "bad-habit",
      goal_id: GOAL_1,
    });
    expect(badHabit.success).toBe(false);
    if (!badHabit.success) {
      expect(badHabit.error.issues[0]?.message).toBe("Select a valid habit.");
    }

    const badGoal = habitGoalLinkSchema.safeParse({
      habit_id: HABIT_1,
      goal_id: "bad-goal",
    });
    expect(badGoal.success).toBe(false);
    if (!badGoal.success) {
      expect(badGoal.error.issues[0]?.message).toBe("Select a valid goal.");
    }

    for (const invalid of [
      { habit_id: null, goal_id: GOAL_1 },
      { habit_id: HABIT_1, goal_id: null },
      { habit_id: "", goal_id: GOAL_1 },
      { habit_id: HABIT_1, goal_id: "" },
      { goal_id: GOAL_1 },
      { habit_id: HABIT_1 },
    ]) {
      expect(habitGoalLinkSchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe("normalizeHabitScheduleType & isDuplicateKeyError", () => {
  it("normalizes schedule types safely", () => {
    expect(normalizeHabitScheduleType("weekly_target")).toBe("weekly_target");
    expect(normalizeHabitScheduleType("fixed_days")).toBe("fixed_days");
    expect(normalizeHabitScheduleType("unknown")).toBe("fixed_days");
    expect(normalizeHabitScheduleType(null)).toBe("fixed_days");
  });

  it("detects Postgres unique violation code 23505", () => {
    expect(isDuplicateKeyError({ code: "23505" })).toBe(true);
    expect(isDuplicateKeyError({ code: "23503" })).toBe(false);
    expect(isDuplicateKeyError(null)).toBe(false);
  });
});

describe("mapHabitError", () => {
  it("maps offline state and fetch errors to offline kind", () => {
    const offline = mapHabitError({ code: "500" }, "create", false);
    expect(offline.kind).toBe("offline");
    expect(offline.message).toMatch(/offline/i);

    const fetchErr = mapHabitError(new TypeError("Failed to fetch"), "checkin", true);
    expect(fetchErr.kind).toBe("offline");
  });

  it("maps 23505, 23503, 23514, and 42501 without leaking raw DB messages", () => {
    const dupCheckin = mapHabitError(
      { code: "23505", message: "duplicate key value violates unique constraint habit_logs_user_id" },
      "checkin",
    );
    expect(dupCheckin.kind).toBe("error");
    expect(dupCheckin.message).toMatch(/already saved/i);
    expect(dupCheckin.message).not.toContain("habit_logs");

    const fkLinks = mapHabitError(
      { code: "23503", message: "violates foreign key constraint habit_goals_goal_id_user_id_fkey" },
      "links",
    );
    expect(fkLinks.kind).toBe("error");
    expect(fkLinks.message).toMatch(/selected goals are no longer available/i);
    expect(fkLinks.message).not.toContain("habit_goals");

    const checkErr = mapHabitError(
      { code: "23514", message: "violates check constraint habits_check" },
      "update",
    );
    expect(checkErr.kind).toBe("error");
    expect(checkErr.message).toMatch(/title and schedule/i);
    expect(checkErr.message).not.toContain("habits_check");

    const rlsErr = mapHabitError({ code: "42501" }, "archive");
    expect(rlsErr.kind).toBe("error");
    expect(rlsErr.message).toMatch(/session may have expired/i);
  });

  it("provides plain-English fallbacks for every action", () => {
    for (const action of [
      "create",
      "update",
      "delete",
      "archive",
      "restore",
      "links",
      "checkin",
    ] as const) {
      const mapped = mapHabitError({ message: "raw internal pg trace" }, action);
      expect(mapped.kind).toBe("error");
      expect(mapped.message).not.toContain("raw internal pg trace");
    }
  });
});
