import type { Metadata } from "next";

import { SectionPlaceholder } from "@/components/layout/SectionPlaceholder";

export const metadata: Metadata = {
  title: "Calendar — ProductivityHub",
};

export default function CalendarPage() {
  return (
    <SectionPlaceholder
      title="Calendar"
      description="View your month at a glance with tasks and habit check-ins aligned to your local timezone."
      upcomingNote="The desktop month calendar will appear here after Goals, Habits, and Tasks are built. You can set your timezone and Monday/Sunday week start in Settings now."
      actionHref="/settings"
      actionLabel="Configure Calendar Preferences"
    />
  );
}
