import Link from 'next/link';
import type { RefObject } from 'react';
import { LazyField, WhenNear } from './lazy.tsx';
import { Opening } from './opening.tsx';
import { RotatingPhrase } from './rotating-phrase.tsx';
import { Skyline } from './skyline.tsx';
import { TileBoard } from './tile-board.tsx';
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
 * The first screen, in two states on one stage.
 *
 * It opens at night: the name alone, its mark in loose pieces, over the
 * page's dots with light falling down them. Scrolling gathers the pieces
 * into the mark, sends the name up into the header as its logo, and turns
 * the page to day, risen as a row of columns each capped with a tile of the
 * mark, as the promise comes up in its place. Then the dark
 * chapter slides over it. `hero.css` holds the choreography, all on the
 * scroll's own timeline.
 *
 * Where scroll-driven animation is missing, on a phone, or under reduced
 * motion, the two states follow one another down the page: the night
 * screen with the mark assembling once, then the promise on paper.
 *
 * The heading's words for assistive technology are fixed ("Where your team
 * does the work"); the rolling phrase is what a sighted reader sees in its
 * place. The giant name is decoration: the header names the page.
 */
export function Hero({
  href,
  label,
  tryIt = false,
  ctaRef,
  openingRef,
  duskRef,
  nameRef,
}: {
  href: string;
  label: string;
  /** Offer a visitor the way in without an account: a sandbox for a day. */
  tryIt?: boolean;
  /** The buttons, so the header can put its own away while these show. */
  ctaRef?: RefObject<HTMLDivElement | null>;
  /** Under the header for as long as the name still holds the stage. */
  openingRef?: RefObject<HTMLSpanElement | null>;
  /** Under the header for as long as the page is still dark. */
  duskRef?: RefObject<HTMLSpanElement | null>;
  /** The giant name, so the header can keep its own logo out of sight beside it. */
  nameRef?: RefObject<HTMLSpanElement | null>;
}) {
  return (
    <section aria-labelledby="hero-title" data-opening="" className="relative">
      <span ref={openingRef} aria-hidden="true" data-opening-span="" />
      <span ref={duskRef} aria-hidden="true" data-opening-dusk="" />
      <div data-opening-stage="" data-dots="">
        <Skyline />
        <div aria-hidden="true" data-opening-wave="" className="pointer-events-none">
          <WhenNear className="h-full">
            <LazyField />
          </WhenNear>
        </div>

        <Opening nameRef={nameRef} />

        <div
          data-opening-hero=""
          className="flex flex-col pb-[clamp(2rem,5vh,4rem)] pt-[clamp(6rem,13vh,8rem)] lg:min-h-[100svh]"
        >
          <div className="mx-auto grid w-full max-w-[1400px] gap-8 px-[clamp(1rem,3vw,2.5rem)] lg:grid-cols-[1.4fr_1fr] lg:items-end">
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
                Issues, docs, chat and meetings in one place. Everything about a piece of work stays
                on it, even offline.
              </p>
              <div ref={ctaRef} className="flex flex-wrap items-center gap-3">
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
          {/* The board takes the lower half of the screen: work, moving. */}
          <TileBoard className="mx-auto mt-[clamp(2rem,6vh,4rem)] w-full max-w-[1400px] flex-1 px-[clamp(1rem,3vw,2.5rem)]" />
        </div>
      </div>
    </section>
  );
}
