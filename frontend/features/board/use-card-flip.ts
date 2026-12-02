'use client';

import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Cards glide to where they now belong instead of jumping: when the board
 * redraws (someone moved a card, a filter changed, an issue came in), each
 * card that moved is played from where it was to where it is, a transform
 * on the compositor for a quarter of a second, then left alone.
 *
 * Positions are measured against the board itself, by offsets rather than
 * the screen, so scrolling the board or a column never reads as a move.
 * Nothing plays on the first draw, for a card that is new, while one is
 * being dragged, or under reduced motion.
 */

const GLIDE_MS = 260;
/** A move smaller than this is a rounding difference, not a move. */
const STILL_PX = 1;

type Spot = { x: number; y: number };

/**
 * Where an element sits within `root`, as the sum of its offsets up to it.
 * An offset is measured from its parent's padding edge whatever that parent
 * is scrolled to, so scrolling the board or a column never counts as a move.
 */
function spotIn(element: HTMLElement, root: HTMLElement): Spot {
  let x = 0;
  let y = 0;
  let at: HTMLElement | null = element;
  while (at && at !== root) {
    x += at.offsetLeft;
    y += at.offsetTop;
    at = at.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

export function useCardFlip(root: RefObject<HTMLElement | null>, dragging: boolean): void {
  const spots = useRef<Map<string, Spot> | null>(null);

  // After every draw: play each card that moved from its old spot, then remember the new ones.
  useLayoutEffect(() => {
    const board = root.current;
    if (!board) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, Spot>();
    for (const card of board.querySelectorAll<HTMLElement>('[data-card]')) {
      const id = card.dataset.card;
      if (!id) continue;
      const spot = spotIn(card, board);
      next.set(id, spot);
      const was = spots.current?.get(id);
      if (!was || still || dragging) continue;
      const dx = was.x - spot.x;
      const dy = was.y - spot.y;
      if (Math.abs(dx) < STILL_PX && Math.abs(dy) < STILL_PX) continue;
      card.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: GLIDE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
    }
    spots.current = next;
  });
}
