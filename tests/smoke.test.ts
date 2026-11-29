import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("bootstrap smoke test", () => {
  it("merges Tailwind classes with cn()", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("ignores falsy class values", () => {
    expect(cn("text-sm", false && "hidden", undefined, null, "font-medium")).toBe(
      "text-sm font-medium",
    );
  });
});
