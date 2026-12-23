'use client';

import Image from 'next/image';
import { type CSSProperties, useId, useState } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { AutoToggle, ProgressLine, useAutoAdvance } from './auto-advance.tsx';
import { SCREENS } from './screens.ts';
import { FEATURES } from './story-copy.ts';
import './features.css';

/** How long each feature holds the stage before the next takes it, in ms. */
const DWELL_MS = 6500;

/**
 * What Robis does, four things on one stage that plays by itself.
 *
 * On one side the four, as an accordion: the one showing is open, with a
 * line filling under its name. On the other a block of its colour with a
 * window onto the real app, which glides across the screenshot to the part
 * the feature is about (or fades to another screen) each time the next one
 * comes up. Choosing a feature shows it at once; the pause button, the
 * pointer and focus hold it; under reduced motion it waits to be chosen
 * (`auto-advance.tsx`).
 */
export function Features() {
  const [shown, setShown] = useState(0);
  const auto = useAutoAdvance<HTMLDivElement>(DWELL_MS);
  const id = useId();
  const feature = FEATURES[shown] ?? FEATURES[0];
  const advance = () => setShown((current) => (current + 1) % FEATURES.length);
  if (!feature) return null;

  const crop = {
    '--crop-zoom': feature.zoom,
    '--crop-x': feature.x,
    '--crop-y': feature.y,
  } as CSSProperties;

  return (
    <section
      aria-labelledby="features-title"
      data-dots=""
      className="relative px-[clamp(1rem,3vw,2.5rem)] py-[clamp(5rem,14vh,9rem)]"
    >
      <div className="mx-auto flex max-w-[1400px] items-end justify-between gap-6">
        <h2
          id="features-title"
          className="text-[clamp(2.2rem,4.8vw,4.25rem)] font-semibold leading-[1] tracking-[-0.045em] text-content"
        >
          Everything around the work, in one place
        </h2>
        {auto.reduced ? null : (
          <AutoToggle
            stopped={auto.stopped}
            onToggle={auto.toggle}
            label="the features"
            className="shrink-0 text-content"
          />
        )}
      </div>

      <div
        ref={auto.hostRef}
        {...auto.hostProps}
        data-features=""
        data-tints="bright"
        className="mx-auto mt-[clamp(2.5rem,6vh,4rem)] max-w-[1400px]"
      >
        <ol data-feature-list="">
          {FEATURES.map((item, index) => {
            const open = index === shown;
            const tint = TINT_CLASSES[item.tint];
            return (
              <li key={item.title} data-feature="" data-open={open}>
                <h3>
                  <button
                    type="button"
                    id={`${id}-name-${index}`}
                    aria-expanded={open}
                    aria-controls={`${id}-about-${index}`}
                    onClick={() => setShown(index)}
                    data-feature-name=""
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content"
                  >
                    <span aria-hidden="true" data-feature-chip="" className={tint.block} />
                    {item.title}
                  </button>
                </h3>
                {open && auto.running ? (
                  <ProgressLine step={shown} onDone={advance} className="mt-3 text-content" />
                ) : null}
                <div id={`${id}-about-${index}`} hidden={!open} data-feature-about="">
                  <p className="max-w-[44ch] text-[clamp(1rem,1.2vw,1.1rem)] font-medium leading-snug text-content">
                    {item.body}
                  </p>
                  <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5">
                    {item.points.map((point) => (
                      <li
                        key={point}
                        className="flex items-center gap-2.5 text-[0.95rem] leading-snug text-content"
                      >
                        <span
                          aria-hidden="true"
                          className={`size-2 shrink-0 rounded-[3px] ${tint.block} ring-1 ring-content/20`}
                        />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ol>

        <div data-feature-stage="" className={TINT_CLASSES[feature.tint].block}>
          {/* Decorative: the open feature's own words say what the window shows. */}
          <div data-crop="" style={crop}>
            {SCREENS.map((screen, index) => (
              <Image
                key={screen.src}
                src={screen.src}
                alt=""
                width={2880}
                height={1800}
                sizes="(max-width: 1024px) 200vw, 1400px"
                data-shown={index === feature.screen}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
