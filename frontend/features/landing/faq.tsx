'use client';

import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { Reveal } from './motion.tsx';
import './faq.css';

/**
 * The questions somebody actually has after reading the page.
 *
 * Built on `<details>` and `<summary>` rather than buttons and state.
 * The native element already handles the keyboard, exposes the right role
 * to a screen reader, and lets the browser find collapsed text with
 * ctrl-F. A hand-rolled accordion has to reimplement all three and
 * usually reimplements the first two badly.
 *
 * Drawn as a stack of folder tabs, one per question, each in the next
 * colour of the family and each with a dark edge where it lies over the
 * one before. The tints come from the theme, deep in a dark scheme and
 * bright in a light one, so the stack always matches the page.
 *
 * The answers say no where the answer is no. A FAQ that only asks
 * flattering questions is a brochure, and the first question here is the
 * one a recruiter or an engineer will actually have.
 */

type Question = { q: string; a: string };

/** The tabs' colours, in turn down the stack. */
const TAB_TINTS: readonly Tint[] = ['lime', 'sky', 'coral', 'amber', 'lilac', 'sage'];

const QUESTIONS: Question[] = [
  {
    q: 'Can I use this for real work?',
    a: 'You can try it: Robis is live at robis.me, with sign-up by invite code, and anyone can try it for a day without an account. It runs on a single computer behind Cloudflare, backed up daily, and over 2,500 tests run on every push, but there is no second server, no on-call and no legal review yet, so it is not ready to hold work you cannot afford to lose. It is a portfolio project built to be read as much as used.',
  },
  {
    q: 'Does it work offline, or is that a cache?',
    a: 'It works offline. The board reads from IndexedDB rather than the network, so it renders and accepts edits with no connection. Writes go into a durable queue and drain in order on reconnect, and a server-side ledger keyed by a client-generated id means a retry after an ambiguous failure cannot create the same issue twice.',
  },
  {
    q: 'What happens if two people edit the same paragraph?',
    a: 'Both edits survive. Documents are Yjs CRDTs, so the data structure merges both edits, whichever reaches the server first.',
  },
  {
    q: 'Why no Redis, and no queue broker?',
    a: 'Because Postgres already does both jobs transactionally. LISTEN/NOTIFY publishes an event in the same transaction as the write, so an event cannot describe a change that rolled back. A SKIP LOCKED table enqueues a job in the same transaction as the work that causes it. Adding Redis would mean two systems that can disagree.',
  },
  {
    q: 'Is my data secure?',
    a: 'Robis makes no security claim. This is what the code does: passwords are hashed with Argon2id, sessions are opaque and server-side so changing a password kills them immediately, every endpoint checks membership against one permission matrix, and a non-member gets 404 rather than 403 so the API never confirms what it is hiding. None of that has been independently audited.',
  },
  {
    q: 'What is the machine learning for?',
    a: 'Suggesting possible duplicates as you type an issue title, and proposing a priority. Both are advisory and nothing acts on them. Below forty triaged issues the model refuses to predict rather than returning a confident-looking guess, and the duplicate detector is measured against small labelled sets of duplicate pairs: on the latest it finds about two thirds of them, and almost none of those worded entirely differently. The same person wrote those sets and the model, so the numbers are not independent; they are all in the ML README.',
  },
  {
    q: 'Can I run it myself?',
    a: 'Yes. Clone it, then bun install and bun run db:start. Postgres comes from npm rather than Docker, so it works on a machine with no container runtime. The README has the four commands.',
  },
];

export function Faq() {
  return (
    <Chapter>
      <div className="grid gap-[clamp(2.5rem,5vw,5rem)] lg:grid-cols-12">
        {/* The heading stays in view while the questions scroll past it. */}
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-28">
            <ChapterTitle aside="Including the ones with an awkward answer.">
              Questions
            </ChapterTitle>
          </div>
        </div>

        <div data-tints="bright" className="lg:col-span-8">
          {QUESTIONS.map((item, index) => {
            const tint = TINT_CLASSES[TAB_TINTS[index % TAB_TINTS.length] ?? 'lime'];
            // Each sits inside its own Reveal, so the stack's ends are told by index.
            const last = index === QUESTIONS.length - 1;
            return (
              <Reveal key={item.q} delay={index * 50}>
                <details
                  data-faq-tab=""
                  className={`group relative rounded-t-[1.5rem] border-t-[3px] border-[rgb(17_17_19)] ${tint.block} ${tint.ink} ${index === 0 ? '' : '-mt-5'} ${last ? 'rounded-b-[1.5rem]' : ''}`}
                >
                  <summary
                    className={`flex cursor-pointer list-none items-center justify-between gap-6 px-[clamp(1.25rem,2.5vw,2rem)] pt-5 text-left ${last ? 'pb-5' : 'pb-9'} text-lg font-semibold transition-[padding] duration-[var(--quick)] ease-[var(--ease)] group-open:pb-3 tracking-[-0.01em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-current`}
                  >
                    {item.q}

                    {/*
                    A plus that becomes a minus. Two lines rather than a
                    rotating glyph, so it reads the same in any font and at
                    any size. Hidden from screen readers because `details`
                    already announces whether it is expanded.
                  */}
                    <span aria-hidden="true" className="relative h-4 w-4 shrink-0">
                      <span className="absolute left-0 top-1/2 h-0.5 w-4 -translate-y-1/2 rounded-full bg-current" />
                      <span className="absolute left-1/2 top-0 h-4 w-0.5 -translate-x-1/2 rounded-full bg-current transition-transform duration-[var(--quick)] ease-[var(--ease)] group-open:scale-y-0" />
                    </span>
                  </summary>

                  <p
                    className={`max-w-[68ch] px-[clamp(1.25rem,2.5vw,2rem)] pr-12 text-base font-medium leading-relaxed ${last ? 'pb-6' : 'pb-10'}`}
                  >
                    {item.a}
                  </p>
                </details>
              </Reveal>
            );
          })}
        </div>
      </div>
    </Chapter>
  );
}
