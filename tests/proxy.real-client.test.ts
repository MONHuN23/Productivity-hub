import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "@/proxy";

/**
 * Same proxy, real @supabase/ssr client. Logged-out cases need no network:
 * without a usable session cookie getClaims() returns no claims locally.
 * `fetch` is stubbed to fail, so any network call would show up as an error.
 */

const fetchSpy = vi.fn(async () => {
  throw new Error("network disabled in tests");
});

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubGlobal("fetch", fetchSpy);
  fetchSpy.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function request(path: string, cookie?: string) {
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: cookie ? { cookie } : undefined,
  });
}

describe("proxy with the real Supabase client", () => {
  it("redirects a logged-out visit to / to /login without any network call", async () => {
    const response = await proxy(request("/"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("treats a malformed session cookie as logged out", async () => {
    const response = await proxy(request("/goals", "sb-test-auth-token=not-a-session"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fgoals");
  });

  it("lets a logged-out visitor open /login", async () => {
    const response = await proxy(request("/login"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
