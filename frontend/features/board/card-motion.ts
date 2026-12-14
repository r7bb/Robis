/**
 * A board card answering what just happened to it, set on its element so
 * nothing re-renders, and played once (globals.css). Under reduced motion
 * neither plays.
 */

import type { IssueStatus } from '@robis/shared';

/** How long a card gliding in from where it was let go takes, before it celebrates. */
const AFTER_GLIDE_MS = 320;

/** How long after a live change the board has usually re-read it and drawn the card anew. */
const AFTER_PULL_MS = 450;

/** Marks the card with `attribute` until its animation ends. */
function play(id: string, attribute: 'landed' | 'flash' | 'done') {
  const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
  if (!card) return;
  card.dataset[attribute] = '';
  card.addEventListener('animationend', () => delete card.dataset[attribute], { once: true });
}

/** A dropped card settles where it lands, so a drop reads as placed rather than teleported. */
export function settle(id: string): void {
  requestAnimationFrame(() => play(id, 'landed'));
}

/**
 * A card someone else just changed glows once, so a live board shows what
 * moved without anyone having to spot it. Waits for the board to re-read
 * the card first.
 */
export function flashChanged(id: string): void {
  setTimeout(() => requestAnimationFrame(() => play(id, 'flash')), AFTER_PULL_MS);
}

/** Moved into Done from another column: finished, not just reordered there. */
export function finishes(from: IssueStatus, to: IssueStatus): boolean {
  return to === 'DONE' && from !== 'DONE';
}

/**
 * A card just finished gets a moment of its own: a ring and a tick, once
 * it has landed. Under reduced motion nothing plays.
 */
export function celebrate(id: string): void {
  setTimeout(() => requestAnimationFrame(() => play(id, 'done')), AFTER_GLIDE_MS);
}
