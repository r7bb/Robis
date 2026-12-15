import type { ReactNode } from 'react';

/**
 * The frame of each Today card on the home: a title, something beside it
 * (a count, a link), and the card's rows, which scroll inside the card
 * when the home is held to one screen.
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
      // `glance-card`: on a large screen the card fills its cell in the home's
      // one-screen grid and its rows scroll inside it (home.css).
      className="glance-card min-w-0 rounded-xl border border-line/70 bg-raised p-5 shadow-card sm:p-6"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h2 id={id} className="shrink-0 text-base font-semibold tracking-tight text-content">
          {title}
        </h2>
        {aside}
      </div>
      <div className="glance-card-body mt-3">{children}</div>
    </section>
  );
}

/** Three grey rows while a card's list is on its way. */
export function CardLoading() {
  return (
    <div aria-hidden="true" className="space-y-2">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-9 rounded-lg bg-content/[0.04] motion-safe:animate-pulse" />
      ))}
    </div>
  );
}
