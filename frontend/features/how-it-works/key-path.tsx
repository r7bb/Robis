'use client';

import {
  DatabaseIcon,
  HardDrivesIcon,
  type Icon,
  KeyboardIcon,
  MonitorIcon,
  TrayArrowUpIcon,
} from '@phosphor-icons/react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { ChapterTitle } from '../landing/chapter.tsx';
import { railShare, STOPS, type StopId } from './path-model.ts';

/**
 * One key, followed: a stage that stays on screen while the five steps
 * scroll past it, lighting the stop each one describes.
 *
 * The step being read is found with an IntersectionObserver on a thin band
 * across the middle of the screen, not a scroll listener, so nothing runs
 * while the page is still. With no observer every step stays at full
 * strength and the stage rests on the first stop. Under reduced motion the
 * token jumps between stops instead of travelling.
 */

const ICONS: Record<StopId, Icon> = {
  key: KeyboardIcon,
  local: DatabaseIcon,
  outbox: TrayArrowUpIcon,
  server: HardDrivesIcon,
  teammate: MonitorIcon,
};

/** Which of a list of elements crosses the middle of the screen. */
function useMiddleStep(count: number) {
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [tracking, setTracking] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = items.current.indexOf(entry.target as HTMLLIElement);
          if (index >= 0) setActive(index);
        }
      },
      { rootMargin: '-48% 0px -48% 0px' },
    );
    for (const item of items.current.slice(0, count)) if (item) observer.observe(item);
    setTracking(true);
    return () => observer.disconnect();
  }, [count]);

  return { items, active, tracking };
}

export function KeyPath() {
  const { items, active, tracking } = useMiddleStep(STOPS.length);

  return (
    <section id="one-key" className="mx-auto max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]">
      <div className="pt-[clamp(5rem,14vh,9rem)]">
        <ChapterTitle aside="Pressing 4 moves a card to Done. Here is everywhere that press goes, and the order it goes there in.">
          Follow one key
        </ChapterTitle>
      </div>

      <div className="mt-[clamp(2rem,6vh,4rem)] grid gap-x-[clamp(2rem,5vw,5rem)] pb-[clamp(3rem,10vh,6rem)] lg:grid-cols-12">
        <div className="sticky top-[5rem] z-10 self-start lg:top-[calc(50svh-11rem)] lg:col-span-6">
          <Stage active={active} />
        </div>

        <ol className="lg:col-span-5 lg:col-start-8">
          {STOPS.map((stop, index) => (
            <li
              key={stop.id}
              ref={(element) => {
                items.current[index] = element;
              }}
              data-step=""
              data-active={tracking ? index === active : true}
              aria-current={tracking && index === active ? 'step' : undefined}
              className="flex min-h-[58svh] flex-col justify-center py-8 lg:min-h-[72svh]"
            >
              <p className="font-mono text-sm text-faint">
                {String(index + 1).padStart(2, '0')} / {stop.name}
              </p>
              <h3
                data-step-title=""
                className="mt-3 text-[clamp(1.6rem,2.8vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-content"
              >
                {stop.title}
              </h3>
              <p
                data-step-body=""
                className="mt-4 max-w-[44ch] text-pretty text-[clamp(1rem,1.25vw,1.15rem)] leading-relaxed text-muted"
              >
                {stop.body}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** The five stations on a rail, the token at the current one, and what that stop holds. */
function Stage({ active }: { active: number }) {
  const stop = STOPS[active];
  const share = { '--share': railShare(active) } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      className="rounded-[1.75rem] border border-line bg-raised p-[clamp(1rem,2.4vw,1.75rem)] shadow-[0_30px_70px_-44px_rgb(20_20_20/0.45)]"
    >
      <div className="relative px-[clamp(0.75rem,2vw,1.5rem)] pb-7">
        <div className="absolute inset-x-[calc(clamp(0.75rem,2vw,1.5rem)+1.25rem)] top-5">
          <span className="absolute inset-x-0 h-[2px] -translate-y-1/2 rounded-full bg-line" />
          <span
            data-rail-fill=""
            style={share}
            className="absolute left-0 h-[2px] -translate-y-1/2 rounded-full bg-content"
          />
          <span
            data-packet=""
            style={share}
            className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-tint-lime ring-[5px] ring-tint-lime/35"
          />
        </div>

        <ol className="relative flex justify-between">
          {STOPS.map((each, index) => {
            const StopIcon = ICONS[each.id];
            const state = index === active ? 'here' : index < active ? 'passed' : 'ahead';
            const tone =
              state === 'here'
                ? 'bg-tint-lime text-tint-lime-ink border-transparent'
                : state === 'passed'
                  ? 'bg-content text-surface border-transparent'
                  : 'bg-surface text-muted border-line';
            return (
              <li key={each.id} className="relative grid w-10 justify-items-center">
                <span
                  data-stop=""
                  className={`relative z-10 grid size-10 place-items-center rounded-full border ${tone}`}
                >
                  <StopIcon className="size-[1.1rem]" weight="bold" />
                </span>
                <span
                  className={`absolute top-12 whitespace-nowrap text-[0.6875rem] font-medium sm:text-xs ${
                    state === 'here' ? 'text-content' : 'text-faint'
                  }`}
                >
                  {each.name}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* A sketch of what the stop holds, in the dark of a terminal. */}
      {stop ? (
        <div
          data-on-dark=""
          className="mt-4 rounded-2xl bg-surface p-4 font-mono text-xs sm:text-sm"
        >
          <p className="flex items-center justify-between gap-3 text-faint">
            <span>{stop.name.toLowerCase()}</span>
            <span>sketch, not a capture</span>
          </p>
          <div className="mt-3 grid min-h-[4.5em] content-start gap-1">
            {stop.trace.map((line) => (
              <p key={`${stop.id}-${line}`} className="text-content">
                <span className="text-accent">&gt;</span> {line}
              </p>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
