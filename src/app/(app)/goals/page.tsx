import type { Metadata } from "next";

import { SectionPlaceholder } from "@/components/layout/SectionPlaceholder";

export const metadata: Metadata = {
  title: "Goals — ProductivityHub",
};

export default function GoalsPage() {
  return (
    <SectionPlaceholder
      title="Goals"
      description="Organize your long-term goals by life area and track automatic or manual progress."
      upcomingNote="Life Areas and Goal management are scheduled next. Once available, you will be able to add starter areas, create goals, and link habits, tasks, and projects."
    />
  );
}
