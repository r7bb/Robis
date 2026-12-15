'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useActiveStep, useReducedMotion } from './use-scroll.ts';
import { Wordmark } from './wordmark.tsx';

/**
 * The first screens: the name, and what each of its letters stands for.
 *
 * Borrowed from the way the best-awarded sites stage a single object and let
 * scrolling build its meaning, rather than putting a headline and a feature
 * grid on the first screen. Here the object is the word itself. It stays
 * pinned while the page scrolls under it, and each letter takes a turn: it
 * lights, the word it stands for appears beneath, and the field behind
 * takes that letter's formation (see `field-modes.ts`).
 *
 * Every line is something the product actually does. The 4.1 ms is the
 * measured p50 from the load harness, not a round number.
 */

const LETTERS = [
  {
    letter: 'R',
    word: 'Realtime',
    line: 'A change reaches 50 open boards in 4.1 ms. Measured, not estimated.',
  },
  {
    letter: 'O',
    word: 'Offline',
    line: 'Pull the network mid-sentence. Every write waits on your device.',
  },
  {
    letter: 'B',
    word: 'Boards',
    line: 'Issues, documents, chat and meetings, in one workspace.',
  },
  {
    letter: 'I',
    word: 'Idempotent',
    line: 'Retry anything. A client id makes sure it lands exactly once.',
  },
  {
    letter: 'S',
    word: 'Sync',
    line: 'Two people in one paragraph. A CRDT merges it without a lock.',
  },
] as const;

/**
 * Where the step line sits, as a fraction of the viewport from the top.
 * Must match the `rootMargin` in `useActiveStep`.
 */
const STEP_LINE = 0.85;

/*
 * Spacer heights, one per step. Step 0 is the name alone: the first screen
 * is only the word. About half a screen down (the step line sits at 85%, so
 * 15svh plus this first spacer) the intro rises under it, and stays long
 * enough to read and press. Then the letters; the last spacer is long, so
 * the final letter is not cut off by the stage unpinning (see
 * `useActiveStep` for why the tail matters).
 */
const SPACERS = [
  'h-[35svh]',
  'h-[70svh]',
  ...Array.from({ length: LETTERS.length - 1 }, () => 'h-[45svh]'),
  'h-[60svh]',
];

/** Steps before the first letter: the name alone, then the intro. */
const LEAD_STEPS = 2;

export function NameStage({
  onLetter,
  intro,
}: {
  onLetter: (letter: string | null) => void;
  /** What rises under the name half a screen down, before any letter lights: the promise and the way in. */
  intro: ReactNode;
}) {
  // Step 0 is the name on its own, step 1 the intro, steps 2 to 6 its letters.
  const [refs, step] = useActiveStep(LETTERS.length + LEAD_STEPS);
  const reduced = useReducedMotion();
  const wrapper = useRef<HTMLDivElement>(null);
  /*
   * Whether the pinned name is still on screen. The step hook only hears
   * about its spacers, so once the last one has passed it keeps reporting
   * the last letter forever, and the field would stay in that letter's
   * formation behind everything below. Watching the stage itself ends it.
   */
  const [onStage, setOnStage] = useState(true);
  const active = step < LEAD_STEPS || !onStage ? null : step - LEAD_STEPS;
  const introShown = step === 1 && onStage;
  // Anything under the name at all: on a phone the name rises to make room.
  const captioned = step > 0 && onStage;

  useEffect(() => {
    const element = wrapper.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;

    // The top half of the viewport: the stage counts as gone once nothing of
    // it is left there, which is when the next section has taken the screen.
    const observer = new IntersectionObserver(
      ([entry]) => setOnStage(Boolean(entry?.isIntersecting)),
      { rootMargin: '0px 0px -50% 0px', threshold: 0 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    onLetter(active === null ? null : (LETTERS[active]?.letter ?? null));
  }, [active, onLetter]);

  /**
   * Scroll so the step line sits in the middle of that letter's spacer.
   *
   * The middle rather than just past its edge: on iOS the toolbar can come
   * back during a smooth scroll, the viewport shrinks, the line moves up,
   * and a target only a few pixels past the edge would land on the letter
   * before.
   */
  function jumpTo(index: number) {
    const spacer = refs[index + LEAD_STEPS]?.current;
    if (!spacer) return;

    const middle = spacer.getBoundingClientRect().top + window.scrollY + spacer.offsetHeight / 2;
    window.scrollTo({
      top: middle - window.innerHeight * STEP_LINE,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }

  const current = active === null ? null : LETTERS[active];

  return (
    <div ref={wrapper} className="relative">
      {/* The name at the true centre of the screen. The caption hangs below
          it in its own absolutely placed slot, so a letter's words appearing
          never push the name off centre. */}
      <div className="sticky top-0 grid h-[100svh] place-items-center px-[clamp(1rem,3vw,2.5rem)]">
        {/* On a phone a caption under the name is as tall as half the
            screen, so the name rises to keep the two together in the middle.
            Alone, on the first screen, it sits at the true centre. */}
        <div
          className={`relative w-full max-w-[1400px] transition-transform duration-700 ease-out motion-reduce:transition-none sm:translate-y-0 ${
            captioned ? '-translate-y-[min(17svh,9rem)]' : 'translate-y-0'
          }`}
        >
          <Wordmark letters={LETTERS} active={active} onSelect={jumpTo} />

          {/* The captions are hidden from screen readers while they
              cross-fade; this says the same thing once, as each letter
              takes its turn. */}
          <p aria-live="polite" className="sr-only">
            {current ? `${current.word}. ${current.line}` : ''}
          </p>

          {/* Stacked in one grid cell so switching letters cross-fades in
              place and nothing around it moves. */}
          <div className="absolute inset-x-0 top-full mt-[clamp(2.25rem,7vh,4.5rem)] grid justify-items-center text-center">
            {/* The promise and the way in, half a screen down; the letters
                take its place as they light. Inert while hidden, so its links
                are not tabbed to unseen (the page's h1 says the same at once). */}
            <div
              data-caption=""
              data-active={introShown}
              aria-hidden={!introShown}
              inert={!introShown}
              className="col-start-1 row-start-1"
            >
              {intro}
            </div>
            {LETTERS.map((item, index) => (
              <div
                key={item.letter}
                data-caption=""
                data-active={index === active}
                aria-hidden={index !== active}
                inert={index !== active}
                className="col-start-1 row-start-1"
              >
                <p className="text-[clamp(1.75rem,3.4vw,3rem)] font-semibold leading-none tracking-[-0.035em] text-content">
                  <span className="text-accent-soft">{item.letter}</span>
                  {item.word.slice(1)}
                </p>
                <p className="mx-auto mt-4 max-w-[40ch] text-balance text-[clamp(0.98rem,1.2vw,1.15rem)] leading-relaxed text-muted">
                  {item.line}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {SPACERS.map((height, index) => (
        <div key={height + String(index)} ref={refs[index]} aria-hidden="true" className={height} />
      ))}
    </div>
  );
}
