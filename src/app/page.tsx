import { CheckCircle2 } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-8 py-16">
      <section
        aria-labelledby="app-title"
        className="w-full rounded-xl border border-border bg-card p-8 text-card-foreground shadow-sm"
      >
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Phase 1 Desktop Prototype</span>
        </div>

        <h1 id="app-title" className="text-3xl font-semibold tracking-tight">
          ProductivityHub
        </h1>

        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          Foundation scaffold is running. Database schema, authentication, and
          Life OS screens will land in the next milestones.
        </p>
      </section>
    </main>
  );
}
