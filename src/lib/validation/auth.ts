import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 8;

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const signupSchema = z
  .object({
    email: z
      .string()
      .trim()
      .min(1, "Enter your email address.")
      .email("Enter a valid email address."),
    password: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      )
      .max(128, "Password must be 128 characters or fewer."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export type SignupInput = z.infer<typeof signupSchema>;

export type AuthErrorKind = "offline" | "error";

export type MappedAuthError = {
  readonly kind: AuthErrorKind;
  readonly message: string;
};

type ErrorLike = {
  readonly code?: string;
  readonly status?: number;
  readonly message?: string;
  readonly name?: string;
};

function isNetworkFailure(err: ErrorLike | null | undefined, isOnline: boolean): boolean {
  if (!isOnline) return true;
  if (!err) return false;
  if (err.name === "AuthRetryableFetchError" || err.status === 0) return true;
  const msg = (err.message ?? "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed")
  );
}

/**
 * Maps Supabase Auth errors and thrown exceptions to safe, plain-English UI
 * messages without leaking raw provider messages or stack traces.
 */
export function mapAuthError(
  error: unknown,
  context: "login" | "signup" | "signout",
  isOnline = true,
): MappedAuthError {
  const err =
    typeof error === "object" && error !== null ? (error as ErrorLike) : null;

  if (isNetworkFailure(err, isOnline)) {
    return {
      kind: "offline",
      message:
        "You appear to be offline or the connection was interrupted. Check your internet connection and try again.",
    };
  }

  const code = (err?.code ?? "").toLowerCase();
  const msg = (err?.message ?? "").toLowerCase();

  if (context === "login") {
    if (
      code === "invalid_credentials" ||
      msg.includes("invalid login credentials")
    ) {
      return {
        kind: "error",
        message: "Email or password is incorrect. Please try again.",
      };
    }
    if (code === "email_not_confirmed" || msg.includes("email not confirmed")) {
      return {
        kind: "error",
        message:
          "Please confirm your email address using the link we sent before signing in.",
      };
    }
    if (code === "over_request_rate_limit" || err?.status === 429) {
      return {
        kind: "error",
        message: "Too many sign-in attempts. Please wait a moment and try again.",
      };
    }
    return {
      kind: "error",
      message: "Unable to sign in right now. Please try again.",
    };
  }

  if (context === "signup") {
    if (
      code === "user_already_exists" ||
      code === "email_exists" ||
      msg.includes("already registered")
    ) {
      return {
        kind: "error",
        message:
          "An account with this email already exists. Try signing in instead.",
      };
    }
    if (code === "weak_password" || msg.includes("password")) {
      return {
        kind: "error",
        message: `Choose a stronger password with at least ${MIN_PASSWORD_LENGTH} characters.`,
      };
    }
    if (code === "over_email_send_rate_limit" || err?.status === 429) {
      return {
        kind: "error",
        message: "Too many attempts. Please wait a moment and try again.",
      };
    }
    return {
      kind: "error",
      message: "Unable to create your account right now. Please try again.",
    };
  }

  return {
    kind: "error",
    message: "Unable to sign out right now. Please try again.",
  };
}
