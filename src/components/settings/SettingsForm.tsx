"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  WifiOff,
} from "lucide-react";

import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  detectBrowserTimezone,
  getSupportedTimezones,
  settingsSchema,
  type AiProvider,
  type UserSettingsFormValues,
  type WeekStartsOn,
} from "@/lib/validation/settings";

type FieldErrors = {
  timezone?: string;
  week_starts_on?: string;
  ai_provider?: string;
};

type SaveState =
  | { kind: "idle" }
  | { kind: "saved"; message: string }
  | { kind: "error"; message: string }
  | { kind: "offline"; message: string };

const subscribeNoop = () => () => {};

function getServerTimezoneSnapshot(): string | null {
  return null;
}

function isLikelyNetworkError(error: unknown, isOnline: boolean): boolean {
  if (!isOnline) return true;
  if (typeof error !== "object" || error === null) return false;
  const msg = String((error as { message?: unknown }).message ?? "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed")
  );
}

export function SettingsForm({
  initialSettings,
  hasSavedRow: initialHasSavedRow,
  loadError,
  userEmail,
}: {
  readonly initialSettings: UserSettingsFormValues;
  readonly hasSavedRow: boolean;
  readonly loadError: string | null;
  readonly userEmail: string | null;
}) {
  const router = useRouter();
  const [hasSavedRow, setHasSavedRow] = useState(initialHasSavedRow);
  const browserTimezone = useSyncExternalStore(
    subscribeNoop,
    detectBrowserTimezone,
    getServerTimezoneSnapshot,
  );
  const [selectedTimezone, setSelectedTimezone] = useState<string | null>(
    initialHasSavedRow ? initialSettings.timezone : null,
  );
  const timezone =
    selectedTimezone ?? browserTimezone ?? initialSettings.timezone;
  const [weekStartsOn, setWeekStartsOn] = useState<WeekStartsOn>(
    initialSettings.week_starts_on,
  );
  const [aiProvider, setAiProvider] = useState<AiProvider>(
    initialSettings.ai_provider,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [isSaving, setIsSaving] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncOnline = () => setIsOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const timezoneOptions = useMemo(
    () => getSupportedTimezones(timezone),
    [timezone],
  );

  async function savePreferences() {
    setFieldErrors({});
    setSaveState({ kind: "idle" });

    const parsed = settingsSchema.safeParse({
      timezone,
      week_starts_on: weekStartsOn,
      ai_provider: aiProvider,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "timezone" && !nextErrors.timezone) {
          nextErrors.timezone = issue.message;
        }
        if (key === "week_starts_on" && !nextErrors.week_starts_on) {
          nextErrors.week_starts_on = issue.message;
        }
        if (key === "ai_provider" && !nextErrors.ai_provider) {
          nextErrors.ai_provider = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      setSaveState({
        kind: "offline",
        message:
          "You appear to be offline. Reconnect to the internet to save your settings.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase
        .from("user_settings")
        .upsert(
          {
            timezone: parsed.data.timezone,
            week_starts_on: parsed.data.week_starts_on,
            ai_provider: parsed.data.ai_provider,
          },
          { onConflict: "user_id" },
        );

      if (error) {
        const online = typeof navigator === "undefined" ? true : navigator.onLine;
        if (isLikelyNetworkError(error, online)) {
          setSaveState({
            kind: "offline",
            message:
              "Connection lost while saving. Check your internet connection and try again.",
          });
        } else {
          setSaveState({
            kind: "error",
            message: "Unable to save settings right now. Please try again.",
          });
        }
        setIsSaving(false);
        return;
      }

      setHasSavedRow(true);
      setSaveState({
        kind: "saved",
        message: "Settings saved.",
      });
      setIsSaving(false);
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      if (isLikelyNetworkError(error, online)) {
        setSaveState({
          kind: "offline",
          message:
            "Connection lost while saving. Check your internet connection and try again.",
        });
      } else {
        setSaveState({
          kind: "error",
          message: "Unable to save settings right now. Please try again.",
        });
      }
      setIsSaving(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void savePreferences();
  }

  const showOfflineBanner = isOffline || saveState.kind === "offline";

  return (
    <section aria-labelledby="settings-heading" className="space-y-8">
      <header className="space-y-2 border-b border-border pb-6">
        <h1
          id="settings-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          Settings
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Manage your local timezone, calendar week start, and preferred AI
          provider for document analysis.
        </p>
      </header>

      {loadError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium">Could not load saved settings</p>
              <p className="text-muted-foreground">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reload</span>
          </button>
        </div>
      ) : null}

      {showOfflineBanner ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-border bg-secondary/70 px-4 py-3.5 text-sm text-foreground"
        >
          <WifiOff
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex-1 space-y-2">
            <p className="font-medium">No internet connection</p>
            <p className="text-muted-foreground">
              {saveState.kind === "offline"
                ? saveState.message
                : "You are currently offline. Changes cannot be saved until you reconnect."}
            </p>
            <button
              type="button"
              onClick={() => void savePreferences()}
              disabled={isSaving}
              className="inline-flex items-center rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              Try again
            </button>
          </div>
        </div>
      ) : null}

      {!hasSavedRow && !loadError ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-border bg-card px-4 py-3.5 text-sm text-foreground"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-muted-foreground">
            No custom preferences saved yet. Default settings are pre-filled
            {browserTimezone ? ` using your browser timezone (${browserTimezone})` : ""}
            — save below to store them to your account.
          </p>
        </div>
      ) : null}

      {saveState.kind === "error" ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <p>{saveState.message}</p>
        </div>
      ) : null}

      {saveState.kind === "saved" ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <p>{saveState.message}</p>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-10">
        {userEmail ? (
          <div className="space-y-1.5 border-b border-border pb-8">
            <h2 className="text-sm font-medium text-foreground">Account</h2>
            <p className="text-sm text-muted-foreground">
              Signed in as <span className="text-foreground">{userEmail}</span>
            </p>
          </div>
        ) : null}

        <div className="space-y-3 border-b border-border pb-8">
          <div className="space-y-1">
            <label
              htmlFor="settings-timezone"
              className="block text-sm font-medium text-foreground"
            >
              Timezone
            </label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Used for &ldquo;Today&rdquo;, due dates, habit check-ins, and
              calendar alignment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              id="settings-timezone"
              name="timezone"
              value={timezone}
              disabled={isSaving}
              onChange={(event) => {
                setSelectedTimezone(event.target.value);
                setSaveState({ kind: "idle" });
                if (fieldErrors.timezone) {
                  setFieldErrors((prev) => ({ ...prev, timezone: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.timezone)}
              aria-describedby={
                fieldErrors.timezone ? "settings-timezone-error" : undefined
              }
              className="w-full max-w-md rounded-md border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>

            {browserTimezone && browserTimezone !== timezone ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setSelectedTimezone(browserTimezone);
                  setSaveState({ kind: "idle" });
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Use detected ({browserTimezone})</span>
              </button>
            ) : null}
          </div>

          {fieldErrors.timezone ? (
            <p id="settings-timezone-error" className="text-xs text-destructive">
              {fieldErrors.timezone}
            </p>
          ) : null}
        </div>

        <fieldset className="space-y-3 border-b border-border pb-8">
          <legend className="text-sm font-medium text-foreground">
            Week starts on
          </legend>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Controls weekly habit targets and the first column of the month
            calendar.
          </p>

          <div className="grid max-w-md grid-cols-2 gap-3 pt-1">
            {(
              [
                { value: 1, label: "Monday", detail: "ISO standard week" },
                { value: 0, label: "Sunday", detail: "Sunday–Saturday week" },
              ] as const
            ).map((option) => {
              const selected = weekStartsOn === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 text-sm transition-colors",
                    selected
                      ? "border-primary bg-accent/70 text-foreground"
                      : "border-border bg-card text-foreground hover:bg-accent/40",
                    isSaving && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="week_starts_on"
                    value={option.value}
                    checked={selected}
                    disabled={isSaving}
                    onChange={() => {
                      setWeekStartsOn(option.value);
                      setSaveState({ kind: "idle" });
                    }}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {option.detail}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          {fieldErrors.week_starts_on ? (
            <p className="text-xs text-destructive">
              {fieldErrors.week_starts_on}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="space-y-3 border-b border-border pb-8">
          <legend className="text-sm font-medium text-foreground">
            AI provider
          </legend>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Choose which model provider analyzes uploaded project documents. API
            keys stay on the server and are never sent to your browser.
          </p>

          <div className="grid max-w-md grid-cols-2 gap-3 pt-1">
            {(
              [
                {
                  value: "gemini",
                  label: "Gemini",
                  detail: "Default free-tier friendly provider",
                },
                {
                  value: "openai",
                  label: "OpenAI",
                  detail: "Optional server-configured provider",
                },
              ] as const
            ).map((option) => {
              const selected = aiProvider === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 text-sm transition-colors",
                    selected
                      ? "border-primary bg-accent/70 text-foreground"
                      : "border-border bg-card text-foreground hover:bg-accent/40",
                    isSaving && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="ai_provider"
                    value={option.value}
                    checked={selected}
                    disabled={isSaving}
                    onChange={() => {
                      setAiProvider(option.value);
                      setSaveState({ kind: "idle" });
                    }}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {option.detail}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          {fieldErrors.ai_provider ? (
            <p className="text-xs text-destructive">
              {fieldErrors.ai_provider}
            </p>
          ) : null}
        </fieldset>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Saving…</span>
              </>
            ) : (
              <span>Save settings</span>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
