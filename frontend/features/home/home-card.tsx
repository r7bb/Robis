import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';

/**
 * Every time shown on Home, in one style: the body face, small, muted, with
 * even-width figures and never broken over two lines. A time that matters
 * more (a meeting under way) says so with a word beside it, not a style of
 * its own.
 */
export const HOME_TIME = 'whitespace-nowrap text-xs tabular-nums text-muted';

/**
 * The dot that gives a quiet header its card's colour: the tint's name
 * colour, bright on dark schemes and a mid-tone on light ones, so it shows
 * on the raised surface in every theme. Written out in full so Tailwind's
 * scanner finds every class.
 */
const TINT_DOTS: Record<Tint, string> = {
  lime: 'bg-tint-lime-name',
  coral: 'bg-tint-coral-name',
  sky: 'bg-tint-sky-name',
  sage: 'bg-tint-sage-name',
  amber: 'bg-tint-amber-name',
  lilac: 'bg-tint-lilac-name',
};

/**
 * The frame of each Today card on the home: a header holding its title and
 * something beside it (a count, a link), then the card's rows. The header
 * sits on the card's own raised surface, the title in the content colour
 * after a small dot in the card's tint, and the aside muted. Only a card
 * that needs action is filled: its header becomes a band in its tint, with
 * the title and aside in the band's ink, so at most one card on the page
 * calls for attention. The card is as tall as its rows, so none is ever
 * cut in half; a long list shows its first few and offers the rest
 * (`MoreToggle`).
 */
export function HomeCard({
  id,
  title,
  tint,
  filled = false,
  aside,
  children,
}: {
  id: string;
  title: string;
  /** The card's colour, from `WIDGET_TINTS`. */
  tint: Tint;
  /** Something waits on you here: the header is a band in the card's tint. */
  filled?: boolean;
  /** Beside the title: a count, a link. Takes the header's colour, so it sets none of its own. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { block, ink } = TINT_CLASSES[tint];
  const header = filled ? `${block} ${ink}` : 'text-muted';
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 overflow-hidden rounded-xl border border-line/70 bg-raised"
    >
      <div
        className={`flex min-h-11 min-w-0 items-center justify-between gap-3 px-4 py-2.5 ${header}`}
      >
        <h2
          id={id}
          className={`flex shrink-0 items-center gap-2 text-sm font-semibold ${filled ? '' : 'text-content'}`}
        >
          {filled ? null : (
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full ${TINT_DOTS[tint]}`}
            />
          )}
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
