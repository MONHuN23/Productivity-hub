import type { Metadata } from "next";

import { SectionPlaceholder } from "@/components/layout/SectionPlaceholder";

export const metadata: Metadata = {
  title: "Dashboard — ProductivityHub",
};

export default function DashboardPage() {
  return (
    <SectionPlaceholder
      title="Dashboard"
      description="Your daily overview of today's tasks, active habits, and goal progress."
      upcomingNote="Your workspace is ready. You can configure your timezone, week start day, and AI provider in Settings now; live Today summaries arrive once Goals, Habits, and Tasks are in place."
      actionHref="/settings"
      actionLabel="Review Settings"
    />
  );
}
