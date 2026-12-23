'use client';

import Link from 'next/link';
import { type RefObject, useCallback, useRef, useState } from 'react';
import { FILLED, OUTLINED } from './band.tsx';
import { type FieldMode, modeForLetter } from './field-modes.ts';
import { LazyField, LazySyncDemo, WhenNear } from './lazy.tsx';
import { Counter, Reveal } from './motion.tsx';
import { NameStage } from './name-stage.tsx';

/**
 * The opening of the landing page, in two acts over one live background.
 *
 * First the name, with the promise and the way in under it from the first
 * paint. Scrolling starts the letters: the name stays pinned and walks
 * through what each one stands for (`NameStage`), then, the word whole again,
 * the promise returns with what Robis is. Then the evidence: a demo that
 * lets you cut the network and try to lose something.
 *
 * The field is one sticky layer under both acts, so it never stops. It takes
 * each letter's formation while the name is pinned, then mirrors the demo:
 * grey when the network is cut, a swell on each keystroke, a ring on merge.
 */

/** Three measured figures, short enough to read in a glance. */
const HERO_PROOF = [
  { value: 7.0, decimals: 1, suffix: 'ms', label: 'to read a board' },
  { value: 3600, decimals: 0, suffix: '', label: 'requests a second' },
  { value: 4.1, decimals: 1, suffix: 'ms', label: 'to reach everyone' },
] as const;

export function Hero({
  href,
  label,
  tryIt = false,
  sentinel,
}: {
  href: string;
  label: string;
  /** Offer a visitor the way in without an account: a sandbox for a day. */
  tryIt?: boolean;
  /** Placed after the name; the page shows its header once this scrolls away. */
  sentinel: RefObject<HTMLDivElement | null>;
}) {
  const [letter, setLetter] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [pulse, setPulse] = useState(0);
  // Keystrokes go straight to the field through a ref; a state update per
  // keystroke would re-render the whole hero every few dozen milliseconds.
  const lastKeystroke = useRef(Number.NEGATIVE_INFINITY);

  const onLetter = useCallback((next: string | null) => setLetter(next), []);

  // The demo's network switch wins: cutting it greys the field wherever the
  // page is. Otherwise the field takes the lit letter's formation.
  const mode: FieldMode = offline ? 'offline' : modeForLetter(letter);

  return (
    // `overflow-x-clip`, not `overflow-hidden`: hidden would make this the
    // scroll container for its sticky children and stop them pinning.
    <section className="relative isolate overflow-x-clip bg-surface-deep">
      <div aria-hidden="true" className="sticky top-0 -z-10 h-[100svh]">
        <WhenNear className="h-full w-full">
          <LazyField mode={mode} pulse={pulse} activityAt={lastKeystroke} />
        </WhenNear>
        {/* Darkens the top behind the name and fades the bottom edge into
            the band, so the near edge of the plane stays visible. */}
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(var(--surface-deep)/0.5),transparent_35%,transparent_85%,rgb(var(--surface-deep)))]" />
      </div>

      <div className="-mt-[100svh]">
        {/* The page's only h1, there from the first paint: the letters are
            buttons, so the name itself cannot be the heading. */}
        <h1 className="sr-only">Robis: keep working offline.</h1>
        <NameStage
          onLetter={onLetter}
          lead={<HeroIntro href={href} label={label} tryIt={tryIt} brief />}
          intro={<HeroIntro href={href} label={label} tryIt={tryIt} />}
        />
        <div ref={sentinel} aria-hidden="true" className="h-px" />

        <div className="mx-auto w-full max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]">
          <div className="grid border-t border-white/10 lg:grid-cols-12 lg:gap-x-12">
            {/* `isolate` so the backing below sits behind the words but over
                the field: the heading reads on calm ground, not on the dots. */}
            <div className="relative isolate py-[clamp(3rem,8vh,6rem)] lg:col-span-5">
              <div
                aria-hidden="true"
                className="absolute -inset-x-4 inset-y-[clamp(1.5rem,5vh,4rem)] -z-10 rounded-2xl bg-surface-deep/85 sm:-inset-x-6"
              />
              <Reveal>
                {/* The demo's own heading: the promise itself is the page's h1,
                    under the name once its letters have had their turn (HeroIntro). */}
                <h2 className="max-w-[20ch] text-balance text-[clamp(2rem,3.4vw,3.25rem)] font-semibold leading-[1.06] tracking-[-0.035em] text-content">
                  Switch the network off and keep typing
                </h2>
              </Reveal>

              <Reveal delay={80}>
                <p className="mt-5 max-w-[38ch] text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
                  Type on either side, switch the network off, keep typing, then switch it back on.
                  Both sides end up with every word.
                </p>
              </Reveal>

              <Reveal delay={160}>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link href="/how-it-works" className={OUTLINED}>
                    How it works
                  </Link>
                </div>
              </Reveal>
            </div>

            <div className="border-t border-white/10 py-[clamp(3rem,8vh,6rem)] lg:col-span-7 lg:border-t-0">
              <Reveal delay={200}>
                {/* Its height reserved, so nothing below moves when it arrives. */}
                <WhenNear className="min-h-[514px] sm:min-h-[299px]">
                  <LazySyncDemo
                    onNetwork={({ online, merged }) => {
                      setOffline(!online);
                      if (online && merged > 0) setPulse((count) => count + 1);
                    }}
                    onActivity={() => {
                      lastKeystroke.current = performance.now();
                    }}
                  />
                </WhenNear>
              </Reveal>
            </div>
          </div>

          <Reveal className="pb-[clamp(3rem,8vh,6rem)]">
            <div className="border-t border-white/10 py-6">
              <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-3">
                {HERO_PROOF.map((item) => (
                  <div key={item.label} className="flex items-baseline gap-2">
                    <dt className="sr-only">{item.label}</dt>
                    <dd className="text-lg font-medium tabular-nums text-content">
                      <Counter value={item.value} decimals={item.decimals} suffix={item.suffix} />
                    </dd>
                    <dd className="text-sm text-muted">{item.label}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-faint">
                Measured by the benchmark in this repository.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/**
 * The words under the name: the promise and the way in. On the first screen
 * (`brief`) that is all, so the first screen is already useful; once the
 * letters have had their turn it comes back with what Robis is.
 */
function HeroIntro({
  href,
  label,
  tryIt,
  brief = false,
}: {
  href: string;
  label: string;
  tryIt: boolean;
  brief?: boolean;
}) {
  return (
    <div className="flex flex-col items-center">
      {/* Kept small so the name stays the main heading; the h1 is in Hero. */}
      <p className="text-balance text-[clamp(1.05rem,1.5vw,1.35rem)] font-medium leading-tight tracking-[-0.01em] text-content">
        Keep working offline.
      </p>
      {brief ? null : (
        <p className="mx-auto mt-2 max-w-[44ch] text-balance text-[clamp(0.92rem,1.1vw,1.05rem)] leading-relaxed text-muted">
          Issues, documents, chat and meetings in one workspace, live for everyone and still working
          when the network is not.
        </p>
      )}
      {/* Stacked at one width on a phone, side by side from sm up. */}
      <div className="mt-6 flex w-full max-w-xs flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row sm:flex-wrap sm:justify-center">
        <Link href={href} className={FILLED}>
          {label}
        </Link>
        {tryIt ? (
          <Link href="/try" className={OUTLINED}>
            Try it without an account
          </Link>
        ) : (
          <Link href="/how-it-works" className={OUTLINED}>
            How it works
          </Link>
        )}
      </div>
    </div>
  );
}
