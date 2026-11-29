import Link from "next/link";

export function SectionPlaceholder({
  title,
  description,
  upcomingNote,
  actionHref,
  actionLabel,
}: {
  readonly title: string;
  readonly description: string;
  readonly upcomingNote: string;
  readonly actionHref?: string;
  readonly actionLabel?: string;
}) {
  return (
    <section aria-labelledby="section-heading" className="space-y-8">
      <header className="space-y-2 border-b border-border pb-6">
        <h1
          id="section-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          {title}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </header>

      <div className="rounded-lg border border-dashed border-border bg-card/60 px-6 py-8">
        <p className="text-sm font-medium text-foreground">Nothing here yet</p>
        <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
          {upcomingNote}
        </p>

        {actionHref && actionLabel ? (
          <div className="mt-5">
            <Link
              href={actionHref}
              className="inline-flex items-center rounded-md border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {actionLabel}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
