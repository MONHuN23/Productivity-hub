import { afterEach, describe, expect, it, vi } from "vitest";

import { EnvValidationError, parsePublicEnv } from "@/lib/env";

const VALID = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test123",
};

function errorOf(fn: () => unknown): EnvValidationError {
  try {
    fn();
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error("expected EnvValidationError");
}

describe("parsePublicEnv", () => {
  it("maps valid variables to camelCase fields", () => {
    expect(parsePublicEnv(VALID)).toEqual({
      supabaseUrl: "https://abcdefghijklmnop.supabase.co",
      supabasePublishableKey: "sb_publishable_test123",
    });
  });

  it("trims surrounding whitespace", () => {
    const env = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: `  ${VALID.NEXT_PUBLIC_SUPABASE_URL}\n`,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ` ${VALID.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY} `,
    });
    expect(env.supabaseUrl).toBe(VALID.NEXT_PUBLIC_SUPABASE_URL);
    expect(env.supabasePublishableKey).toBe(VALID.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  });

  it("names every missing or blank variable", () => {
    const error = errorOf(() => parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "   " }));
    expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_URL: is required");
    expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: is required");
  });

  it.each([
    ["http on a remote host", "http://abcdefghijklmnop.supabase.co"],
    ["not a URL", "abcdefghijklmnop.supabase.co"],
    ["embedded credentials", "https://user:pass@abcdefghijklmnop.supabase.co"],
    ["another scheme", "ftp://abcdefghijklmnop.supabase.co"],
  ])("rejects a URL with %s", (_label, url) => {
    expect(() => parsePublicEnv({ ...VALID, NEXT_PUBLIC_SUPABASE_URL: url })).toThrow(EnvValidationError);
  });

  it.each(["http://localhost:54321", "http://127.0.0.1:54321", "http://[::1]:54321"])(
    "accepts plain http for the local Supabase stack (%s)",
    (url) => {
      expect(parsePublicEnv({ ...VALID, NEXT_PUBLIC_SUPABASE_URL: url }).supabaseUrl).toBe(url);
    },
  );

  it.each([
    ["a secret key", "sb_secret_abc123"],
    ["a legacy JWT key", "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"],
    ["an arbitrary string", "anon"],
  ])("rejects %s in the publishable key variable", (_label, key) => {
    const error = errorOf(() => parsePublicEnv({ ...VALID, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }));
    expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: must be a Supabase publishable key");
  });

  it("never echoes the rejected values in the error message", () => {
    const error = errorOf(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://leaky-host-value.example",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_DO_NOT_PRINT",
      }),
    );
    expect(error.message).not.toContain("leaky-host-value");
    expect(error.message).not.toContain("DO_NOT_PRINT");
  });
});

describe("getPublicEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reads the NEXT_PUBLIC_* variables from process.env", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", VALID.NEXT_PUBLIC_SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", VALID.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const { getPublicEnv } = await import("@/lib/env");
    expect(getPublicEnv().supabaseUrl).toBe(VALID.NEXT_PUBLIC_SUPABASE_URL);
  });

  it("fails fast when process.env is incomplete", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const { getPublicEnv, EnvValidationError: FreshError } = await import("@/lib/env");
    expect(() => getPublicEnv()).toThrow(FreshError);
  });
});
