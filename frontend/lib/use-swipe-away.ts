'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { alongEdge, type SwipeEdge, swipeCloses, swipeIntent } from './swipe-away.ts';

/** A spring back, when a swipe let go was not far enough to close the sheet. */
const SPRING_MS = 220;

const scrollsOn = (node: Element, axis: 'x' | 'y') => {
  const style = getComputedStyle(node);
  const overflow = axis === 'x' ? style.overflowX : style.overflowY;
  if (overflow !== 'auto' && overflow !== 'scroll') return false;
  return axis === 'x' ? node.scrollWidth > node.clientWidth : node.scrollHeight > node.clientHeight;
};

/**
 * Where a finger is busy with something of its own: typing, a slider, a
 * strip that scrolls sideways, or, for a sheet swiped down, a list
 * scrolled down that has to scroll back up first. A picker or a button is
 * not: a swipe across one never opens it, as the swipe takes the touch
 * from the tap.
 */
function busyAt(target: EventTarget | null, sheet: HTMLElement, edge: SwipeEdge): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest('input, textarea, [contenteditable="true"]')) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (edge === 'bottom') {
      if (scrollsOn(node, 'y') && node.scrollTop > 0) return true;
    } else if (node !== sheet && scrollsOn(node, 'x')) {
      return true;
    }
    if (node === sheet) break;
  }
  return false;
}

/** How far a sheet can travel towards `edge`: its height for the bottom, else its width. */
const sizeTowards = (sheet: HTMLElement, edge: SwipeEdge) =>
  edge === 'bottom' ? sheet.offsetHeight : sheet.offsetWidth;

/** Where a sheet sits when moved `offset` towards `edge`. */
function translateFor(offset: number, edge: SwipeEdge): string {
  if (!offset) return '';
  if (edge === 'bottom') return `0 ${offset}px`;
  return `${edge === 'left' ? -offset : offset}px 0`;
}

/**
 * A sheet that a finger swipes back to its edge (swipe-away.ts), the right
 * one unless it came in from the `left` or rises from the `bottom`: it
 * follows the finger, closes through `onAway` when let go far enough or
 * flicked, and springs back otherwise. `showing` names what it shows, so
 * a new one starts where it belongs. A scroll, a field, or a sideways
 * strip inside it keep their own touches.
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
    let moved = 0;

    const place = (offset: number, eased: boolean) => {
      sheet.style.transition = eased ? `translate ${SPRING_MS}ms var(--ease)` : 'none';
      sheet.style.translate = translateFor(offset, edge);
    };

    function fingerOf(event: TouchEvent): Touch | null {
      for (let i = 0; i < event.changedTouches.length; i++) {
        const touch = event.changedTouches.item(i);
        if (touch && touch.identifier === start?.finger) return touch;
      }
      return null;
    }

    /** A swipe given up part way (a second finger): the sheet goes back where it was. */
    function abandon() {
      if (mode === 'swipe') place(0, true);
      mode = 'undecided';
      start = null;
    }

    function onStart(event: TouchEvent) {
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || busyAt(event.target, sheet, edge)) {
        abandon();
        return;
      }
      start = {
        x: touch.clientX,
        y: touch.clientY,
        at: performance.now(),
        finger: touch.identifier,
      };
      mode = 'undecided';
      moved = 0;
    }

    function onMove(event: TouchEvent) {
      const touch = start && fingerOf(event);
      if (!start || !touch) return;
      const { along, across } = alongEdge(touch.clientX - start.x, touch.clientY - start.y, edge);
      if (mode === 'undecided') mode = swipeIntent(along, across);
      if (mode !== 'swipe') return;
      // Towards the edge: the sheet follows the finger, and the page under it stays put.
      event.preventDefault();
      moved = Math.max(0, along);
      place(moved, false);
    }

    function onEnd(event: TouchEvent) {
      if (!start || !fingerOf(event)) return;
      const quick = performance.now() - start.at;
      start = null;
      if (mode !== 'swipe') return;
      if (swipeCloses(moved, quick, sizeTowards(sheet, edge))) latest.current();
      // Not far enough, or asked to stay (words not saved): it comes back.
      if (sheet.dataset.leaving === undefined) place(0, true);
    }

    sheet.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: a swipe towards the edge has to be able to keep the page still.
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', abandon);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', abandon);
      sheet.style.transition = '';
      sheet.style.translate = '';
    };
  }, [ref, showing, edge]);
}
