'use client';

import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { Chapter, ChapterTitle } from './chapter.tsx';
import type { Question } from './faq-copy.ts';
import { Reveal } from './motion.tsx';
import { anchorIndex, QUESTION_ANCHOR } from './site-search.ts';
import { useAnchor } from './use-anchor.ts';
import { entrySlug } from './whats-new-search.ts';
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

/** The tabs' colours, in turn down the stack. */
const TAB_TINTS: readonly Tint[] = ['lime', 'sky', 'coral', 'amber', 'lilac', 'sage'];

const questionId = (q: string) => `${QUESTION_ANCHOR}${entrySlug(q)}`;

/**
 * An address naming a question (`#question-is-my-data-secure`, from the
 * site palette) opens that tab, brings it into view and puts focus on it.
 */
function useQuestionAnchor(questions: readonly Question[]) {
  useAnchor((hash) => {
    const index = anchorIndex(
      hash,
      QUESTION_ANCHOR,
      questions.map((item) => item.q),
    );
    const item = index === null ? undefined : questions[index];
    const details = item ? document.getElementById(questionId(item.q)) : null;
    if (!(details instanceof HTMLDetailsElement)) return;
    details.open = true;
    requestAnimationFrame(() => {
      details.scrollIntoView({ block: 'start' });
      details.querySelector('summary')?.focus({ preventScroll: true });
    });
  });
}

/**
 * One set of questions under a heading: the landing's plain ones, or the
 * engineering ones on How it works.
 */
export function Faq({
  questions,
  id,
  title,
  aside,
}: {
  questions: readonly Question[];
  /** The chapter's anchor. */
  id: string;
  title: string;
  aside: string;
}) {
  useQuestionAnchor(questions);
  return (
    <Chapter id={id}>
      <div className="grid gap-[clamp(2.5rem,5vw,5rem)] lg:grid-cols-12">
        {/* The heading stays in view while the questions scroll past it. */}
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-28">
            <ChapterTitle aside={aside}>{title}</ChapterTitle>
          </div>
        </div>

        <div data-tints="bright" className="lg:col-span-8">
          {questions.map((item, index) => {
            const tint = TINT_CLASSES[TAB_TINTS[index % TAB_TINTS.length] ?? 'lime'];
            // Each sits inside its own Reveal, so the stack's ends are told by index.
            const last = index === questions.length - 1;
            return (
              <Reveal key={item.q} delay={index * 50}>
                <details
                  id={questionId(item.q)}
                  data-faq-tab=""
                  className={`group relative scroll-mt-28 rounded-t-[1.5rem] border-t-[3px] border-[rgb(17_17_19)] ${tint.block} ${tint.ink} ${index === 0 ? '' : '-mt-5'} ${last ? 'rounded-b-[1.5rem]' : ''}`}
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
