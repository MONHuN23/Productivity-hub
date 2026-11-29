import type { Metadata } from "next";

import { SectionPlaceholder } from "@/components/layout/SectionPlaceholder";

export const metadata: Metadata = {
  title: "Habits — ProductivityHub",
};

export default function HabitsPage() {
  return (
    <SectionPlaceholder
      title="Habits"
      description="Build steady routines with fixed-day or weekly-target schedules linked to your goals."
      upcomingNote="Habit tracking and streak calculations will appear here in the next milestone."
    />
  );
}
