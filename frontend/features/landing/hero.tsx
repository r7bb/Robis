import Link from 'next/link';
import { Mosaic } from './mosaic.tsx';
import { RotatingPhrase } from './rotating-phrase.tsx';
import './hero.css';

/** What the team does in Robis, one at a time after "Where your team". */
const PHRASES = [
  'ships the release',
  'fixes the bug',
  'plans the week',
  'writes the spec',
  'runs the standup',
] as const;

/**
 * The first screen: the promise on the left, what Robis is on the right,
 * and the moving mosaic across the full width under both.
 *
 * The heading's words for assistive technology are fixed ("Where your team
 * does the work"); the rolling phrase is what a sighted reader sees in its
 * place.
 */
export function Hero({
  href,
  label,
  tryIt = false,
}: {
  href: string;
  label: string;
  /** Offer a visitor the way in without an account: a sandbox for a day. */
  tryIt?: boolean;
}) {
  return (
    <section
      aria-labelledby="hero-title"
      data-dots=""
      data-hero=""
      className="relative flex flex-col pt-[clamp(6.5rem,15vh,9rem)] lg:min-h-[100svh]"
    >
      <div className="mx-auto grid w-full lg:my-auto max-w-[1400px] gap-8 px-[clamp(1rem,3vw,2.5rem)] lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <h1
          id="hero-title"
          className="text-[clamp(2.4rem,6.4vw,5.6rem)] font-semibold leading-[0.98] tracking-[-0.045em] text-content"
        >
          <span className="sr-only">Where your team does the work</span>
          <span aria-hidden="true">Where your team</span>
          <br aria-hidden="true" />
          <RotatingPhrase phrases={PHRASES} />
        </h1>

        <div className="grid gap-6 pb-2 lg:justify-self-end">
          <p className="max-w-[34ch] text-[clamp(1.1rem,1.5vw,1.35rem)] font-medium leading-snug tracking-[-0.015em] text-content">
            Issues, docs, chat and meetings in one place. Everything about a piece of work stays on
            it, even offline.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={href}
              data-press=""
              className="rounded-full bg-accent px-6 py-3 text-base font-medium text-accent-contrast transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {label}
            </Link>
            {tryIt ? (
              <Link
                href="/try"
                data-press=""
                className="rounded-full border border-content/25 px-6 py-3 text-base font-medium text-content transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                Try it first
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="pt-[clamp(2.5rem,7vh,4.5rem)]">
        <Mosaic />
      </div>
    </section>
  );
}
