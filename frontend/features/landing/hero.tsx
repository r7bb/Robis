import Link from 'next/link';
import type { RefObject } from 'react';
import { LazyField, WhenNear } from './lazy.tsx';
import { Opening } from './opening.tsx';
import { Skyline } from './skyline.tsx';
import { TileBoard } from './tile-board.tsx';
import type { WaysIn } from './ways-in.ts';
import './hero.css';

const BUTTON =
  'rounded-full px-6 py-3 text-base font-medium transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/**
 * The first screen, in two states on one stage.
 *
 * It opens at night: the name alone, its mark in loose pieces, over the
 * page's dots with light falling down them. Scrolling gathers the pieces
 * into the mark, sends the name up into the header as its logo, and turns
 * the page to day, risen as a row of columns each capped with a tile of the
 * mark, as the task screen comes up in its place: what Robis is in one
 * line, the ways in, and a board of small issue cards moving across their
 * lanes (`tile-board.tsx`). Then the dark chapter slides over it.
 * `hero.css` holds the choreography, all on the scroll's own timeline.
 *
 * Where scroll-driven animation is missing, on a phone, or under reduced
 * motion, the two states follow one another down the page: the night
 * screen with the mark assembling once, then the task screen on paper.
 *
 * Both states offer the ways in: the night screen under the name, so the
 * first screen is never the logo alone, and the task screen beside its
 * line. Trying needs no account, so it is the filled button; Sign in, for
 * those who already have an account, is the quieter one (`ways-in.ts`).
 * The giant name is decoration: the header names the page.
 */
export function Hero({
  ways,
  ctaRef,
  openingRef,
  duskRef,
  nameRef,
  openingWaysRef,
}: {
  ways: WaysIn;
  /** The buttons, so the header can put its own away while these show. */
  ctaRef?: RefObject<HTMLDivElement | null>;
  /** Under the header for as long as the name still holds the stage. */
  openingRef?: RefObject<HTMLSpanElement | null>;
  /** Under the header for as long as the page is still dark. */
  duskRef?: RefObject<HTMLSpanElement | null>;
  /** The giant name, so the header can keep its own logo out of sight beside it. */
  nameRef?: RefObject<HTMLSpanElement | null>;
  /** Under the header for as long as the opening's own ways in still show. */
  openingWaysRef?: RefObject<HTMLSpanElement | null>;
}) {
  return (
    <section aria-labelledby="hero-title" data-opening="" className="relative">
      <span ref={openingRef} aria-hidden="true" data-opening-span="" />
      <span ref={duskRef} aria-hidden="true" data-opening-dusk="" />
      <span ref={openingWaysRef} aria-hidden="true" data-opening-ways-span="" />
      <div data-opening-stage="" data-dots="">
        <Skyline />
        <div aria-hidden="true" data-opening-wave="" className="pointer-events-none">
          <WhenNear className="h-full">
            <LazyField />
          </WhenNear>
        </div>

        <Opening nameRef={nameRef} ways={ways} />

        <div
          data-opening-hero=""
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
                Chat, documents and meetings stay with the work they are about, so nobody has to
                ask. It works offline too.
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
      </div>
    </section>
  );
}
