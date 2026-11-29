import { describe, expect, it } from "vitest";

import {
  DEFAULT_USER_SETTINGS,
  detectBrowserTimezone,
  getSupportedTimezones,
  isValidIanaTimezone,
  normalizeAiProvider,
  normalizeWeekStartsOn,
  settingsSchema,
} from "@/lib/validation/settings";

describe("settingsSchema", () => {
  it("accepts valid user_settings values", () => {
    const result = settingsSchema.safeParse({
      timezone: "Europe/Budapest",
      week_starts_on: 1,
      ai_provider: "gemini",
    });
    expect(result.success).toBe(true);
  });

  it("accepts Sunday start and OpenAI provider", () => {
    const result = settingsSchema.safeParse({
      timezone: "America/New_York",
      week_starts_on: 0,
      ai_provider: "openai",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid IANA timezones, week_starts_on, and ai_provider", () => {
    expect(
      settingsSchema.safeParse({
        ...DEFAULT_USER_SETTINGS,
        timezone: "Mars/Olympus_Mons",
      }).success,
    ).toBe(false);

    expect(
      settingsSchema.safeParse({
        ...DEFAULT_USER_SETTINGS,
        week_starts_on: 2,
      }).success,
    ).toBe(false);

    expect(
      settingsSchema.safeParse({
        ...DEFAULT_USER_SETTINGS,
        ai_provider: "anthropic",
      }).success,
    ).toBe(false);
  });
});

describe("timezone helpers", () => {
  it("validates IANA timezones and respects the 64-char DB limit", () => {
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("Europe/London")).toBe(true);
    expect(isValidIanaTimezone("")).toBe(false);
    expect(isValidIanaTimezone("a".repeat(65))).toBe(false);
    expect(isValidIanaTimezone("Not/A_Real_Zone")).toBe(false);
  });

  it("returns a sorted list containing UTC and any valid extra timezone", () => {
    const list = getSupportedTimezones("Europe/Budapest");
    expect(list).toContain("UTC");
    expect(list).toContain("Europe/Budapest");
  });

  it("detects a valid runtime timezone", () => {
    const detected = detectBrowserTimezone();
    expect(isValidIanaTimezone(detected)).toBe(true);
  });

  it("normalizes DB values safely", () => {
    expect(normalizeWeekStartsOn(0)).toBe(0);
    expect(normalizeWeekStartsOn(1)).toBe(1);
    expect(normalizeWeekStartsOn(99)).toBe(1);
    expect(normalizeAiProvider("openai")).toBe("openai");
    expect(normalizeAiProvider("gemini")).toBe("gemini");
    expect(normalizeAiProvider("unknown")).toBe("gemini");
  });
});
