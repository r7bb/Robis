'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { TINT_CLASSES, tintAt } from '../../lib/tints.ts';
import { FILLED, OUTLINED } from './band.tsx';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { LazyField, WhenNear } from './lazy.tsx';
import { LiveParagraph } from './live-paragraph.tsx';
import { Reveal } from './motion.tsx';
import { REPO } from './repo.ts';
import { StackMarquee } from './stack.tsx';
import './card-stack.css';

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

const CAPABILITIES = [
  { title: 'Channels', body: 'Rooms with history, day separators and moderation.' },
  { title: 'Meetings', body: 'Schedule, invite and answer. Moving the time clears every yes.' },
  { title: 'Four roles', body: 'One permission matrix. A stranger gets a 404, never a 403.' },
  { title: 'Search', body: 'Issues, documents and comments, through Postgres full-text search.' },
  {
    title: 'Hints as you type',
    body: 'A new issue shows likely duplicates and a suggested priority. Nothing is set until you choose.',
  },
  {
    title: 'An audit trail',
    body: 'Every change, chained and signed so an edit shows, even one made in the database. Admins check it, export it, or stream it to a SIEM.',
  },
] as const;

/**
 * A stack of cards that pin one under the last as the reader scrolls.
 *
 * Each card sticks a tab's height lower than the one before it, so the
 * titles already read stay visible at the top like the tabs of a folder:
 * the list piles up into one thing rather than scrolling away. Plain
 * `position: sticky`, so nothing runs per frame and nothing changes under
 * reduced motion, because nothing animates; the cards simply stop.
 */
export function Capabilities() {
  return (
    // No rule above it: it follows straight on from the one issue's story.
    <Chapter ruled={false}>
      <ChapterTitle>And the rest of the work</ChapterTitle>

      <ul data-stack="" data-tints="bright" className="mt-[clamp(2.5rem,6vh,4.5rem)]">
        {CAPABILITIES.map((item, index) => {
          const tint = TINT_CLASSES[tintAt(index)];
          return (
            <li
              key={item.title}
              data-stack-card=""
              style={{ '--card': index } as CSSProperties}
              className={`${tint.block} ${tint.ink}`}
            >
              <h3 className="text-base font-semibold tracking-[-0.01em]">{item.title}</h3>
              <p className="mt-auto max-w-[34ch] text-balance text-[clamp(1.35rem,2.4vw,2.1rem)] font-semibold leading-[1.1] tracking-[-0.035em]">
                {item.body}
              </p>
            </li>
          );
        })}
      </ul>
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
 * The bookend: the name again, over its field, and the two ways in.
 *
 * The page opens with the name alone and now closes with it, so the
 * reader leaves on the same note they arrived on rather than on a button
 * row in a band of colour.
 */
export function Closing({ href, label }: { href: string; label: string }) {
  return (
    <section className="relative isolate grid min-h-[85svh] place-items-center overflow-hidden bg-surface-deep px-[clamp(1rem,3vw,2.5rem)] py-[clamp(5rem,14vh,10rem)]">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <WhenNear className="h-full w-full">
          <LazyField mode="merge" pulse={0} />
        </WhenNear>
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(var(--surface-deep)),transparent_30%,transparent_80%,rgb(var(--surface-deep)))]" />
      </div>

      <Reveal className="text-center">
        <p
          aria-hidden="true"
          className="select-none pl-[0.34em] text-[clamp(2.25rem,5.5vw,5rem)] font-bold leading-none tracking-[0.34em] text-content"
        >
          ROBIS
        </p>
        <h2 className="mt-[clamp(1.5rem,4vh,2.5rem)] text-[clamp(1.25rem,2vw,1.75rem)] font-medium tracking-[-0.02em] text-muted">
          Read the code, or run it yourself
        </h2>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          <Link href={href} className={FILLED}>
            {label}
          </Link>
          <a href={REPO} className={OUTLINED} target="_blank" rel="noopener noreferrer">
            Source on GitHub
          </a>
        </div>
      </Reveal>
    </section>
  );
}
