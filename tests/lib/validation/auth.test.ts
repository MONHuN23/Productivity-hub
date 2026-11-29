import { describe, expect, it } from "vitest";

import {
  MIN_PASSWORD_LENGTH,
  loginSchema,
  mapAuthError,
  signupSchema,
} from "@/lib/validation/auth";

describe("loginSchema", () => {
  it("accepts a trimmed email and non-empty password", () => {
    const result = loginSchema.safeParse({
      email: "  alex@example.com ",
      password: "secret",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("alex@example.com");
    }
  });

  it("rejects invalid email and empty password", () => {
    const result = loginSchema.safeParse({ email: "not-an-email", password: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.issues.map((issue) => issue.path[0]);
      expect(fields).toContain("email");
      expect(fields).toContain("password");
    }
  });
});

describe("signupSchema", () => {
  it("accepts valid email and matching passwords of minimum length", () => {
    const password = "a".repeat(MIN_PASSWORD_LENGTH);
    const result = signupSchema.safeParse({
      email: "alex@example.com",
      password,
      confirmPassword: password,
    });
    expect(result.success).toBe(true);
  });

  it("rejects short passwords and mismatched confirmation", () => {
    const result = signupSchema.safeParse({
      email: "alex@example.com",
      password: "short",
      confirmPassword: "different",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.issues.map((issue) => issue.path[0]);
      expect(fields).toContain("password");
      expect(fields).toContain("confirmPassword");
    }
  });
});

describe("mapAuthError", () => {
  it("returns an offline error when offline or on fetch failure", () => {
    expect(mapAuthError(null, "login", false).kind).toBe("offline");
    expect(
      mapAuthError(new TypeError("Failed to fetch"), "signup", true).kind,
    ).toBe("offline");
    expect(
      mapAuthError({ name: "AuthRetryableFetchError", status: 0 }, "login", true)
        .kind,
    ).toBe("offline");
  });

  it("maps invalid credentials to a safe plain-English message", () => {
    const mapped = mapAuthError(
      { code: "invalid_credentials", message: "Invalid login credentials" },
      "login",
      true,
    );
    expect(mapped.kind).toBe("error");
    expect(mapped.message).toContain("Email or password is incorrect");
  });

  it("never leaks raw Supabase or internal error messages", () => {
    const rawSecret = "SQLSTATE 42501 internal stack trace detail";
    const mapped = mapAuthError({ message: rawSecret }, "login", true);
    expect(mapped.kind).toBe("error");
    expect(mapped.message).not.toContain(rawSecret);
    expect(mapped.message).not.toContain("42501");
  });
});
