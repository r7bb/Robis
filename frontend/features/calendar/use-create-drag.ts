'use client';

import { type PointerEvent, useEffect, useState } from 'react';
import { draftSpan, snapAt } from './create-drag.ts';
import type { Day } from './week-model.ts';

export type Span = { start: Date; minutes: number };

/** Not on a meeting already there: a press on one is for the meeting. */
function onEmptyTime(event: PointerEvent<HTMLElement>): boolean {
  return !(event.target as Element).closest('[data-meeting]');
}

function fractionOf(event: PointerEvent<HTMLElement>): number {
  const box = event.currentTarget.getBoundingClientRect();
  return (event.clientY - box.top) / box.height;
}

/**
 * Pressing on empty time in a day's column and dragging, to make a meeting:
 * the span it would cover while dragging, and the time under a resting
 * mouse. Escape lets go without making anything. A finger scrolls the grid
 * as before; making by touch is the New meeting button's.
 */
export function useCreateDrag({
  day,
  zone,
  enabled,
  onDrafted,
  toDay = (fraction) => fraction,
}: {
  day: Day;
  zone: string;
  enabled: boolean;
  onDrafted: (span: Span) => void;
  /** A fraction of the column to a fraction of the day, when the column shows only some hours. */
  toDay?: (fraction: number) => number;
}) {
  const at = (event: PointerEvent<HTMLElement>) => toDay(fractionOf(event));
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  // The quarter hour under the mouse, as a time, so a move within the same
  // quarter hour leaves the column as it is.
  const [hover, setHover] = useState<number | null>(null);
  const dragging = drag !== null;

  useEffect(() => {
    if (!dragging) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setDrag(null);
    };
    // Caught on the way down, so letting go of a drag is all Escape does:
    // the page's own Escape (leaving Share free time) sees it was used.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dragging]);

  const handlers = enabled
    ? {
        onPointerDown: (event: PointerEvent<HTMLElement>) => {
          if (event.button !== 0 || event.pointerType === 'touch' || !onEmptyTime(event)) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          const from = at(event);
          setDrag({ from, to: from });
          setHover(null);
        },
        onPointerMove: (event: PointerEvent<HTMLElement>) => {
          const to = at(event);
          if (drag) {
            setDrag({ ...drag, to });
            return;
          }
          setHover(
            event.pointerType === 'mouse' && onEmptyTime(event)
              ? snapAt(day, to, zone).getTime()
              : null,
          );
        },
        onPointerUp: (event: PointerEvent<HTMLElement>) => {
          if (!drag) return;
          setDrag(null);
          onDrafted(draftSpan(day, zone, drag.from, at(event)));
        },
        onPointerCancel: () => setDrag(null),
        onPointerLeave: () => setHover(null),
      }
    : {};

  return {
    handlers,
    /** The meeting being drawn, while the button is held. */
    live: drag ? draftSpan(day, zone, drag.from, drag.to) : null,
    /** The quarter hour under a resting mouse, when not drawing. */
    hoverAt: !drag && hover !== null ? new Date(hover) : null,
  };
}
