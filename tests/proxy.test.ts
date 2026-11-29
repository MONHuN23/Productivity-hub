import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { config, proxy } from "@/proxy";

/**
 * Proxy wiring tests with a fake Supabase client: they control what
 * getClaims() returns and when setAll() fires (a token refresh), offline.
 */

type CookieWrite = { name: string; value: string; options: Record<string, unknown> };
type FakeCookieMethods = {
  getAll: () => { name: string; value: string }[];
  setAll: (cookies: CookieWrite[], headers: Record<string, string>) => void;
};

const fake = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getSession: vi.fn(),
  lastCookieMethods: null as FakeCookieMethods | null,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: FakeCookieMethods }) => {
    fake.lastCookieMethods = options.cookies;
    return { auth: { getClaims: fake.getClaims, getSession: fake.getSession } };
  },
}));

const USER_CLAIMS = { sub: "11111111-1111-4111-8111-111111111111", role: "authenticated" };
const signedIn = () => ({ data: { claims: USER_CLAIMS, header: {}, signature: new Uint8Array() }, error: null });
const signedOut = () => ({ data: null, error: null });

const REFRESHED_COOKIE: CookieWrite = {
  name: "sb-test-auth-token",
  value: "base64-refreshed",
  options: { path: "/", sameSite: "lax", httpOnly: false, maxAge: 34_560_000 },
};
const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
};

/** Simulates a token refresh during getClaims(): the library writes cookies through setAll first. */
function refreshThen(result: ReturnType<typeof signedIn>) {
  return async () => {
    fake.lastCookieMethods?.setAll([REFRESHED_COOKIE], NO_CACHE_HEADERS);
    return result;
  };
}

function request(path: string, cookie?: string) {
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: cookie ? { cookie } : undefined,
  });
}

const isPassThrough = (response: Response) => response.headers.get("x-middleware-next") === "1";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  fake.getClaims.mockReset();
  fake.getSession.mockReset();
  fake.lastCookieMethods = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("proxy redirects", () => {
  it("redirects a logged-out visit to / to /login, uncached", async () => {
    fake.getClaims.mockResolvedValue(signedOut());
    const response = await proxy(request("/"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("keeps the requested page in next", async () => {
    fake.getClaims.mockResolvedValue(signedOut());
    const response = await proxy(request("/goals?view=all"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fgoals%3Fview%3Dall");
  });

  it("does not turn a //host path into an open redirect", async () => {
    fake.getClaims.mockResolvedValue(signedOut());
    const response = await proxy(request("http://localhost:3000//evil.example/x"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("keeps a logged-in user on this origin for a dot-segment next (History §2)", async () => {
    fake.getClaims.mockResolvedValue(signedIn());
    const response = await proxy(request("/login?next=/.//evil.example/login"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("lets a logged-out visitor open /login", async () => {
    fake.getClaims.mockResolvedValue(signedOut());
    expect(isPassThrough(await proxy(request("/login")))).toBe(true);
  });

  it("lets a logged-in user through a protected page", async () => {
    fake.getClaims.mockResolvedValue(signedIn());
    expect(isPassThrough(await proxy(request("/goals")))).toBe(true);
  });

  it("sends a logged-in user away from /login to a safe next", async () => {
    fake.getClaims.mockResolvedValue(signedIn());
    const response = await proxy(request("/login?next=%2Ftasks"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/tasks");
  });

  it("never redirects API routes, even logged out", async () => {
    fake.getClaims.mockResolvedValue(signedOut());
    expect(isPassThrough(await proxy(request("/api/documents/analyze")))).toBe(true);
  });
});

describe("proxy fails closed", () => {
  it("treats a getClaims error as logged out", async () => {
    fake.getClaims.mockResolvedValue({ data: null, error: new Error("invalid JWT") });
    expect((await proxy(request("/tasks"))).headers.get("location")).toContain("/login");
  });

  it("treats a thrown getClaims (network failure) as logged out", async () => {
    fake.getClaims.mockRejectedValue(new TypeError("fetch failed"));
    expect((await proxy(request("/tasks"))).headers.get("location")).toContain("/login");
  });

  it.each([
    ["the anon role", { sub: USER_CLAIMS.sub, role: "anon" }],
    ["a missing sub", { role: "authenticated" }],
    ["an empty sub", { sub: "", role: "authenticated" }],
  ])("rejects claims with %s", async (_label, claims) => {
    fake.getClaims.mockResolvedValue({ data: { claims, header: {}, signature: new Uint8Array() }, error: null });
    expect((await proxy(request("/tasks"))).headers.get("location")).toContain("/login");
  });

  it("decides access with getClaims, never getSession", async () => {
    fake.getClaims.mockResolvedValue(signedIn());
    await proxy(request("/goals"));
    expect(fake.getClaims).toHaveBeenCalledTimes(1);
    expect(fake.getSession).not.toHaveBeenCalled();
  });
});

describe("proxy session refresh", () => {
  it("writes refreshed cookies and no-cache headers on a pass-through response", async () => {
    fake.getClaims.mockImplementation(refreshThen(signedIn()));
    const response = await proxy(request("/goals", "sb-test-auth-token=base64-old"));

    expect(isPassThrough(response)).toBe(true);
    expect(response.cookies.get(REFRESHED_COOKIE.name)?.value).toBe(REFRESHED_COOKIE.value);
    expect(response.headers.get("cache-control")).toBe(NO_CACHE_HEADERS["Cache-Control"]);
    // The refreshed token is also forwarded to Server Components on this request.
    expect(response.headers.get("x-middleware-request-cookie")).toContain("base64-refreshed");
  });

  it("keeps refreshed cookies on a redirect, so the single-use refresh token is not lost", async () => {
    fake.getClaims.mockImplementation(refreshThen(signedIn()));
    const response = await proxy(request("/login", "sb-test-auth-token=base64-old"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/");
    expect(response.cookies.get(REFRESHED_COOKIE.name)?.value).toBe(REFRESHED_COOKIE.value);
  });

  it("passes cookie clears through on a redirect to /login", async () => {
    fake.getClaims.mockImplementation(async () => {
      fake.lastCookieMethods?.setAll([{ name: "sb-test-auth-token", value: "", options: { path: "/", maxAge: 0 } }], {});
      return signedOut();
    });
    const response = await proxy(request("/tasks", "sb-test-auth-token=base64-revoked"));

    expect(response.headers.get("location")).toContain("/login");
    expect(response.headers.get("set-cookie")).toMatch(/sb-test-auth-token=;.*Max-Age=0/i);
  });
});

describe("proxy matcher", () => {
  it.each(["/", "/goals", "/login", "/signup", "/auth/confirm", "/api/documents/analyze", "/projects/abc/tasks"])(
    "runs on %s",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    },
  );

  it.each([
    "/_next/static/chunks/main.js",
    "/_next/image?url=%2Flogo.png&w=64&q=75",
    "/_next/webpack-hmr",
    "/favicon.ico",
    "/logo.svg",
    "/images/hero.webp",
  ])("skips %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});
