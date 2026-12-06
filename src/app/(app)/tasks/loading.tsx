export default function TasksLoading() {
  return (
    <section aria-label="Loading tasks" className="space-y-7">
      <div className="flex items-start justify-between gap-6 border-b border-border pb-6">
        <div className="space-y-3">
          <div className="h-7 w-24 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-96 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-9 w-28 animate-pulse rounded-md bg-muted" />
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="h-9 w-96 animate-pulse rounded-lg bg-muted" />
          <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-3">
          <div className="h-12 animate-pulse rounded-md bg-muted" />
          <div className="h-12 animate-pulse rounded-md bg-muted" />
          <div className="h-12 animate-pulse rounded-md bg-muted" />
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="h-5 w-28 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-16 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="space-y-2.5">
          {[0, 1].map((accordion) => (
            <div
              key={accordion}
              className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5"
            >
              <div className="flex items-center gap-3">
                <div className="h-4 w-4 animate-pulse rounded bg-muted" />
                <div className="h-4 w-44 animate-pulse rounded bg-muted" />
                <div className="h-3.5 w-32 animate-pulse rounded bg-muted" />
              </div>
              <div className="h-7 w-24 animate-pulse rounded-md bg-muted" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <div className="h-5 w-36 animate-pulse rounded-md bg-muted" />
        <div className="space-y-2">
          {[0, 1].map((row) => (
            <div
              key={row}
              className="h-16 animate-pulse rounded-xl border border-border bg-muted/60"
            />
          ))}
        </div>
      </div>
    </section>
  );
}
