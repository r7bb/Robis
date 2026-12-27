'use client';

import type { ComponentType } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { CardScene, CourseScene, DayScene, TalkScene, TeamScene } from './feature-scenes.tsx';
import { MarkField } from './mark-field.tsx';
import { SpotLayer, useSpotlight } from './spotlight.tsx';
import { FEATURES } from './story-copy.ts';
import { useOnScreen } from './use-scroll.ts';
import './features.css';

/** Each feature's scene, in the order of `FEATURES`. */
const SCENES: readonly ComponentType[] = [CardScene, TalkScene, DayScene, TeamScene, CourseScene];

/**
 * How wide each tile is on a wide screen, out of five columns: wide and
 * narrow on the first row, narrow and wide on the second, so the grid
 * steps rather than repeats. The fifth runs the full width, its words
 * beside its scene rather than above it, to close the grid.
 */
const SPANS = [
  'lg:col-span-3',
  'lg:col-span-2',
  'lg:col-span-2',
  'lg:col-span-3',
  'lg:col-span-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-none lg:gap-[clamp(1.5rem,3vw,3rem)]',
] as const;

/**
 * What Robis does, as five tiles in the colour family. Each tile says the
 * thing in words and shows it in a small scene of the app playing out on
 * its own: a card gathering its answers, a question asked beside a card,
 * the day with now moving down it, the team's pointers on one board, and
 * a team on the record for a course: a decision, the charter, a check in
 * as counts and the instructor's look, shown to the team.
 *
 * The scenes only play while the grid is on screen (`data-live`), and stay
 * still in their final state under reduced motion (`features.css`).
 * Under a mouse a soft light follows the pointer across the tiles
 * (`spotlight.tsx`). Behind it all, a faint field of the app's own small
 * marks sits in the dot grid around the heading and the tiles
 * (`mark-field.tsx`). Stacked in one column on a phone.
 */
export function Features() {
  const [gridRef, onScreen] = useOnScreen<HTMLUListElement>();
  useSpotlight(gridRef);
  return (
    <section
      aria-labelledby="features-title"
      data-dots=""
      className="relative isolate px-[clamp(1rem,3vw,2.5rem)] py-[clamp(5rem,14vh,9rem)]"
    >
      <MarkField quiet="#features-title, [data-bento-tile]" />
      <h2
        id="features-title"
        className="mx-auto max-w-[1400px] text-[clamp(2.2rem,4.8vw,4.25rem)] font-semibold leading-[1] tracking-[-0.045em] text-content"
      >
        Everything around the work, in one place
      </h2>

      <ul
        ref={gridRef}
        data-bento=""
        data-live={onScreen ? '' : undefined}
        data-tints="bright"
        className="mx-auto mt-[clamp(2.5rem,6vh,4rem)] grid max-w-[1400px] gap-[clamp(0.75rem,1.4vw,1.25rem)] lg:grid-cols-5"
      >
        {FEATURES.map((feature, index) => {
          const Scene = SCENES[index] ?? CardScene;
          const tint = TINT_CLASSES[feature.tint];
          return (
            <li
              key={feature.title}
              data-bento-tile=""
              className={`relative isolate grid grid-rows-[auto_1fr] gap-6 rounded-[1.75rem] p-[clamp(1.25rem,2.2vw,2rem)] ${tint.block} ${tint.ink} ${SPANS[index] ?? ''}`}
            >
              <SpotLayer />
              <div>
                <h3 className="text-[clamp(1.4rem,2.1vw,1.9rem)] font-semibold leading-tight tracking-[-0.03em]">
                  {feature.title}
                </h3>
                <p className="mt-2 max-w-[46ch] text-[clamp(0.98rem,1.1vw,1.08rem)] font-medium leading-snug">
                  {feature.body}
                </p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {feature.points.map((point) => (
                    <li
                      key={point}
                      className="rounded-full bg-surface/55 px-3 py-1 text-sm leading-snug"
                    >
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <div
                aria-hidden="true"
                data-scene=""
                className="relative min-h-[17rem] overflow-hidden rounded-2xl bg-raised p-[clamp(1rem,1.8vw,1.5rem)]"
              >
                <Scene />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
