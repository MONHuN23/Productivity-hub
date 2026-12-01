export default function GoalDetailLoading() {
  return (
    <section aria-label="Loading goal hub" className="space-y-8">
      <div className="space-y-5 border-b border-border pb-6">
        <div className="h-4 w-28 animate-pulse rounded-md bg-muted" />

        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-3">
            <div className="h-8 w-72 animate-pulse rounded-md bg-muted" />
            <div className="flex flex-wrap items-center gap-2">
              <div className="h-5 w-20 animate-pulse rounded-full bg-muted" />
              <div className="h-5 w-28 animate-pulse rounded-full bg-muted" />
              <div className="h-5 w-36 animate-pulse rounded-full bg-muted" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="h-9 w-24 animate-pulse rounded-md bg-muted" />
            <div className="h-9 w-24 animate-pulse rounded-md bg-muted" />
            <div className="h-9 w-28 animate-pulse rounded-md bg-muted" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/60" />
          <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/60" />
        </div>
      </div>

      {/* Linked Projects Section Skeleton */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="h-6 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-8 w-28 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-14 animate-pulse rounded-xl border border-border bg-muted/50" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/60" />
          <div className="h-36 animate-pulse rounded-xl border border-border bg-muted/60" />
        </div>
      </div>

      {/* Standalone Tasks Section Skeleton */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="h-6 w-44 animate-pulse rounded-md bg-muted" />
          <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-24 animate-pulse rounded-xl border border-border bg-muted/50" />
        <div className="space-y-2.5">
          <div className="h-16 animate-pulse rounded-xl border border-border bg-muted/60" />
          <div className="h-16 animate-pulse rounded-xl border border-border bg-muted/60" />
        </div>
      </div>

      {/* Linked Habits Section Skeleton */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="h-6 w-36 animate-pulse rounded-md bg-muted" />
          <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-14 animate-pulse rounded-xl border border-border bg-muted/50" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="h-40 animate-pulse rounded-xl border border-border bg-muted/60" />
          <div className="h-40 animate-pulse rounded-xl border border-border bg-muted/60" />
        </div>
      </div>
    </section>
  );
}
