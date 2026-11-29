export default function HabitsLoading() {
  return (
    <section aria-label="Loading habits" className="space-y-6">
      <div className="flex items-start justify-between gap-6 border-b border-border pb-6">
        <div className="space-y-3">
          <div className="h-7 w-28 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-80 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-9 w-28 animate-pulse rounded-md bg-muted" />
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="h-9 w-48 animate-pulse rounded-lg bg-muted" />
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-36 animate-pulse rounded-md bg-muted" />
          <div className="h-8 w-44 animate-pulse rounded-md bg-muted" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-48 animate-pulse rounded-xl bg-muted"
          />
        ))}
      </div>
    </section>
  );
}
