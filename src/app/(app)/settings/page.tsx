import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SettingsForm } from "@/components/settings/SettingsForm";
import { LOGIN_PATH } from "@/lib/auth/routes";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DEFAULT_USER_SETTINGS,
  isValidIanaTimezone,
  normalizeAiProvider,
  normalizeWeekStartsOn,
  type UserSettingsFormValues,
} from "@/lib/validation/settings";

export const metadata: Metadata = {
  title: "Settings — ProductivityHub",
};

export default async function SettingsPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(LOGIN_PATH);
  }

  let initialSettings: UserSettingsFormValues = DEFAULT_USER_SETTINGS;
  let hasSavedRow = false;
  let loadError: string | null = null;

  try {
    const { data, error } = await supabase
      .from("user_settings")
      .select("timezone, week_starts_on, ai_provider")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      loadError =
        "We could not read your saved preferences right now. You can reload or save new values below.";
    } else if (data) {
      hasSavedRow = true;
      initialSettings = {
        timezone: isValidIanaTimezone(data.timezone)
          ? data.timezone
          : DEFAULT_USER_SETTINGS.timezone,
        week_starts_on: normalizeWeekStartsOn(data.week_starts_on),
        ai_provider: normalizeAiProvider(data.ai_provider),
      };
    }
  } catch {
    loadError =
      "We could not reach the server to load your settings. Check your connection and reload.";
  }

  return (
    <SettingsForm
      initialSettings={initialSettings}
      hasSavedRow={hasSavedRow}
      loadError={loadError}
      userEmail={user.email ?? null}
    />
  );
}
