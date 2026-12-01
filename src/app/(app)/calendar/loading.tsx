export default function CalendarLoading() {
  return (
    <section aria-label="Loading calendar" className="space-y-6">
      <div className="space-y-3 border-b border-border pb-6">
        <div className="h-7 w-32 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-96 animate-pulse rounded-md bg-muted" />
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 35 }, (_, index) => (
              <div
                key={index}
                className="h-20 animate-pulse rounded-md bg-muted/60"
              />
            ))}
          </div>
        </div>
        <div className="h-96 animate-pulse rounded-xl border border-border bg-muted/60" />
      </div>
    </section>
  );
}
