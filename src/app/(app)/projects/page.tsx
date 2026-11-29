import type { Metadata } from "next";

import { SectionPlaceholder } from "@/components/layout/SectionPlaceholder";

export const metadata: Metadata = {
  title: "Projects — ProductivityHub",
};

export default function ProjectsPage() {
  return (
    <SectionPlaceholder
      title="Projects"
      description="Group multi-step work by milestone and sync tasks safely with project documents."
      upcomingNote="Project workspaces and AI-assisted document sync will appear here in upcoming milestones."
    />
  );
}
