export default function GoalsLoading() {
  return (
    <section aria-label="Loading goals" className="space-y-8">
      <div className="flex items-start justify-between gap-6 border-b border-border pb-6">
        <div className="space-y-3">
          <div className="h-7 w-28 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-96 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-32 animate-pulse rounded-md bg-muted" />
          <div className="h-9 w-28 animate-pulse rounded-md bg-muted" />
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="h-9 w-72 animate-pulse rounded-lg bg-muted" />
        <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
      </div>

      <div className="space-y-8">
        {[0, 1].map((group) => (
          <div key={group} className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-3 w-3 animate-pulse rounded-full bg-muted" />
                <div className="h-5 w-40 animate-pulse rounded-md bg-muted" />
              </div>
              <div className="h-7 w-24 animate-pulse rounded-md bg-muted" />
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="h-44 animate-pulse rounded-xl bg-muted" />
              <div className="h-44 animate-pulse rounded-xl bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
