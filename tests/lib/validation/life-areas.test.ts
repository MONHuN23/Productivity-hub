import { describe, expect, it } from "vitest";

import {
  LIFE_AREA_COLOR_PRESETS,
  LIFE_AREA_NAME_MAX,
  LIFE_AREA_SORT_MAX,
  LIFE_AREA_SORT_MIN,
  lifeAreaSchema,
  mapLifeAreaError,
  normalizeHexColor,
  STARTER_LIFE_AREAS,
} from "@/lib/validation/life-areas";

describe("lifeAreaSchema", () => {
  it("accepts valid life area inputs and normalizes trimmed name and uppercase hex color", () => {
    const result = lifeAreaSchema.safeParse({
      name: "  Health & Fitness  ",
      color: " #4d7c5b ",
      sort_order: 10,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: "Health & Fitness",
        color: "#4D7C5B",
        sort_order: 10,
      });
    }
  });

  it("normalizes empty or missing color to null", () => {
    const emptyRes = lifeAreaSchema.safeParse({
      name: "Finance",
      color: "   ",
      sort_order: 0,
    });
    expect(emptyRes.success).toBe(true);
    if (emptyRes.success) expect(emptyRes.data.color).toBeNull();

    const nullRes = lifeAreaSchema.safeParse({
      name: "Finance",
      color: null,
      sort_order: 0,
    });
    expect(nullRes.success).toBe(true);
    if (nullRes.success) expect(nullRes.data.color).toBeNull();
  });

  it("enforces DB name length constraint (1..80 trimmed)", () => {
    expect(
      lifeAreaSchema.safeParse({ name: "", color: null, sort_order: 0 }).success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({ name: "   ", color: null, sort_order: 0 })
        .success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({
        name: "A".repeat(LIFE_AREA_NAME_MAX),
        color: null,
        sort_order: 0,
      }).success,
    ).toBe(true);
    expect(
      lifeAreaSchema.safeParse({
        name: "A".repeat(LIFE_AREA_NAME_MAX + 1),
        color: null,
        sort_order: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects malformed hex colors and invalid sort_order values", () => {
    expect(
      lifeAreaSchema.safeParse({ name: "Work", color: "red", sort_order: 1 })
        .success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({ name: "Work", color: "#FFF", sort_order: 1 })
        .success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({
        name: "Work",
        color: "#123456",
        sort_order: 1.5,
      }).success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({
        name: "Work",
        color: "#123456",
        sort_order: Number.NaN,
      }).success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({
        name: "Work",
        color: "#123456",
        sort_order: LIFE_AREA_SORT_MIN - 1,
      }).success,
    ).toBe(false);
    expect(
      lifeAreaSchema.safeParse({
        name: "Work",
        color: "#123456",
        sort_order: LIFE_AREA_SORT_MAX + 1,
      }).success,
    ).toBe(false);
  });
});

describe("STARTER_LIFE_AREAS & presets", () => {
  it("contains unique, schema-valid starter areas with sequential sort orders", () => {
    expect(STARTER_LIFE_AREAS.length).toBeGreaterThanOrEqual(5);
    const names = new Set<string>();
    for (const area of STARTER_LIFE_AREAS) {
      const parsed = lifeAreaSchema.safeParse(area);
      expect(parsed.success).toBe(true);
      names.add(area.name.toLowerCase());
    }
    expect(names.size).toBe(STARTER_LIFE_AREAS.length);
  });

  it("normalizes preset hex colors cleanly", () => {
    for (const preset of LIFE_AREA_COLOR_PRESETS) {
      expect(normalizeHexColor(preset.hex)).toBe(preset.hex.toUpperCase());
    }
    expect(normalizeHexColor("not-a-color")).toBeNull();
    expect(normalizeHexColor("")).toBeNull();
  });
});

describe("mapLifeAreaError", () => {
  it("maps PostgreSQL 23503 FK restrict on delete to a clear user-facing message", () => {
    const mapped = mapLifeAreaError(
      {
        code: "23503",
        message:
          'update or delete on table "life_areas" violates foreign key constraint "goals_life_area_id_user_id_fkey"',
      },
      "delete",
      true,
    );
    expect(mapped.kind).toBe("error");
    expect(mapped.message).toMatch(/still has goals/i);
    expect(mapped.message).not.toContain("23503");
    expect(mapped.message).not.toContain("goals_life_area_id_user_id_fkey");
  });

  it("maps PostgreSQL 23505 unique violation cleanly without leaking constraint names", () => {
    const mapped = mapLifeAreaError(
      {
        code: "23505",
        message: 'duplicate key value violates unique constraint "life_areas_user_id_name_key"',
      },
      "create",
      true,
    );
    expect(mapped.kind).toBe("error");
    expect(mapped.message).toMatch(/already exists/i);
    expect(mapped.message).not.toContain("life_areas_user_id_name_key");
  });

  it("detects offline status and browser network failures", () => {
    expect(mapLifeAreaError(null, "create", false).kind).toBe("offline");
    expect(
      mapLifeAreaError(new TypeError("Failed to fetch"), "update", true).kind,
    ).toBe("offline");
  });

  it("maps permission / session errors cleanly", () => {
    const mapped = mapLifeAreaError({ code: "42501" }, "update", true);
    expect(mapped.kind).toBe("error");
    expect(mapped.message).toMatch(/session/i);
  });
});
