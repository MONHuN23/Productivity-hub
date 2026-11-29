export default function ProjectDetailLoading() {
  return (
    <section aria-label="Loading project hub" className="space-y-7">
      <div className="space-y-4 border-b border-border pb-6">
        <div className="h-4 w-28 animate-pulse rounded-md bg-muted" />
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-3">
            <div className="h-7 w-64 animate-pulse rounded-md bg-muted" />
            <div className="flex items-center gap-2">
              <div className="h-5 w-20 animate-pulse rounded-full bg-muted" />
              <div className="h-5 w-32 animate-pulse rounded-full bg-muted" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
            <div className="h-8 w-28 animate-pulse rounded-md bg-muted" />
          </div>
        </div>
        <div className="h-24 animate-pulse rounded-xl border border-border bg-muted/60" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <div className="h-32 animate-pulse rounded-xl border border-border bg-muted/60" />
          <div className="space-y-2.5">
            <div className="h-6 w-44 animate-pulse rounded-md bg-muted" />
            <div className="h-18 animate-pulse rounded-xl border border-border bg-muted/60" />
            <div className="h-18 animate-pulse rounded-xl border border-border bg-muted/60" />
          </div>
        </div>
        <div className="h-56 animate-pulse rounded-xl border border-dashed border-border bg-muted/40" />
      </div>
    </section>
  );
}
