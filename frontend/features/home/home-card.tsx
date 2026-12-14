import type { ReactNode } from 'react';

/**
 * The frame of each Today card on the home: a title, something beside it
 * (a count, a link), and the card's rows, shown whole.
 */
export function HomeCard({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  /** Beside the title: a count, a link. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 rounded-2xl border border-line bg-raised p-5 shadow-[0_12px_40px_rgb(8_9_12/0.45)] sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-base font-semibold text-content">
          {title}
        </h2>
        {aside}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Three grey rows while a card's list is on its way. */
export function CardLoading() {
  return (
    <div aria-hidden="true" className="space-y-2">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-9 animate-pulse rounded-lg bg-surface/70" />
      ))}
    </div>
  );
}
