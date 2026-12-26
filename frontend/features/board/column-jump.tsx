'use client';

import type { BoardColumn } from '@robis/shared';
import { type RefObject, useEffect, useState } from 'react';
import { statusLabel } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { segmentedStyle } from '../../lib/segmented.ts';
import { columnAt, scrollFor, showsColumnJump } from './column-strip.ts';

/** How far apart two columns sit in the strip: a column's width and the gap after it. */
function stepOf(strip: HTMLElement): number {
  const [first, second] = strip.querySelectorAll<HTMLElement>('[data-column]');
  if (!first) return 0;
  return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
}

/**
 * Above a board's columns on a phone, where they sit side by side: each
 * column's name and count, the one in view marked by a pill that slides
 * along as the columns are swiped, and a tap on one scrolls to it.
 * Wider, every column is in view and this is not shown.
 */
export function ColumnJump({
  columns,
  counts,
  strip,
}: {
  columns: readonly BoardColumn[];
  /** Cards shown by column key. */
  counts: ReadonlyMap<string, number>;
  strip: RefObject<HTMLElement | null>;
}) {
  const [inView, setInView] = useState(0);
  const { t, locale } = useT();

  // Follows the strip's scroll, at most once a frame, drawing only on a change of column.
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      setInView(columnAt(element.scrollLeft, stepOf(element), columns.length));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      element.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [strip, columns.length]);

  function jumpTo(index: number) {
    const element = strip.current;
    if (!element) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollTo({
      left: scrollFor(index, stepOf(element)),
      behavior: still ? 'auto' : 'smooth',
    });
  }

  if (!showsColumnJump(columns.length)) return null;

  return (
    <nav
      aria-label={t('board.columns')}
      className="segmented mt-5 grid gap-1 rounded-xl border border-line/70 bg-surface p-1 md:hidden"
      style={{
        gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
        ...segmentedStyle(columns.length, inView, { radius: '10px', pill: 'raised' }),
      }}
    >
      {columns.map((column, index) => (
        <button
          key={column.key}
          type="button"
          aria-current={index === inView ? 'true' : undefined}
          onClick={() => jumpTo(index)}
          className={`min-w-0 truncate rounded-lg px-1 py-1.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
            index === inView ? 'font-medium text-content' : 'text-muted hover:text-content'
          }`}
        >
          {column.name ?? statusLabel(column.status, locale)}{' '}
          <span className="tabular-nums text-faint">{counts.get(column.key) ?? 0}</span>
        </button>
      ))}
    </nav>
  );
}
