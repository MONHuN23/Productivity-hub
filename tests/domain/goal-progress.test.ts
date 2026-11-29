import { describe, expect, it } from "vitest";

import { getGoalProgress, getProjectCompletion } from "@/lib/domain/goal-progress";

describe("goal progress", () => {
  it("averages direct tasks and linked projects, excluding archived ones and double-counted tasks", () => {
    const progress = getGoalProgress({
      progressMode: "auto",
      manualProgress: null,
      tasks: [
        { status: "done" }, // 100
        { status: "in_progress" }, // 0
        { status: "archived" }, // excluded
        { status: "done", projectId: "p1" }, // counted through p1 only
      ],
      projects: [
        { id: "p1", status: "active", tasks: [{ status: "done" }, { status: "todo" }, { status: "archived" }] }, // 50
        { id: "p2", status: "archived", tasks: [{ status: "done" }] }, // excluded
      ],
    });
    expect(progress).toBe(50); // (100 + 0 + 50) / 3
  });

  it("returns 0 with nothing to average, and 0 for manual mode with no value", () => {
    expect(getGoalProgress({ progressMode: "auto", manualProgress: 80, tasks: [], projects: [] })).toBe(0);
    expect(getGoalProgress({ progressMode: "manual", manualProgress: null, tasks: [{ status: "done" }], projects: [] })).toBe(0);
    expect(getGoalProgress({ progressMode: "manual", manualProgress: 35, tasks: [], projects: [] })).toBe(35);
  });

  it("treats a completed project as 100 and an empty active project as 0", () => {
    expect(getProjectCompletion({ status: "completed", tasks: [{ status: "todo" }] })).toBe(100);
    expect(getProjectCompletion({ status: "active", tasks: [] })).toBe(0);
    expect(getProjectCompletion({ status: "active", tasks: [{ status: "done" }, { status: "todo" }, { status: "todo" }] })).toBe(33);
  });
});
