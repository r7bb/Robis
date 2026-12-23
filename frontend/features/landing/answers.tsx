'use client';

import {
  CalendarBlankIcon,
  ChatTextIcon,
  CheckCircleIcon,
  FileTextIcon,
  ProhibitIcon,
  RocketLaunchIcon,
} from '@phosphor-icons/react';
import { type CSSProperties, type ReactNode, useId, useState } from 'react';
import { ANSWERS, type CardPart } from './answer-copy.ts';
import { ProgressLine, useAutoAdvance } from './auto-advance.tsx';
import './answers.css';

/** How long each question stays lit before the next comes up on its own, in ms. */
const DWELL_MS = 2800;

/** The lime wall's squares: lighter and darker steps, in a fixed scatter. */
const WALL = [
  0, 2, 1, 0, 3, 0, 1, 2, 0, 1, 0, 3, 1, 0, 2, 0, 1, 3, 0, 2, 1, 0, 2, 1, 0, 1, 3, 0, 2, 0, 1, 0, 0,
  3, 1, 0, 2, 0, 1, 3,
] as const;

/**
 * The chapter the dark one opens into: lime from the top, and the answer
 * to its questions. On a wide screen the dark chapter's circle opens onto
 * this one and the heading rises inside it as it grows (`answers.css`).
 *
 * Under the heading, the questions sit beside one issue card. Each lights
 * the part of the card that answers it, and shows its answer under it. The
 * questions move on by themselves while the card is on screen, a line
 * filling along the one that is lit; pointing at a question, focusing it
 * or pressing it lights it at once, and pointing or focus inside holds the
 * line (`auto-advance.css`). Under reduced motion nothing moves on alone.
 */
export function Answers() {
  const [lit, setLit] = useState(0);
  const auto = useAutoAdvance<HTMLDivElement>(DWELL_MS);
  const cardId = useId();
  const advance = () => setLit((current) => (current + 1) % ANSWERS.length);
  const part = ANSWERS[lit]?.part ?? 'owner';

  return (
    <section data-answers="" data-tints="bright" aria-labelledby="answers-title">
      <div data-wall="" aria-hidden="true">
        {WALL.map((step, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pattern
          <span key={index} style={{ '--step': step } as CSSProperties} />
        ))}
      </div>

      <div className="relative mx-auto grid max-w-[1400px] justify-items-center px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(6rem,15vh,9rem)] text-center">
        <div data-answers-lead="" className="grid justify-items-center">
          <h2
            id="answers-title"
            className="max-w-[18ch] text-balance text-[clamp(2.4rem,5.6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.045em] text-tint-lime-ink"
          >
            So the answers live on the work
          </h2>
          <p className="mt-5 max-w-[46ch] text-[clamp(1.05rem,1.4vw,1.25rem)] font-medium leading-snug text-tint-lime-ink">
            Every one of those questions has its answer on the card, right where the work is.
          </p>
        </div>

        <div
          ref={auto.hostRef}
          {...auto.hostProps}
          data-answer-stage=""
          className="mt-[clamp(2.5rem,6vh,4rem)] grid w-full max-w-[1200px] items-center gap-[clamp(1.25rem,3vw,3rem)] text-left lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
        >
          <ul aria-label="Questions, answered on the card" className="grid gap-2">
            {ANSWERS.map((item, index) => {
              const on = index === lit;
              return (
                <li key={item.question}>
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-controls={cardId}
                    onClick={() => setLit(index)}
                    onFocus={() => setLit(index)}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== 'touch') setLit(index);
                    }}
                    data-answer-question=""
                    className={`grid w-full rounded-2xl px-5 py-3.5 text-left transition-[background-color,color,transform] duration-[var(--quick)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(17_17_19)] focus-visible:ring-offset-2 active:scale-[0.99] ${on ? 'bg-[rgb(17_17_19)] text-[rgb(250_250_248)]' : 'bg-[rgb(255_255_255/0.45)] text-tint-lime-ink hover:bg-[rgb(255_255_255/0.7)]'}`}
                  >
                    <span className="text-[clamp(1rem,1.3vw,1.15rem)] font-semibold tracking-[-0.01em]">
                      {item.question}
                    </span>
                    <span data-answer-text="" data-open={on} className="grid">
                      <span className="overflow-hidden">
                        <span className="block pt-1 text-sm font-medium text-[rgb(200_242_74)]">
                          {item.answer}
                        </span>
                      </span>
                    </span>
                    {on && auto.running ? (
                      <ProgressLine step={lit} onDone={advance} className="mt-2.5" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>

          <IssueCard id={cardId} lit={part} />
        </div>
      </div>
    </section>
  );
}

/**
 * One issue card, as the app draws it, with each part a question can light
 * marked `data-card-part`. An example: the people, keys and dates are made
 * up for the page.
 */
function IssueCard({ id, lit }: { id: string; lit: CardPart }) {
  return (
    <article
      id={id}
      aria-label="An example issue card"
      data-answer-card=""
      data-lit-part={lit}
      className="grid gap-4 rounded-[1.75rem] bg-[rgb(255_255_255)] p-[clamp(1.1rem,2.2vw,1.75rem)] text-[rgb(20_20_20)]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium tabular-nums text-[rgb(20_20_20/0.6)]">RB-142</span>
        <span className="rounded-full bg-tint-sky px-3 py-1 text-xs font-semibold text-tint-sky-ink">
          In review
        </span>
      </div>
      <h3 className="text-[clamp(1.25rem,2vw,1.6rem)] font-semibold leading-tight tracking-[-0.02em]">
        Saved cards fail at checkout
      </h3>

      <div className="grid gap-2 sm:grid-cols-2">
        <Part name="owner" lit={lit} label="Owner">
          <span
            aria-hidden="true"
            className="grid h-6 w-6 place-items-center rounded-full bg-tint-coral text-xs font-bold text-tint-coral-ink"
          >
            M
          </span>
          Mia, since Monday
        </Part>
        <Part name="due" lit={lit} label="Due">
          <CalendarBlankIcon aria-hidden="true" size={18} weight="bold" />
          Friday, in 2 days
        </Part>
        <Part name="blocked" lit={lit} label="Blocked by">
          <ProhibitIcon aria-hidden="true" size={18} weight="bold" />
          <span className="line-through decoration-2">RB-139</span>
          <CheckCircleIcon
            aria-hidden="true"
            size={18}
            weight="fill"
            className="text-[rgb(52_120_36)]"
          />
          Done
        </Part>
        <Part name="release" lit={lit} label="Release">
          <RocketLaunchIcon aria-hidden="true" size={18} weight="bold" />
          2.4
        </Part>
        <Part name="doc" lit={lit} label="Plan" wide>
          <FileTextIcon aria-hidden="true" size={18} weight="bold" />
          Checkout plan
        </Part>
        <Part name="thread" lit={lit} label="Alex, on Tuesday" wide>
          <ChatTextIcon aria-hidden="true" size={18} weight="bold" />
          Decided: keep saved cards, drop the retry.
        </Part>
      </div>
    </article>
  );
}

function Part({
  name,
  lit,
  label,
  wide = false,
  children,
}: {
  name: CardPart;
  lit: CardPart;
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-card-part={name}
      data-lit={name === lit}
      className={`grid gap-1 rounded-2xl border border-[rgb(20_20_20/0.08)] px-3.5 py-2.5 ${wide ? 'sm:col-span-2' : ''}`}
    >
      <span className="text-xs font-medium text-[rgb(20_20_20/0.72)]">{label}</span>
      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">{children}</span>
    </div>
  );
}
