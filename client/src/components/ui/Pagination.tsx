interface PaginationProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  /** What the list holds, for screen readers ("students"). */
  label?: string;
}

/** Page numbers to show: the first, the last, and a window around the current page. */
function pageList(page: number, pageCount: number): (number | 'gap')[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  pages.forEach((n, index) => {
    if (index > 0 && n - pages[index - 1] > 1) out.push('gap');
    out.push(n);
  });
  return out;
}

/** Numbered pagination: Previous, 1 2 3 …, Next. */
export function Pagination({ page, pageCount, onChange, label = 'results' }: PaginationProps) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={`Pages of ${label}`} className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
      <button type="button" className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        ‹ Prev
      </button>
      {pageList(page, pageCount).map((entry, index) =>
        entry === 'gap' ? (
          <span key={`gap-${index}`} aria-hidden="true" className="px-1 text-muted">…</span>
        ) : (
          <button
            key={entry}
            type="button"
            onClick={() => onChange(entry)}
            aria-label={`Page ${entry}`}
            aria-current={entry === page ? 'page' : undefined}
            className={`h-8 min-w-8 rounded-lg border px-2 text-sm font-medium transition ${
              entry === page ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:border-gold/40 hover:text-parchment'
            }`}
          >
            {entry}
          </button>
        ),
      )}
      <button type="button" className="btn-ghost btn-sm" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
        Next ›
      </button>
    </nav>
  );
}
