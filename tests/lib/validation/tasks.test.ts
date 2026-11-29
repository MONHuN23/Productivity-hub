import { describe, expect, it } from "vitest";

import {
  buildQuickToggleUpdate,
  getQuickToggleNextStatus,
  mapTaskError,
  normalizeTaskPriority,
  normalizeTaskStatus,
  quickProjectTaskSchema,
  resolveTaskCompletedAt,
  TASK_MILESTONE_LABEL_MAX,
  TASK_TITLE_MAX,
  taskSchema,
} from "@/lib/validation/tasks";

const GOAL_UUID = "11111111-1111-4111-8111-111111111111";
const PROJECT_UUID = "22222222-2222-4222-8222-222222222222";

describe("taskSchema", () => {
  it("accepts valid standalone, goal-linked, and project-linked tasks and trims inputs", () => {
    const standalone = taskSchema.safeParse({
      title: "  Review weekly budget  ",
      status: "todo",
      priority: "medium",
      due_date: "",
      goal_id: "",
      project_id: null,
      milestone_label: "   ",
    });

    expect(standalone.success).toBe(true);
    if (standalone.success) {
      expect(standalone.data).toEqual({
        title: "Review weekly budget",
        status: "todo",
        priority: "medium",
        due_date: null,
        goal_id: null,
        project_id: null,
        milestone_label: null,
      });
    }

    const projectTask = taskSchema.safeParse({
      title: "Draft launch announcement",
      status: "in_progress",
      priority: "high",
      due_date: "2026-12-01",
      goal_id: GOAL_UUID,
      project_id: PROJECT_UUID,
      milestone_label: "  M2: Launch  ",
    });

    expect(projectTask.success).toBe(true);
    if (projectTask.success) {
      expect(projectTask.data.due_date).toBe("2026-12-01");
      expect(projectTask.data.goal_id).toBe(GOAL_UUID);
      expect(projectTask.data.project_id).toBe(PROJECT_UUID);
      expect(projectTask.data.milestone_label).toBe("M2: Launch");
    }
  });

  it("enforces DB CHECK limits on title, status, priority, due_date, UUIDs, and milestone_label", () => {
    expect(
      taskSchema.safeParse({
        title: "   ",
        status: "todo",
        priority: "low",
        due_date: null,
        goal_id: null,
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "a".repeat(TASK_TITLE_MAX + 1),
        status: "todo",
        priority: "low",
        due_date: null,
        goal_id: null,
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "Valid title",
        status: "cancelled",
        priority: "medium",
        due_date: null,
        goal_id: null,
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "Valid title",
        status: "done",
        priority: "urgent",
        due_date: null,
        goal_id: null,
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "Valid title",
        status: "todo",
        priority: "medium",
        due_date: "2026-02-30",
        goal_id: null,
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "Valid title",
        status: "todo",
        priority: "medium",
        due_date: "2026-12-01T10:00:00Z",
        goal_id: null,
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "Valid title",
        status: "todo",
        priority: "medium",
        due_date: null,
        goal_id: "not-a-uuid",
        project_id: null,
        milestone_label: null,
      }).success,
    ).toBe(false);

    expect(
      taskSchema.safeParse({
        title: "Valid title",
        status: "todo",
        priority: "medium",
        due_date: null,
        goal_id: null,
        project_id: null,
        milestone_label: "m".repeat(TASK_MILESTONE_LABEL_MAX + 1),
      }).success,
    ).toBe(false);
  });
});

describe("quickProjectTaskSchema", () => {
  it("requires a valid project UUID and validates optional fields", () => {
    const valid = quickProjectTaskSchema.safeParse({
      title: "  Wire API endpoint  ",
      priority: "high",
      due_date: "2026-12-10",
      project_id: PROJECT_UUID,
      milestone_label: "  Phase 1  ",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.title).toBe("Wire API endpoint");
      expect(valid.data.milestone_label).toBe("Phase 1");
    }

    const invalidProject = quickProjectTaskSchema.safeParse({
      title: "Wire API endpoint",
      priority: "medium",
      due_date: null,
      project_id: "bad-id",
      milestone_label: null,
    });
    expect(invalidProject.success).toBe(false);
  });
});

