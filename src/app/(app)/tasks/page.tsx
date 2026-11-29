import type { Metadata } from "next";

import { SectionPlaceholder } from "@/components/layout/SectionPlaceholder";

export const metadata: Metadata = {
  title: "Tasks — ProductivityHub",
};

export default function TasksPage() {
  return (
    <SectionPlaceholder
      title="Tasks"
      description="Capture actionable work, set due dates and priorities, and connect tasks to goals or projects."
      upcomingNote="Task lists and quick-add controls will appear here in the next milestone."
    />
  );
}
