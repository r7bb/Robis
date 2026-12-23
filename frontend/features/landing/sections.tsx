'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { LiveParagraph } from './live-paragraph.tsx';
import { Reveal } from './motion.tsx';
import { REPO } from './repo.ts';
import { StackMarquee } from './stack.tsx';

/**
 * The chapters after the hero.
 *
 * Each used to be a centred band on its own grey, with its own label
 * colours, and by the fourth one the page read as a template. They are now
 * chapters of one document (see `chapter.tsx`): the hero's near-black, its
 * grid, its single accent, and a section that shows something live
 * wherever there is something live to show.
 */

/** What actually happens when two people type in one place. */
const MERGE_STEPS = [
  { who: 'You', tint: 'text-accent-soft', body: 'type into the middle of the sentence.' },
  { who: 'Mia', tint: 'text-emerald-300', body: 'types onto the end of it, at the same moment.' },
  {
    who: 'Both',
    tint: 'text-content',
    body: 'end up with the same document, with both edits kept.',
  },
] as const;

export function Documents() {
  return (
    <Chapter>
      <div className="grid items-center gap-[clamp(2.5rem,5vw,5rem)] lg:grid-cols-12">
        <div className="lg:col-span-5">
          <ChapterTitle>Two people typing in one paragraph</ChapterTitle>

          <Reveal delay={160}>
            <dl className="mt-9 space-y-5">
              {MERGE_STEPS.map((step) => (
                <div key={step.who} className="flex gap-3">
                  <dt className={`w-12 shrink-0 text-base font-semibold ${step.tint}`}>
                    {step.who}
                  </dt>
                  <dd className="text-base leading-relaxed text-muted">{step.body}</dd>
                </div>
              ))}
            </dl>
          </Reveal>

          <Reveal delay={240}>
            <p className="mt-8 max-w-[46ch] text-sm leading-relaxed text-faint">
              Yjs CRDTs over a WebSocket gateway. The data structure merges both edits whichever
              reaches the server first, so a paragraph written after an hour offline still joins
              cleanly.
            </p>
          </Reveal>
        </div>

        <Reveal delay={120} className="lg:col-span-7">
          <LiveParagraph />
        </Reveal>
      </div>
    </Chapter>
  );
}

export function Stack() {
  return (
    <Chapter>
      <ChapterTitle aside="Postgres does the jobs Redis, a queue broker and a search cluster usually do.">
        Built with
      </ChapterTitle>

      <StackMarquee />
    </Chapter>
  );
}

/**
 * The way out of the page: one dark band with the sentence the page has been
 * building to and the way in. Dark like the questions chapter, so the page
 * ends where the trouble was, with the answer.
 */
export function Closing({
  href,
  label,
  sectionRef,
}: {
  href: string;
  label: string;
  /** Lets the page tell when the band is under the header, to darken it. */
  sectionRef?: RefObject<HTMLElement | null>;
}) {
  return (
    <section
      ref={sectionRef}
      aria-labelledby="closing-title"
      data-closing=""
      data-on-dark=""
      className="relative isolate overflow-hidden rounded-t-[2rem] bg-surface-deep px-[clamp(1rem,3vw,2.5rem)] py-[clamp(6rem,18vh,11rem)]"
    >
      <div className="mx-auto grid max-w-[1400px] justify-items-center text-center">
        <h2
          id="closing-title"
          className="max-w-[16ch] text-balance text-[clamp(2.6rem,6.4vw,6rem)] font-semibold leading-[0.96] tracking-[-0.05em] text-[rgb(250_250_248)]"
        >
          Spend the day on the work
        </h2>
        <p className="mt-6 max-w-[40ch] text-[clamp(1.05rem,1.4vw,1.25rem)] font-medium leading-snug text-[rgb(250_250_248/0.72)]">
          Robis keeps the rest in one place. Free, and the code is open to read.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={href}
            data-press=""
            data-tints="bright"
            className="rounded-full bg-tint-lime px-7 py-3.5 text-base font-semibold text-tint-lime-ink transition-[filter] duration-[var(--micro)] ease-[var(--ease)] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface-deep"
          >
            {label}
          </Link>
          <a
            href={REPO}
            target="_blank"
            rel="noopener noreferrer"
            data-press=""
            className="rounded-full border border-[rgb(250_250_248/0.3)] px-7 py-3.5 text-base font-medium text-[rgb(250_250_248)] transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-[rgb(250_250_248/0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(250_250_248)]"
          >
            Source on GitHub
          </a>
        </div>
      </div>
    </section>
  );
}
