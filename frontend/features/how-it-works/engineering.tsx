'use client';

import { PlusIcon } from '@phosphor-icons/react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { ChapterTitle } from '../landing/chapter.tsx';
import { Reveal } from '../landing/motion.tsx';
import { StackMarquee } from '../landing/stack.tsx';
import { DECISIONS, EXCHANGES, GAPS, PIECES, REQUEST } from './engineering-data.ts';

/**
 * The engineering chapters: the pieces, who gets an answer, the decisions
 * and the gaps. The same material the page has always had, set as things
 * to look at rather than paragraphs to wade through: tiles over one
 * database, two responses side by side, decisions that open one at a
 * time, and the gaps as a short numbered list.
 */

const FRAME = 'mx-auto max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]';
const RULED = 'border-t border-line py-[clamp(4.5rem,12vh,8rem)]';

/** What the one database does that would otherwise be four systems. */
const POSTGRES_JOBS = ['rows', 'jobs, SKIP LOCKED', 'events, LISTEN/NOTIFY', 'search, tsvector'];

export function Pieces() {
  return (
    <section id="under-the-hood" className={FRAME}>
      <div className={RULED}>
        <ChapterTitle aside="Postgres does the jobs Redis, a queue broker and a search cluster usually do, which is how all of Robis runs on one computer. The code is open, so every line here can be checked.">
          Four services and one database
        </ChapterTitle>

        <ul className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PIECES.map((piece, index) => {
            const tint = TINT_CLASSES[piece.tint];
            return (
              <Reveal
                key={piece.name}
                as="li"
                delay={index * 50}
                className="rounded-[1.5rem] border border-line bg-raised p-5"
              >
                <p className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`size-3 rounded-[4px] ring-1 ring-content/20 ${tint.block}`}
                  />
                  <span className="font-mono text-sm font-medium text-content">{piece.name}</span>
                </p>
                <p className="mt-4 text-lg font-semibold tracking-[-0.02em] text-content">
                  {piece.role}
                </p>
                <p className="mt-1.5 text-base leading-relaxed text-muted">{piece.body}</p>
              </Reveal>
            );
          })}
        </ul>

        {/* The floor every tile stands on. */}
        <Reveal delay={320} className="mt-3">
          <div
            data-on-dark=""
            className="flex flex-col gap-4 rounded-[1.5rem] bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-lg font-semibold text-content">One Postgres</p>
            <ul className="flex flex-wrap gap-2">
              {POSTGRES_JOBS.map((job) => (
                <li
                  key={job}
                  className="rounded-full border border-line px-3 py-1 font-mono text-xs text-muted"
                >
                  {job}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Roles() {
  return (
    <section className={FRAME}>
      <div className={RULED}>
        <ChapterTitle aside="Every permission check in the API resolves against one declarative table, so the rules can be searched for and cannot drift between endpoints.">
          Four roles, one matrix
        </ChapterTitle>

        <div className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-3 lg:grid-cols-2">
          {EXCHANGES.map((exchange, index) => (
            <Reveal key={exchange.who} delay={index * 90}>
              <div data-on-dark="" className="h-full rounded-[1.5rem] bg-surface p-6">
                <p className="text-sm font-medium text-muted">{exchange.who}</p>
                <pre className="mt-4 overflow-x-auto font-mono text-xs leading-relaxed text-faint">
                  <code>{REQUEST}</code>
                </pre>
                <p
                  className={`mt-5 inline-block rounded-full px-4 py-1.5 font-mono text-xl font-semibold ${
                    exchange.ok
                      ? `${TINT_CLASSES.sage.block} ${TINT_CLASSES.sage.ink}`
                      : `${TINT_CLASSES.coral.block} ${TINT_CLASSES.coral.ink}`
                  }`}
                >
                  {exchange.status}
                </p>
                <p className="mt-4 text-sm leading-relaxed text-muted">{exchange.note}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <p className="mt-8 max-w-2xl text-base leading-relaxed text-muted">
          Look at the second answer. A 403 would confirm the workspace exists, which is half of what
          somebody probing for it wants to know.
        </p>
      </div>
    </section>
  );
}

export function Decisions() {
  return (
    <section className={FRAME}>
      <div className={`${RULED} grid gap-[clamp(2rem,5vw,5rem)] lg:grid-cols-12`}>
        <div className="self-start lg:sticky lg:top-28 lg:col-span-5">
          <ChapterTitle aside="Several of these also mean one fewer service to run, which matters when everything runs on one computer. Open one to read why.">
            What was chosen, and why
          </ChapterTitle>
        </div>

        <ul className="border-t border-line lg:col-span-7">
          {DECISIONS.map((decision, index) => (
            <li key={decision.choice} className="border-b border-line">
              <details data-decision="" open={index === 0}>
                <summary className="flex cursor-pointer items-center justify-between gap-4 rounded-lg py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content">
                  <span className="min-w-0">
                    <span className="block text-[clamp(1.15rem,1.6vw,1.4rem)] font-semibold tracking-[-0.02em] text-content">
                      {decision.choice}
                    </span>
                    <span className="mt-0.5 block text-sm text-faint">
                      over <span className="line-through">{decision.instead}</span>
                    </span>
                  </span>
                  <span
                    data-plus=""
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-content"
                  >
                    <PlusIcon className="size-4" weight="bold" />
                  </span>
                </summary>
                <p className="max-w-[60ch] pb-6 text-base leading-relaxed text-muted">
                  {decision.reason}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Gaps() {
  return (
    <section className={FRAME}>
      <div className={RULED}>
        <ChapterTitle aside="Robis is live at robis.me, on one computer. These are the gaps to close before it holds work you cannot afford to lose.">
          What is missing
        </ChapterTitle>

        <ol className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-3 lg:grid-cols-3">
          {GAPS.map((gap, index) => (
            <Reveal
              key={gap.title}
              as="li"
              delay={index * 80}
              className="rounded-[1.5rem] border border-dashed border-content/30 p-6"
            >
              <p className="font-mono text-sm text-faint">{String(index + 1).padStart(2, '0')}</p>
              <p className="mt-3 text-lg font-semibold tracking-[-0.02em] text-content">
                {gap.title}
              </p>
              <p className="mt-2 text-base leading-relaxed text-muted">{gap.body}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * The stack, as the landing's marquee. Its own section rather than the
 * landing's `Stack` chapter, which lays a solid band over the dot grid.
 */
export function BuiltWith() {
  return (
    <section className={FRAME}>
      <div className={RULED}>
        <ChapterTitle aside="TypeScript from the browser to the database, with Python only for the optional machine learning.">
          Built with
        </ChapterTitle>
        <StackMarquee />
      </div>
    </section>
  );
}
