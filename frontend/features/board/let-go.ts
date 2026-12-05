/**
 * Where a dragged card was let go, kept until the board draws it in its
 * new place, so it can glide from under the pointer or finger into that
 * place (`useCardFlip`) rather than from where it started out.
 *
 * A move waits for the draw where the card has actually moved: the draw
 * that lets go of it comes first and finds it where it was. A card let go
 * beside its own place (or nowhere) glides home on the very next draw.
 * One not drawn again soon (the write failed) is forgotten.
 */

/** Where a card was let go: the top left of the card as it was carried, on the screen. */
export type LetGo = { left: number; top: number };

type Waiting = LetGo & { moving: boolean; at: number };

/** Longer than any write and redraw should take. */
export const LET_GO_TTL_MS = 2000;

const waiting = new Map<string, Waiting>();

/** Notes that card `id` was let go at `from`; `moving`, it is going somewhere else. */
export function noteLetGo(id: string, from: LetGo, moving: boolean, now = performance.now()) {
  waiting.set(id, { ...from, moving, at: now });
}

/**
 * Where card `id` was let go, once, if this draw is the one to play it
 * from there: for a move, the draw where it `moved`.
 */
export function takeLetGo(id: string, moved: boolean, now = performance.now()): LetGo | null {
  const found = waiting.get(id);
  if (!found) return null;
  if (now - found.at > LET_GO_TTL_MS) {
    waiting.delete(id);
    return null;
  }
  if (found.moving && !moved) return null;
  waiting.delete(id);
  return { left: found.left, top: found.top };
}
