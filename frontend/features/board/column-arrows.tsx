'use client';

import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import type { RefObject } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { ScrollEdges } from '../../lib/scroll-edges.ts';
import { columnScrollTarget } from './column-strip.ts';

/**
 * A round button over the faded edge of a wide board's columns, shown only
 * while that edge has more beyond it (`edges`, from the strip's own scroll
 * and size: useScrollEdges), each press scrolling one column along (UI
 * review 2, finding C). For the pointer: the keyboard already goes column
 * to column with H and L, the strip following the focused card, so these
 * stay out of the tab order rather than vanish under focus at the end. On
 * a phone the column tabs above the strip do this instead.
 */
export function ColumnArrows({
  strip,
  edges,
}: {
  strip: RefObject<HTMLElement | null>;
  edges: ScrollEdges;
}) {
  const { t } = useT();
  return (
    <>
      {edges.left ? (
        <Arrow side="left" label={t('board.previousColumn')} onPress={() => step(strip, false)} />
      ) : null}
      {edges.right ? (
        <Arrow side="right" label={t('board.nextColumn')} onPress={() => step(strip, true)} />
      ) : null}
    </>
  );
}

/** Below the column headings, so it sits over the first cards' faded edge rather than an options button. */
const ARROW =
  'absolute top-12 z-10 hidden h-8 w-8 items-center justify-center rounded-full border border-line bg-raised text-muted shadow-pop transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content md:flex';

function Arrow({
  side,
  label,
  onPress,
}: {
  side: 'left' | 'right';
  label: string;
  onPress: () => void;
}) {
  const Icon = side === 'left' ? CaretLeftIcon : CaretRightIcon;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onPress}
      data-column-arrow={side}
      className={`${ARROW} ${side === 'left' ? 'left-1' : 'right-1'}`}
    >
      <Icon size={14} weight="bold" />
    </button>
  );
}

/** One column along, gliding unless less motion is asked for. */
function step(strip: RefObject<HTMLElement | null>, forward: boolean) {
  const element = strip.current;
  if (!element) return;
  const from = element.getBoundingClientRect().left - element.scrollLeft;
  const starts = [...element.querySelectorAll<HTMLElement>(':scope > [data-column]')].map(
    (column) => column.getBoundingClientRect().left - from,
  );
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.scrollTo({
    left: columnScrollTarget(starts, element.scrollLeft, forward),
    behavior: still ? 'auto' : 'smooth',
  });
}
