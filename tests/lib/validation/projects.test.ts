import { describe, expect, it } from "vitest";

import {
  isValidUuid,
  mapProjectError,
  normalizeProjectStatus,
  PROJECT_TITLE_MAX,
  projectGoalLinkSchema,
  projectSchema,
} from "@/lib/validation/projects";

const GOAL_UUID = "11111111-1111-4111-8111-111111111111";
const PROJECT_UUID = "22222222-2222-4222-8222-222222222222";
const AREA_UUID = "33333333-3333-4333-8333-333333333333";

describe("isValidUuid", () => {
  it("accepts valid UUIDs and rejects malformed route segments", () => {
    expect(isValidUuid(GOAL_UUID)).toBe(true);
    expect(isValidUuid(`  ${AREA_UUID.toUpperCase()}  `)).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid("")).toBe(false);
    expect(isValidUuid("11111111-1111-4111-8111-11111111111")).toBe(false);
  });
});

describe("projectSchema", () => {
  it("accepts valid projects with or without optional links and trims title", () => {
    const minimal = projectSchema.safeParse({
      title: "  Portfolio Refresh  ",
      status: "active",
      target_date: "",
      goal_id: "",
      life_area_id: null,
    });
    expect(minimal.success).toBe(true);
    if (minimal.success) {
      expect(minimal.data).toEqual({
        title: "Portfolio Refresh",
        status: "active",
        target_date: null,
        goal_id: null,
        life_area_id: null,
      });
    }

    const linked = projectSchema.safeParse({
      title: "Launch V1",
      status: "completed",
      target_date: "2026-12-31",
      goal_id: GOAL_UUID,
      life_area_id: AREA_UUID,
    });
    expect(linked.success).toBe(true);
    if (linked.success) {
      expect(linked.data.goal_id).toBe(GOAL_UUID);
      expect(linked.data.life_area_id).toBe(AREA_UUID);
      expect(linked.data.target_date).toBe("2026-12-31");
    }
  });

  it("enforces DB CHECK limits on title, status, target_date, and optional UUIDs", () => {
    expect(
      projectSchema.safeParse({
        title: "   ",
        status: "active",
        target_date: null,
        goal_id: null,
        life_area_id: null,
      }).success,
    ).toBe(false);

    expect(
      projectSchema.safeParse({
        title: "p".repeat(PROJECT_TITLE_MAX + 1),
        status: "active",
        target_date: null,
        goal_id: null,
        life_area_id: null,
      }).success,
    ).toBe(false);

    expect(
      projectSchema.safeParse({
        title: "Valid Project",
        status: "paused",
        target_date: null,
        goal_id: null,
        life_area_id: null,
      }).success,
    ).toBe(false);

    expect(
      projectSchema.safeParse({
        title: "Valid Project",
        status: "active",
        target_date: "2026-02-29",
        goal_id: null,
        life_area_id: null,
      }).success,
    ).toBe(false);

    expect(
      projectSchema.safeParse({
        title: "Valid Project",
        status: "active",
        target_date: null,
        goal_id: "invalid-goal",
        life_area_id: null,
      }).success,
    ).toBe(false);

    expect(
      projectSchema.safeParse({
        title: "Valid Project",
        status: "active",
        target_date: null,
        goal_id: null,
        life_area_id: "invalid-area",
      }).success,
    ).toBe(false);
  });
});

describe("projectGoalLinkSchema", () => {
  it("accepts a valid link pair and allows unlinking via null, empty string, or undefined", () => {
    const linked = projectGoalLinkSchema.safeParse({
      project_id: `  ${PROJECT_UUID}  `,
      goal_id: `  ${GOAL_UUID}  `,
    });
    expect(linked.success).toBe(true);
    if (linked.success) {
      expect(linked.data).toEqual({
        project_id: PROJECT_UUID,
        goal_id: GOAL_UUID,
      });
    }

    for (const unlinkValue of [null, "", "   ", undefined]) {
      const unlinked = projectGoalLinkSchema.safeParse({
        project_id: PROJECT_UUID,
        goal_id: unlinkValue,
      });
      expect(unlinked.success).toBe(true);
      if (unlinked.success) {
        expect(unlinked.data).toEqual({
          project_id: PROJECT_UUID,
          goal_id: null,
        });
      }
    }
  });

  it("rejects invalid project_id or invalid goal_id", () => {
    const badProject = projectGoalLinkSchema.safeParse({
      project_id: "not-a-uuid",
      goal_id: GOAL_UUID,
    });
    expect(badProject.success).toBe(false);
    if (!badProject.success) {
      expect(badProject.error.issues[0]?.message).toBe(
        "Select a valid project.",
      );
    }

    expect(
      projectGoalLinkSchema.safeParse({
        project_id: "",
        goal_id: null,
      }).success,
    ).toBe(false);

    expect(
      projectGoalLinkSchema.safeParse({
        project_id: PROJECT_UUID,
        goal_id: "bad-goal",
      }).success,
    ).toBe(false);
  });
});

describe("normalizeProjectStatus", () => {
  it("normalizes known statuses and defaults unknown values to active", () => {
    expect(normalizeProjectStatus("active")).toBe("active");
    expect(normalizeProjectStatus("completed")).toBe("completed");
    expect(normalizeProjectStatus("archived")).toBe("archived");
    expect(normalizeProjectStatus("other")).toBe("active");
    expect(normalizeProjectStatus(null)).toBe("active");
  });
});

describe("mapProjectError", () => {
  it("maps offline, Postgres error codes, and auth errors to safe plain English", () => {
    expect(mapProjectError(null, "create", false).kind).toBe("offline");
    expect(
      mapProjectError(new TypeError("Load failed"), "update", true).kind,
    ).toBe("offline");

    const fkErr = mapProjectError(
      { code: "23503", message: "projects_goal_id_user_id_fkey" },
      "update",
      true,
    );
    expect(fkErr.kind).toBe("error");
    expect(fkErr.message).not.toContain("fkey");

    const checkErr = mapProjectError({ code: "23514" }, "create", true);
    expect(checkErr.message).toContain("project details");

    const uuidErr = mapProjectError({ code: "22P02" }, "delete", true);
    expect(uuidErr.message).not.toContain("22P02");

    const authErr = mapProjectError({ status: 401 }, "delete", true);
    expect(authErr.message.toLowerCase()).toContain("session");

    const fallback = mapProjectError(
      { message: "raw internal pg detail" },
      "create",
      true,
    );
    expect(fallback.message).not.toContain("internal pg");
  });
});
