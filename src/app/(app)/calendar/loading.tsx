export default function CalendarLoading() {
  return (
    <section aria-label="Loading calendar" className="space-y-6">
      <div className="space-y-2.5 border-b border-border pb-6">
        <div className="h-7 w-32 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-96 animate-pulse rounded-md bg-muted" />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23.5rem]">
        {/* Hairline Month Grid Skeleton */}
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-3.5">
            <div className="h-6 w-40 animate-pulse rounded-md bg-muted" />
            <div className="h-8 w-36 animate-pulse rounded-lg border border-border/60 bg-muted/60" />
          </div>

          <div className="grid grid-cols-7 border-b border-border/60 bg-muted/25">
            {Array.from({ length: 7 }, (_, index) => (
              <div key={index} className="flex justify-center py-2.5">
                <div className="h-3 w-7 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {Array.from({ length: 35 }, (_, index) => (
              <div
                key={index}
                className="flex h-28 flex-col justify-between border-b border-r border-border/50 p-2.5 [&:nth-child(7n)]:border-r-0 [&:nth-last-child(-n+7)]:border-b-0"
              >
                <div className="h-5 w-5 animate-pulse rounded-full bg-muted/70" />
                <div className="flex items-center justify-between">
                  <div className="h-4 w-10 animate-pulse rounded-full bg-muted/50" />
                  <div className="h-3 w-4 animate-pulse rounded bg-muted/50" />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-border/60 bg-muted/15 px-5 py-2.5">
            <div className="h-3 w-64 animate-pulse rounded bg-muted/70" />
            <div className="h-3 w-40 animate-pulse rounded bg-muted/70" />
          </div>
        </div>

        {/* Selected Day Panel Skeleton */}
        <div className="space-y-6 rounded-xl border border-border/80 bg-card p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-4">
            <div className="space-y-2">
              <div className="h-5 w-44 animate-pulse rounded bg-muted" />
              <div className="h-3.5 w-28 animate-pulse rounded bg-muted/70" />
            </div>
            <div className="h-9 w-9 animate-pulse rounded-full bg-muted" />
          </div>

          <div className="space-y-2.5">
            <div className="h-3.5 w-24 animate-pulse rounded bg-muted" />
            <div className="h-12 w-full animate-pulse rounded-lg bg-muted/50" />
            <div className="h-12 w-full animate-pulse rounded-lg bg-muted/50" />
            <div className="h-9 w-full animate-pulse rounded-md bg-muted/40" />
          </div>

          <div className="space-y-2.5 border-t border-border/60 pt-5">
            <div className="h-3.5 w-20 animate-pulse rounded bg-muted" />
            <div className="h-12 w-full animate-pulse rounded-lg bg-muted/50" />
          </div>

          <div className="space-y-2.5 border-t border-border/60 pt-5">
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-28 animate-pulse rounded bg-muted" />
              <div className="h-3.5 w-20 animate-pulse rounded bg-muted/70" />
            </div>
            <div className="h-14 w-full animate-pulse rounded-lg bg-muted/50" />
          </div>
        </div>
      </div>
    </section>
  );
}
