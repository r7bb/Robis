import Link from 'next/link';
import type { RefObject } from 'react';
import { TileBoard } from './tile-board.tsx';
import type { WaysIn } from './ways-in.ts';
import './hero.css';

const BUTTON =
  'rounded-full px-6 py-3 text-base font-medium transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/**
 * The first screen: what Robis is, in one line, and the ways in, all inside
 * the first view on a laptop and on a phone. Under them, a board of small
 * issue cards moving across their lanes, so the first thing a visitor sees
 * is what the product looks like (`tile-board.tsx`).
 *
 * Paper with the page's dots, and the header's logo above it at full
 * strength. The dark chapter comes up over it on scroll; with room and
 * motion the hero sinks back under the sheet (`hero.css`).
 *
 * Trying needs no account, so it is the filled button; Get started, which
 * needs an invite code for now, is the quieter one (`ways-in.ts`).
 */
export function Hero({
  ways,
  ctaRef,
}: {
  ways: WaysIn;
  /** The buttons, so the header can put its own away while these show. */
  ctaRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <section aria-labelledby="hero-title" data-hero="" data-dots="" className="relative">
      <div
        data-hero-body=""
        className="flex flex-col pb-[clamp(2rem,5vh,4rem)] pt-[clamp(5.5rem,14svh,8rem)] lg:min-h-[100svh]"
      >
        <div className="mx-auto w-full max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]">
          <h1
            id="hero-title"
            className="max-w-[24ch] text-balance text-[clamp(2.25rem,min(5.4vw,8.4svh),4.75rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-content"
          >
            The task, the talk and the decision, on one card.
          </h1>

          <div className="mt-[clamp(1.25rem,3svh,2rem)] grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <p
              data-hero-line=""
              className="max-w-[46ch] text-[clamp(1.05rem,1.4vw,1.3rem)] font-medium leading-snug tracking-[-0.015em] text-muted"
            >
              Chat, documents and meetings stay with the work they are about, so nobody has to ask.
              It works offline too.
            </p>
            <div ref={ctaRef} data-hero-cta="" className="flex flex-wrap items-center gap-3">
              <Link
                href={ways.main.href}
                data-press=""
                className={`${BUTTON} bg-accent text-accent-contrast hover:bg-accent-hover`}
              >
                {ways.main.label}
              </Link>
              {ways.second ? (
                <Link
                  href={ways.second.href}
                  data-press=""
                  className={`${BUTTON} border border-content/25 text-content hover:border-content/60`}
                >
                  {ways.second.label}
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        <TileBoard className="mx-auto mt-[clamp(2rem,5svh,3.5rem)] w-full max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]" />
      </div>
    </section>
  );
}
