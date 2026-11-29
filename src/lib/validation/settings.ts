import { z } from "zod";

export const AI_PROVIDERS = ["gemini", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const WEEK_START_VALUES = [1, 0] as const;
export type WeekStartsOn = (typeof WEEK_START_VALUES)[number];

export type UserSettingsFormValues = {
  readonly timezone: string;
  readonly week_starts_on: WeekStartsOn;
  readonly ai_provider: AiProvider;
};

export const DEFAULT_USER_SETTINGS: UserSettingsFormValues = {
  timezone: "UTC",
  week_starts_on: 1,
  ai_provider: "gemini",
};

const FALLBACK_TIMEZONES: readonly string[] = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/Madrid",
  "Europe/Warsaw",
  "Europe/Istanbul",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Pacific/Auckland",
];

/**
 * Validates that a string is a recognized IANA timezone identifier using Intl.
 */
export function isValidIanaTimezone(value: string): boolean {
  if (value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const settingsSchema = z.object({
  timezone: z
    .string()
    .trim()
    .min(1, "Select a timezone.")
    .max(64, "Timezone identifier is too long.")
    .refine(isValidIanaTimezone, "Select a valid IANA timezone."),
  week_starts_on: z.union([z.literal(0), z.literal(1)], {
    error: "Choose Monday or Sunday as the start of your week.",
  }),
  ai_provider: z.enum(AI_PROVIDERS, {
    error: "Choose a supported AI provider.",
  }),
});

/**
 * Detects the current runtime's IANA timezone, falling back to "UTC".
 */
export function detectBrowserTimezone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof detected === "string" && isValidIanaTimezone(detected)) {
      return detected;
    }
  } catch {
    // Fall back to UTC if Intl is unavailable or restricted.
  }
  return "UTC";
}

/**
 * Returns a sorted list of IANA timezones supported by the runtime, always
 * containing "UTC" and any optional extra valid timezone (e.g., saved value).
 */
export function getSupportedTimezones(include?: string): string[] {
  const set = new Set<string>();

  if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
    try {
      for (const tz of Intl.supportedValuesOf("timeZone")) {
        if (tz.length <= 64) set.add(tz);
      }
    } catch {
      for (const tz of FALLBACK_TIMEZONES) set.add(tz);
    }
  } else {
    for (const tz of FALLBACK_TIMEZONES) set.add(tz);
  }

  set.add("UTC");
  if (include && isValidIanaTimezone(include)) {
    set.add(include);
  }

  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function normalizeWeekStartsOn(value: number | null | undefined): WeekStartsOn {
  return value === 0 ? 0 : 1;
}

export function normalizeAiProvider(value: string | null | undefined): AiProvider {
  return value === "openai" ? "openai" : "gemini";
}
