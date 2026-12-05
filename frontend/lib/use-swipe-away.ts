'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { type SwipeEdge, swipeCloses, swipeIntent, towardsEdge } from './swipe-away.ts';

/** A spring back, when a swipe let go was not far enough to close the sheet. */
const SPRING_MS = 220;

/**
 * Where a finger is busy with something of its own: typing, a slider, or a
 * strip that scrolls sideways. A picker or a button is not: a swipe across
 * one never opens it, as the swipe takes the touch from the tap.
 */
function busyAt(target: EventTarget | null, sheet: HTMLElement): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest('input, textarea, [contenteditable="true"]')) return true;
  for (let node: Element | null = target; node && node !== sheet; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowX;
    const scrolls = overflow === 'auto' || overflow === 'scroll';
    if (scrolls && node.scrollWidth > node.clientWidth) return true;
  }
  return false;
}

/**
 * A side sheet that a finger swipes back to its edge (swipe-away.ts), the
 * right one unless it came in from the `left`:
 * it follows the finger, closes through `onAway` when let go far enough or
 * flicked, and springs back otherwise. `showing` names what it shows, so a
 * new one starts where it belongs. A scroll, a field, or a sideways strip
 * inside it keep their own touches.
 */
export function useSwipeAway(
  ref: RefObject<HTMLElement | null>,
  onAway: () => void,
  showing: string | null,
  edge: SwipeEdge = 'right',
) {
  const latest = useRef(onAway);
  latest.current = onAway;

  useEffect(() => {
    const found = ref.current;
    if (!found || !showing) return;
    const sheet: HTMLElement = found;
    let start: { x: number; y: number; at: number; finger: number } | null = null;
    let mode: ReturnType<typeof swipeIntent> = 'undecided';
    let dx = 0;

    const place = (offset: number, eased: boolean) => {
      sheet.style.transition = eased ? `translate ${SPRING_MS}ms var(--ease)` : 'none';
      sheet.style.translate = offset ? `${towardsEdge(offset, edge)}px 0` : '';
    };

    function fingerOf(event: TouchEvent): Touch | null {
      for (let i = 0; i < event.changedTouches.length; i++) {
        const touch = event.changedTouches.item(i);
        if (touch && touch.identifier === start?.finger) return touch;
      }
      return null;
    }

    function onStart(event: TouchEvent) {
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || busyAt(event.target, sheet)) {
        start = null;
        return;
      }
      start = {
        x: touch.clientX,
        y: touch.clientY,
        at: performance.now(),
        finger: touch.identifier,
      };
      mode = 'undecided';
      dx = 0;
    }

    function onMove(event: TouchEvent) {
      const touch = start && fingerOf(event);
      if (!start || !touch) return;
      const moved = towardsEdge(touch.clientX - start.x, edge);
      if (mode === 'undecided') mode = swipeIntent(moved, touch.clientY - start.y);
      if (mode !== 'swipe') return;
      // Across: the sheet follows the finger, and the page under it stays put.
      event.preventDefault();
      dx = Math.max(0, moved);
      place(dx, false);
    }

    function onEnd(event: TouchEvent) {
      if (!start || !fingerOf(event)) return;
      const quick = performance.now() - start.at;
      start = null;
      if (mode !== 'swipe') return;
      if (swipeCloses(dx, quick, sheet.offsetWidth)) latest.current();
      // Not far enough, or asked to stay (words not saved): it comes back.
      if (sheet.dataset.leaving === undefined) place(0, true);
    }

    function onCancel() {
      if (mode === 'swipe') place(0, true);
      start = null;
    }

    sheet.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: a swipe across has to be able to keep the page still.
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', onCancel);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', onCancel);
      sheet.style.transition = '';
      sheet.style.translate = '';
    };
  }, [ref, showing, edge]);
}
