/**
 * A board card answering what just happened to it, set on its element so
 * nothing re-renders, and played once (globals.css). Under reduced motion
 * neither plays.
 */

/** How long after a live change the board has usually re-read it and drawn the card anew. */
const AFTER_PULL_MS = 450;

/** Marks the card with `attribute` until its animation ends. */
function play(id: string, attribute: 'landed' | 'flash') {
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
