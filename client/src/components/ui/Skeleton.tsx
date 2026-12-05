export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

/** A grid of card-shaped placeholders shown while content loads. */
export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading" className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="surface flex flex-col gap-3 p-6">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="mt-2 h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      ))}
    </div>
  );
}

/** Table-shaped placeholder rows shown while a list of records loads. */
export function TableSkeleton({ rows = 6, columns = 5, label = 'Loading' }: { rows?: number; columns?: number; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="table-wrap">
      <div className="flex gap-4 border-b border-night-border px-4 py-3">
        {Array.from({ length: columns }, (_, i) => <Skeleton key={i} className="h-3 flex-1" />)}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-4 border-b border-night-border/60 px-4 py-4 last:border-0">
          <Skeleton className="h-8 w-8 flex-none rounded-full" />
          {Array.from({ length: columns - 1 }, (_, i) => <Skeleton key={i} className="h-4 flex-1" />)}
        </div>
      ))}
      <span className="sr-only">{label}…</span>
    </div>
  );
}
