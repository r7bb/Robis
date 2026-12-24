'use client';

import { EnvelopeSimpleIcon, type Icon, PlayIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { Reveal } from './motion.tsx';
import { STEPS } from './story-copy.ts';

/** Each step's mark and colour, in the order of `STEPS`. */
const MARKS: readonly { icon: Icon; tint: Tint }[] = [
  { icon: PlayIcon, tint: 'lime' },
  { icon: EnvelopeSimpleIcon, tint: 'sky' },
  { icon: UsersThreeIcon, tint: 'coral' },
];

/**
 * How someone starts, in three short steps: for a visitor who has seen what
 * Robis does and wants to know what they would actually do next. Words only,
 * nothing to press: the hero and the closing band hold the ways in.
 *
 * Three across on a wide screen, joined by a line that runs behind the
 * marks; stacked on a phone, where the order alone says it.
 */
export function ThreeSteps() {
  return (
    <Chapter id="start">
      <ChapterTitle>Start in three steps</ChapterTitle>
      <div className="relative mt-[clamp(2.5rem,6vh,4rem)]">
        {/* The thread between the marks on a wide screen, ending under the last one. */}
        <span
          aria-hidden="true"
          className="absolute left-6 right-[calc(33.333%-1.5rem)] top-6 hidden h-px bg-line md:block"
        />
        <ol data-tints="bright" className="relative grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((step, index) => {
            const mark = MARKS[index] ?? MARKS[0];
            if (!mark) return null;
            const tint = TINT_CLASSES[mark.tint];
            const Mark = mark.icon;
            return (
              <Reveal
                key={step.title}
                as="li"
                delay={index * 80}
                className="relative flex gap-5 md:flex-col"
              >
                <span
                  aria-hidden="true"
                  className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${tint.block} ${tint.ink}`}
                >
                  <Mark weight="bold" className="size-5" />
                </span>
                <div>
                  <h3 className="text-[clamp(1.3rem,1.8vw,1.6rem)] font-semibold leading-tight tracking-[-0.03em] text-content">
                    {step.title}
                  </h3>
                  <p className="mt-2 max-w-[34ch] text-pretty text-base leading-relaxed text-muted">
                    {step.body}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </Chapter>
  );
}
