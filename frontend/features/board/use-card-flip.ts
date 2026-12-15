'use client';

import { type RefObject, useLayoutEffect, useRef } from 'react';
import { type LetGo, takeLetGo } from './let-go.ts';

/**
 * Cards glide to where they now belong instead of jumping: when the board
 * redraws (someone moved a card, a filter changed, an issue came in), each
 * card that moved is played from where it was to where it is, a transform
 * on the compositor for a quarter of a second, then left alone.
 *
 * Positions are measured against the board itself, by offsets rather than
 * the screen, so scrolling the board or a column never reads as a move.
 * Nothing plays on the first draw, for a card that is new, while one is
 * being dragged, under reduced motion, or on the draw that changes `scene`
 * (the board shown as a table, say), where every card moves at once.
 */

const GLIDE_MS = 260;
/** A card let go by a drag glides in from there a little slower, still lifted. */
const LANDING_MS = 340;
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

/**
 * A card just dropped glides from where it was let go (let-go.ts), raised
 * and shadowed as it was carried, and sets down in its place.
 */
function land(card: HTMLElement, from: LetGo) {
  const box = card.getBoundingClientRect();
  const dx = from.left - box.left;
  const dy = from.top - box.top;
  card.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(1.04)`,
        boxShadow: '0 18px 40px -12px rgb(0 0 0 / 0.45)',
      },
      { transform: 'translate(0, 0) scale(1)', boxShadow: '0 0 0 rgb(0 0 0 / 0)' },
    ],
    { duration: LANDING_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

/** What one draw knows: where cards were, whether to move anything at all. */
type Draw = { was: Map<string, Spot> | null; still: boolean; dragging: boolean };

/** Plays one card, if it moved or was just let go, and says where it now is. */
function playCard(card: HTMLElement, spot: Spot, id: string, draw: Draw) {
  const was = draw.was?.get(id);
  const dx = was ? was.x - spot.x : 0;
  const dy = was ? was.y - spot.y : 0;
  const moved = Math.abs(dx) >= STILL_PX || Math.abs(dy) >= STILL_PX;
  const letGo = takeLetGo(id, moved);
  if (draw.still) return;
  if (letGo) return land(card, letGo);
  if (!was || draw.dragging || !moved) return;
  card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
    duration: GLIDE_MS,
    easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  });
}

export function useCardFlip(
  root: RefObject<HTMLElement | null>,
  dragging: boolean,
  scene = '',
): void {
  const spots = useRef<Map<string, Spot> | null>(null);
  const lastScene = useRef(scene);

  // After every draw: play each card that moved from its old spot, then remember the new ones.
  useLayoutEffect(() => {
    const board = root.current;
    if (!board) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sameScene = lastScene.current === scene;
    lastScene.current = scene;
    const draw: Draw = { was: sameScene ? spots.current : null, still, dragging };
    const next = new Map<string, Spot>();
    for (const card of board.querySelectorAll<HTMLElement>('[data-card]')) {
      const id = card.dataset.card;
      if (!id) continue;
      const spot = spotIn(card, board);
      next.set(id, spot);
      playCard(card, spot, id, draw);
    }
    spots.current = next;
  });
}
