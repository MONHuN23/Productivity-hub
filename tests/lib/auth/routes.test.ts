import { describe, expect, it } from "vitest";

import { buildLoginRedirect, classifyPath, getAuthRedirect, sanitizeNextPath } from "@/lib/auth/routes";

describe("classifyPath", () => {
  it.each([
    ["/login", "guest-only"],
    ["/signup", "guest-only"],
    ["/login/", "guest-only"],
    ["/auth", "public"],
    ["/auth/confirm", "public"],
    ["/api", "api"],
    ["/api/documents/analyze", "api"],
    ["/", "protected"],
    ["/goals", "protected"],
    ["/settings", "protected"],
    // Lookalikes must not inherit the public or guest-only policy.
    ["/login-help", "protected"],
    ["/signups", "protected"],
    ["/authors", "protected"],
    ["/apis", "protected"],
    ["/goals/login", "protected"],
  ] as const)("%s is %s", (pathname, expected) => {
    expect(classifyPath(pathname)).toBe(expected);
  });
});

describe("sanitizeNextPath", () => {
  it.each([
    ["/goals", "/goals"],
    ["/goals?view=all#top", "/goals?view=all#top"],
    ["/projects/123/tasks", "/projects/123/tasks"],
    ["/a/../tasks", "/tasks"],
    ["/", "/"],
  ])("keeps the same-origin path %s", (raw, expected) => {
    expect(sanitizeNextPath(raw)).toBe(expected);
  });

  it.each([
    ["missing", null],
    ["empty", ""],
    ["protocol-relative", "//evil.example"],
    ["absolute URL", "https://evil.example/goals"],
    ["javascript: URL", "javascript:alert(1)"],
    ["relative path", "goals"],
    ["backslash trick", "/\\evil.example"],
    ["tab trick", "/\t/evil.example"],
    // Dot segments collapse into a protocol-relative URL after normalization (History §2).
    ["single-dot collapse", "/.//evil.example"],
    ["double-dot collapse", "/..//evil.example"],
    ["nested double-dot collapse", "/a/..//evil.example/login"],
    ["encoded single dot", "/%2e//evil.example"],
    ["encoded double dot", "/%2E%2E//evil.example/x?y=1"],
    ["newline", "/goals\nSet-Cookie: x=1"],
    ["login loop", "/login"],
    ["signup loop", "/signup?next=/goals"],
    ["API route", "/api/documents/apply"],
    ["public route", "/auth/confirm"],
    ["over-long value", `/${"a".repeat(2048)}`],
  ])("rejects a %s value", (_label, raw) => {
    expect(sanitizeNextPath(raw)).toBeNull();
  });
});

describe("buildLoginRedirect", () => {
  it("omits next for the home page", () => {
    expect(buildLoginRedirect("/")).toBe("/login");
  });

  it("encodes the requested page and its query", () => {
    expect(buildLoginRedirect("/goals?view=all")).toBe("/login?next=%2Fgoals%3Fview%3Dall");
  });

  it("drops a requested path that would become an open redirect", () => {
    expect(buildLoginRedirect("//evil.example/x")).toBe("/login");
  });
});

describe("getAuthRedirect", () => {
  it("sends a logged-out visitor of / to /login", () => {
    expect(getAuthRedirect({ pathname: "/", search: "", isAuthenticated: false })).toBe("/login");
  });

  it("sends a logged-out visitor of a protected page to /login with next", () => {
    expect(getAuthRedirect({ pathname: "/tasks", search: "?due=today", isAuthenticated: false })).toBe(
      "/login?next=%2Ftasks%3Fdue%3Dtoday",
    );
  });

  it("lets a logged-in user through protected pages", () => {
    expect(getAuthRedirect({ pathname: "/tasks", search: "", isAuthenticated: true })).toBeNull();
  });

  it("lets a logged-out visitor open the login and signup pages", () => {
    expect(getAuthRedirect({ pathname: "/login", search: "", isAuthenticated: false })).toBeNull();
    expect(getAuthRedirect({ pathname: "/signup", search: "", isAuthenticated: false })).toBeNull();
  });

  it("sends a logged-in user away from /login to home, or to a safe next", () => {
    expect(getAuthRedirect({ pathname: "/login", search: "", isAuthenticated: true })).toBe("/");
    expect(getAuthRedirect({ pathname: "/signup", search: "?next=%2Fhabits", isAuthenticated: true })).toBe(
      "/habits",
    );
  });

  it.each(["?next=%2F%2Fevil.example", "?next=%2F.%2F%2Fevil.example", "?next=/..//evil.example/login"])(
    "ignores an unsafe next on /login (%s)",
    (search) => {
      expect(getAuthRedirect({ pathname: "/login", search, isAuthenticated: true })).toBe("/");
    },
  );

  it("never redirects API and public routes", () => {
    for (const isAuthenticated of [true, false]) {
      expect(getAuthRedirect({ pathname: "/api/documents/analyze", search: "", isAuthenticated })).toBeNull();
      expect(getAuthRedirect({ pathname: "/auth/confirm", search: "?code=x", isAuthenticated })).toBeNull();
    }
  });
});
