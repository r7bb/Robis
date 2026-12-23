'use client';

import Image from 'next/image';
import { type CSSProperties, type KeyboardEvent, useId, useRef, useState } from 'react';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { AutoToggle, ProgressLine, useAutoAdvance } from './auto-advance.tsx';
import { SCREENS } from './screens.ts';
import './answers.css';

/** How long each screen stays before the next comes up on its own, in ms. */
const DWELL_MS = 5200;

/** The lime wall's squares: lighter and darker steps, in a fixed scatter. */
const WALL = [
  0, 2, 1, 0, 3, 0, 1, 2, 0, 1, 0, 3, 1, 0, 2, 0, 1, 3, 0, 2, 1, 0, 2, 1, 0, 1, 3, 0, 2, 0, 1, 0, 0,
  3, 1, 0, 2, 0, 1, 3,
] as const;

/** The tab colours, in order: each screen has its own. */
const TAB_TINTS: readonly Tint[] = ['sky', 'amber', 'coral'];

/**
 * The chapter the dark one opens into: lime from the top, the answer to
 * the questions, and the real app under it.
 *
 * Three screenshots of Robis, each behind a coloured tab like a folder's.
 * The tabs are a real tab list: click, or use the arrow keys. While the app
 * is on screen it also moves on by itself: a line fills along the chosen
 * tab and the next screen comes up when it is full. Pointing at the app or
 * moving keyboard focus inside it holds the line where it is
 * (`auto-advance.css`), the button above the tabs pauses it along with the
 * rest of the page's motion, and under reduced motion it never runs.
 */
export function Answers() {
  const [shown, setShown] = useState(1);
  const auto = useAutoAdvance<HTMLDivElement>(DWELL_MS);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const advance = () => setShown((current) => (current + 1) % SCREENS.length);

  const choose = (index: number) => {
    const next = (index + SCREENS.length) % SCREENS.length;
    setShown(next);
    tabs.current[next]?.focus();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') choose(shown + 1);
    else if (event.key === 'ArrowLeft') choose(shown - 1);
    else if (event.key === 'Home') choose(0);
    else if (event.key === 'End') choose(SCREENS.length - 1);
    else return;
    event.preventDefault();
  };

  return (
    <section data-answers="" data-tints="bright" aria-labelledby="answers-title">
      <div data-wall="" aria-hidden="true">
        {WALL.map((step, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pattern
          <span key={index} style={{ '--step': step } as CSSProperties} />
        ))}
      </div>

      <div className="relative mx-auto grid max-w-[1400px] justify-items-center px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(7rem,20vh,12rem)] text-center">
        <h2
          id="answers-title"
          className="max-w-[18ch] text-[clamp(2.4rem,5.6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.045em] text-tint-lime-ink"
        >
          So the answers live on the work
        </h2>
        <p className="mt-5 max-w-[46ch] text-[clamp(1.05rem,1.4vw,1.25rem)] font-medium leading-snug text-tint-lime-ink">
          Who has it, what it waits on and what was said stay on the card. The board, the chat and
          your day sit right beside it.
        </p>

        {auto.reduced ? null : (
          <div className="mt-[clamp(2rem,5vh,3rem)] flex w-full max-w-[1200px] justify-end px-[clamp(0.5rem,3vw,2.5rem)]">
            <AutoToggle
              stopped={auto.stopped}
              onToggle={auto.toggle}
              label="the screens"
              className="text-tint-lime-ink"
            />
          </div>
        )}
        <div
          ref={auto.hostRef}
          data-frame-wrap=""
          {...auto.hostProps}
          className={`relative w-full max-w-[1200px] ${auto.reduced ? 'mt-[clamp(3rem,8vh,5rem)]' : 'mt-3'}`}
        >
          <div role="tablist" aria-label="Screens" data-folder-tabs="" onKeyDown={onKey}>
            {SCREENS.map((item, index) => {
              const tint = TINT_CLASSES[TAB_TINTS[index] ?? 'lime'];
              const selected = index === shown;
              return (
                <button
                  key={item.src}
                  ref={(node) => {
                    tabs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${index}`}
                  aria-selected={selected}
                  aria-controls={`${id}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setShown(index)}
                  data-folder-tab=""
                  className={`${tint.block} ${tint.ink} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content`}
                >
                  {item.tab}
                  {selected && auto.running ? (
                    <ProgressLine
                      step={shown}
                      onDone={advance}
                      className="absolute inset-x-5 top-[2.45rem] max-sm:inset-x-3 max-sm:top-[2.05rem]"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`${id}-panel`}
            aria-labelledby={`${id}-tab-${shown}`}
            // Nothing inside takes focus, so the panel itself does: Tab from
            // the tabs lands on the screen they show (the ARIA tabs pattern).
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a tabpanel with no focusable content takes focus itself
            tabIndex={0}
            data-frame=""
          >
            {/* Every screen is in the page from the start, so a tab switch
                never waits on a download; only the chosen one shows. */}
            {SCREENS.map((item, index) => (
              <Image
                key={item.src}
                src={item.src}
                alt={index === shown ? item.alt : ''}
                width={2880}
                height={1800}
                sizes="(max-width: 1280px) 100vw, 1200px"
                data-shown={index === shown}
                aria-hidden={index === shown ? undefined : true}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
