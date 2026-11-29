"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, WifiOff } from "lucide-react";

import { APP_HOME_PATH, LOGIN_PATH } from "@/lib/auth/routes";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  MIN_PASSWORD_LENGTH,
  mapAuthError,
  signupSchema,
  type AuthErrorKind,
} from "@/lib/validation/auth";

type FieldErrors = {
  email?: string;
  password?: string;
  confirmPassword?: string;
};

type FormBanner = {
  kind: AuthErrorKind;
  message: string;
};

export function SignupForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<FormBanner | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<
    string | null
  >(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncOnlineState = () => setIsOffline(!navigator.onLine);
    syncOnlineState();
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);
    return () => {
      window.removeEventListener("online", syncOnlineState);
      window.removeEventListener("offline", syncOnlineState);
    };
  }, []);

  async function submitSignup() {
    setFieldErrors({});
    setBanner(null);

    const parsed = signupSchema.safeParse({ email, password, confirmPassword });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "email" && !nextErrors.email) nextErrors.email = issue.message;
        if (key === "password" && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
        if (key === "confirmPassword" && !nextErrors.confirmPassword) {
          nextErrors.confirmPassword = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setBanner(mapAuthError(null, "signup", false));
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const emailRedirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/callback`
          : undefined;

      const { data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: emailRedirectTo ? { emailRedirectTo } : undefined,
      });

      if (error) {
        setBanner(mapAuthError(error, "signup", navigator.onLine));
        setIsSubmitting(false);
        return;
      }

      if (data.session) {
        router.replace(APP_HOME_PATH);
        router.refresh();
        return;
      }

      setPendingConfirmationEmail(parsed.data.email);
      setIsSubmitting(false);
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setBanner(mapAuthError(error, "signup", online));
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitSignup();
  }

  if (pendingConfirmationEmail) {
    return (
      <section aria-labelledby="confirm-heading" className="space-y-6">
        <div className="flex items-start gap-3 rounded-lg border border-border bg-card px-5 py-5">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <div className="space-y-2">
            <h1
              id="confirm-heading"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              Check your email
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              We sent a confirmation link to{" "}
              <span className="font-medium text-foreground">
                {pendingConfirmationEmail}
              </span>
              . Open the link to finish setting up your account, then sign in.
            </p>
          </div>
        </div>

        <Link
          href={LOGIN_PATH}
          className="inline-flex items-center justify-center rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Back to sign in
        </Link>
      </section>
    );
  }

  const showOfflineBanner = isOffline || banner?.kind === "offline";

  return (
    <section aria-labelledby="signup-heading" className="space-y-8">
      <div className="space-y-2">
        <h1
          id="signup-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          Create your account
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Set up your private workspace for goals, habits, tasks, and projects.
        </p>
      </div>

      {showOfflineBanner ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-border bg-secondary/70 px-4 py-3 text-sm text-foreground"
        >
          <WifiOff
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex-1 space-y-2">
            <p className="font-medium">No internet connection</p>
            <p className="text-muted-foreground">
              {banner?.kind === "offline"
                ? banner.message
                : "You are currently offline. Reconnect to the internet to create an account."}
            </p>
            <button
              type="button"
              onClick={() => void submitSignup()}
              disabled={isSubmitting}
              className="inline-flex items-center rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              Try again
            </button>
          </div>
        </div>
      ) : null}

      {banner && banner.kind === "error" ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <p>{banner.message}</p>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-2">
          <label
            htmlFor="signup-email"
            className="block text-sm font-medium text-foreground"
          >
            Email
          </label>
          <input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={isSubmitting}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={
              fieldErrors.email ? "signup-email-error" : undefined
            }
            placeholder="you@example.com"
            className="w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.email ? (
            <p id="signup-email-error" className="text-xs text-destructive">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="signup-password"
            className="block text-sm font-medium text-foreground"
          >
            Password
          </label>
          <input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            disabled={isSubmitting}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={
              fieldErrors.password
                ? "signup-password-error"
                : "signup-password-hint"
            }
            placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            className="w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.password ? (
            <p id="signup-password-error" className="text-xs text-destructive">
              {fieldErrors.password}
            </p>
          ) : (
            <p
              id="signup-password-hint"
              className="text-xs text-muted-foreground"
            >
              Use at least {MIN_PASSWORD_LENGTH} characters.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="signup-confirm-password"
            className="block text-sm font-medium text-foreground"
          >
            Confirm password
          </label>
          <input
            id="signup-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            disabled={isSubmitting}
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (fieldErrors.confirmPassword) {
                setFieldErrors((prev) => ({
                  ...prev,
                  confirmPassword: undefined,
                }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={
              fieldErrors.confirmPassword
                ? "signup-confirm-password-error"
                : undefined
            }
            placeholder="Re-enter your password"
            className="w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.confirmPassword ? (
            <p
              id="signup-confirm-password-error"
              className="text-xs text-destructive"
            >
              {fieldErrors.confirmPassword}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Creating account…</span>
            </>
          ) : (
            <span>Create account</span>
          )}
        </button>
      </form>

      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={LOGIN_PATH}
          className="font-medium text-foreground underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Sign in
        </Link>
      </p>
    </section>
  );
}
