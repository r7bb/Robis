import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';

/**
 * The frame of each Today card on the home: a band in the card's own tint
 * holding its title and something beside it (a count, a link), then the
 * card's rows on the plain panel. Only the band is coloured: the title and
 * the aside take its ink, and nothing else is written in a tint. The card
 * is as tall as its rows, so none is ever cut in half; a long list shows
 * its first few and offers the rest (`MoreToggle`).
 */
export function HomeCard({
  id,
  title,
  tint,
  aside,
  children,
}: {
  id: string;
  title: string;
  /** The card's colour, from `WIDGET_TINTS`. */
  tint: Tint;
  /** Beside the title: a count, a link. Written in the band's ink, so it sets no colour of its own. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { block, ink } = TINT_CLASSES[tint];
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 overflow-hidden rounded-xl border border-line/70 bg-raised"
    >
      <div
        className={`flex min-h-11 min-w-0 items-center justify-between gap-3 px-4 py-2.5 ${block} ${ink}`}
      >
        <h2 id={id} className="shrink-0 text-sm font-semibold">
          {title}
        </h2>
        {aside}
      </div>
      <div className="p-4">{children}</div>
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

/** Under a list cut short: the rest on asking, and back to the first few. */
export function MoreToggle({
  open,
  more,
  onToggle,
}: {
  open: boolean;
  /** How many are held back. */
  more: number;
  onToggle: () => void;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      // Its words on the card's edge; a finger's height on a phone.
      className="-ml-3 mt-1 inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1.5"
    >
      {open ? t('home.showFewer') : t('home.showMore', { count: more })}
    </button>
  );
}
