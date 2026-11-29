"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, WifiOff } from "lucide-react";

import {
  APP_HOME_PATH,
  SIGNUP_PATH,
  sanitizeNextPath,
} from "@/lib/auth/routes";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  loginSchema,
  mapAuthError,
  type AuthErrorKind,
} from "@/lib/validation/auth";

type FieldErrors = {
  email?: string;
  password?: string;
};

type FormBanner = {
  kind: AuthErrorKind;
  message: string;
};

export function LoginForm({
  nextPath,
  initialNotice,
}: {
  readonly nextPath: string | null;
  readonly initialNotice: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<FormBanner | null>(
    initialNotice ? { kind: "error", message: initialNotice } : null,
  );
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

  async function submitCredentials() {
    setFieldErrors({});
    setBanner(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "email" && !nextErrors.email) nextErrors.email = issue.message;
        if (key === "password" && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setBanner(mapAuthError(null, "login", false));
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (error) {
        const mapped = mapAuthError(error, "login", navigator.onLine);
        setBanner(mapped);
        setIsSubmitting(false);
        return;
      }

      const target = sanitizeNextPath(nextPath) ?? APP_HOME_PATH;
      router.replace(target);
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setBanner(mapAuthError(error, "login", online));
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCredentials();
  }

  const showOfflineBanner = isOffline || banner?.kind === "offline";

  return (
    <section aria-labelledby="login-heading" className="space-y-8">
      <div className="space-y-2">
        <h1
          id="login-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          Sign in
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Enter your email and password to open your workspace.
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
                : "You are currently offline. Reconnect to the internet to sign in."}
            </p>
            <button
              type="button"
              onClick={() => void submitCredentials()}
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
            htmlFor="login-email"
            className="block text-sm font-medium text-foreground"
          >
            Email
          </label>
          <input
            id="login-email"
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
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            placeholder="you@example.com"
            className="w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.email ? (
            <p id="login-email-error" className="text-xs text-destructive">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-foreground"
          >
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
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
              fieldErrors.password ? "login-password-error" : undefined
            }
            placeholder="Enter your password"
            className="w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          />
          {fieldErrors.password ? (
            <p id="login-password-error" className="text-xs text-destructive">
              {fieldErrors.password}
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
              <span>Signing in…</span>
            </>
          ) : (
            <span>Sign in</span>
          )}
        </button>
      </form>

      <p className="text-sm text-muted-foreground">
        New to ProductivityHub?{" "}
        <Link
          href={SIGNUP_PATH}
          className="font-medium text-foreground underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Create an account
        </Link>
      </p>
    </section>
  );
}
