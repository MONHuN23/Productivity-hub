export default function DashboardLoading() {
  return (
    <section aria-label="Loading dashboard" className="space-y-8">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-2.5">
          <div className="h-7 w-36 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-64 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
      </div>

      {/* Today Panel Skeleton */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="h-5 w-20 animate-pulse rounded-md bg-muted" />
          <div className="h-3.5 w-72 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-xl bg-muted" />
          <div className="h-64 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>

      {/* Progress Overview Skeleton */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="h-5 w-36 animate-pulse rounded-md bg-muted" />
          <div className="h-3.5 w-80 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </section>
  );
}
