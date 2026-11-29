export default function SettingsLoading() {
  return (
    <section aria-label="Loading settings" className="space-y-8">
      <div className="space-y-3 border-b border-border pb-6">
        <div className="h-7 w-32 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-80 animate-pulse rounded-md bg-muted" />
      </div>

      <div className="space-y-8">
        <div className="space-y-3">
          <div className="h-4 w-24 animate-pulse rounded-md bg-muted" />
          <div className="h-10 w-full max-w-md animate-pulse rounded-md bg-muted" />
        </div>
        <div className="space-y-3 border-t border-border pt-8">
          <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
          <div className="grid max-w-md grid-cols-2 gap-3">
            <div className="h-16 animate-pulse rounded-md bg-muted" />
            <div className="h-16 animate-pulse rounded-md bg-muted" />
          </div>
        </div>
        <div className="space-y-3 border-t border-border pt-8">
          <div className="h-4 w-28 animate-pulse rounded-md bg-muted" />
          <div className="grid max-w-md grid-cols-2 gap-3">
            <div className="h-20 animate-pulse rounded-md bg-muted" />
            <div className="h-20 animate-pulse rounded-md bg-muted" />
          </div>
        </div>
      </div>
    </section>
  );
}
