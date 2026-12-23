import Image from 'next/image';
import type { CSSProperties } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { screenAt } from './screens.ts';
import { FEATURES, type Feature } from './story-copy.ts';
import './features.css';

/**
 * Four cards that stack as they scroll: each pins a little lower than the
 * last, and the one underneath sinks back as the next arrives. Words
 * on one side, a block of colour holding a piece of the real app on the
 * other. On small screens, or without scroll-driven animation, they are a
 * plain list of cards (`features.css`).
 */
export function Features() {
  return (
    <section
      aria-labelledby="features-title"
      data-dots=""
      className="relative px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(5rem,14vh,9rem)]"
    >
      <h2
        id="features-title"
        className="mx-auto max-w-[1400px] text-[clamp(2.2rem,4.8vw,4.25rem)] font-semibold leading-[1] tracking-[-0.045em] text-content"
      >
        Everything around the work, in one place
      </h2>

      <ol data-features="" data-tints="bright" style={{ '--n': FEATURES.length } as CSSProperties}>
        {FEATURES.map((feature, index) => (
          <FeatureCard key={feature.title} feature={feature} index={index} />
        ))}
      </ol>
    </section>
  );
}

function FeatureCard({ feature, index }: { feature: Feature; index: number }) {
  const tint = TINT_CLASSES[feature.tint];
  const screen = screenAt(feature.screen);
  const crop = {
    '--zoom': feature.zoom,
    '--x': feature.x,
    '--y': feature.y,
  } as CSSProperties;

  return (
    <li data-feature="" style={{ '--i': index } as CSSProperties}>
      <div data-feature-words="">
        <h3 className="text-[clamp(1.6rem,2.6vw,2.4rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-content">
          {feature.title}
        </h3>
        <p className="mt-4 max-w-[38ch] text-[clamp(1rem,1.25vw,1.15rem)] font-medium leading-snug text-content">
          {feature.body}
        </p>
        <ul className="mt-8 grid divide-y divide-line">
          {feature.points.map((point) => (
            <li
              key={point}
              className="flex items-center gap-3 py-3 text-[clamp(0.98rem,1.15vw,1.1rem)] text-content"
            >
              <span
                aria-hidden="true"
                className={`size-2.5 shrink-0 rounded-[3px] ${tint.block} ring-1 ring-content/20`}
              />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div data-feature-shot="" className={tint.block}>
        <div data-crop="" style={crop}>
          {/* Decorative: the card's own words say what the crop shows. */}
          <Image
            src={screen.src}
            alt=""
            width={2880}
            height={1800}
            sizes="(max-width: 1024px) 200vw, 1400px"
          />
        </div>
      </div>
    </li>
  );
}
