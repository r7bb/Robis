'use client';

import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { type RefObject, useRef } from 'react';
import { usePullRefresh } from './use-pull-refresh.ts';

/**
 * The mark a phone's screen shows as its top is pulled down to refresh
 * (use-pull-refresh.ts): a round button's worth of arrow that comes down
 * from under the top bar, turning as it comes, and spins while the screen
 * fetches. Hidden from `md` up, where nothing is pulled.
 */
export function PullToRefresh({ page }: { page: RefObject<HTMLElement | null> }) {
  const mark = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLSpanElement>(null);
  usePullRefresh(page, mark, said);

  return (
    <>
      {/* Clipped to the screen's top, so the mark never shows over the bar above it. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-32 overflow-hidden md:hidden"
      >
        <div
          ref={mark}
          className="pull-mark absolute left-1/2 top-0 -ml-5 -mt-12 grid size-10 place-items-center rounded-full border border-line bg-raised text-content opacity-0 shadow-lg"
        >
          <ArrowClockwiseIcon size={18} weight="bold" className="pull-turn" />
        </div>
      </div>
      <span ref={said} role="status" className="sr-only" />
    </>
  );
}