describe("task normalizers and completed_at toggle helpers", () => {
  it("normalizes unknown status and priority values safely", () => {
    expect(normalizeTaskStatus("in_progress")).toBe("in_progress");
    expect(normalizeTaskStatus("done")).toBe("done");
    expect(normalizeTaskStatus("archived")).toBe("archived");
    expect(normalizeTaskStatus("unexpected")).toBe("todo");
    expect(normalizeTaskStatus(null)).toBe("todo");

    expect(normalizeTaskPriority("high")).toBe("high");
    expect(normalizeTaskPriority("low")).toBe("low");
    expect(normalizeTaskPriority("unexpected")).toBe("medium");
    expect(normalizeTaskPriority(undefined)).toBe("medium");
  });

  it("sets, preserves, and clears completed_at cleanly", () => {
    const fixedNow = "2026-11-29T22:00:00.000Z";
    const previousCompleted = "2026-11-20T09:30:00.000Z";

    expect(resolveTaskCompletedAt("done", null, fixedNow)).toBe(fixedNow);
    expect(resolveTaskCompletedAt("done", previousCompleted, fixedNow)).toBe(
      previousCompleted,
    );
    expect(resolveTaskCompletedAt("todo", previousCompleted, fixedNow)).toBeNull();
    expect(
      resolveTaskCompletedAt("in_progress", previousCompleted, fixedNow),
    ).toBeNull();
    expect(
      resolveTaskCompletedAt("archived", previousCompleted, fixedNow),
    ).toBeNull();
  });

  it("toggles tasks between done and todo with matching completed_at updates", () => {
    const fixedNow = "2026-11-29T22:15:00.000Z";

    expect(getQuickToggleNextStatus("todo")).toBe("done");
    expect(getQuickToggleNextStatus("in_progress")).toBe("done");
    expect(getQuickToggleNextStatus("archived")).toBe("done");
    expect(getQuickToggleNextStatus("done")).toBe("todo");

    expect(buildQuickToggleUpdate("todo", null, fixedNow)).toEqual({
      status: "done",
      completed_at: fixedNow,
    });
    expect(buildQuickToggleUpdate("done", fixedNow, fixedNow)).toEqual({
      status: "todo",
      completed_at: null,
    });
  });
});

describe("mapTaskError", () => {
  it("maps offline, Postgres error codes, and auth errors to safe plain English", () => {
    expect(mapTaskError(null, "create", false).kind).toBe("offline");
    expect(
      mapTaskError(new TypeError("Failed to fetch"), "toggle", true).kind,
    ).toBe("offline");

    const fkErr = mapTaskError(
      { code: "23503", message: "tasks_project_id_user_id_fkey" },
      "create",
      true,
    );
    expect(fkErr.kind).toBe("error");
    expect(fkErr.message).not.toContain("fkey");
    expect(fkErr.message.toLowerCase()).toContain("goal or project");

    const checkErr = mapTaskError(
      { code: "23514", message: "tasks_status_check" },
      "update",
      true,
    );
    expect(checkErr.message).not.toContain("tasks_status_check");

    const uuidErr = mapTaskError(
      { code: "22P02", message: "invalid input syntax for type uuid" },
      "update",
      true,
    );
    expect(uuidErr.message).not.toContain("22P02");

    const rlsErr = mapTaskError({ code: "42501" }, "delete", true);
    expect(rlsErr.message.toLowerCase()).toContain("session");

    const fallback = mapTaskError(
      { message: "raw postgres stack trace" },
      "delete",
      true,
    );
    expect(fallback.message).not.toContain("stack trace");
  });
});
