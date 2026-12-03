import type { DocumentAwareness } from '@robis/shared';

/** Far beyond any real caret or board position; keeps numbers sane for every reader. */
const LIMIT = 1_000_000;

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= LIMIT ? value : null;

function pointOf(value: unknown): DocumentAwareness['point'] {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  const px = finite(x);
  const py = finite(y);
  return px === null || py === null ? null : { x: px, y: py };
}

/**
 * Awareness comes straight off the wire and goes straight out to every
 * other editor, so it is rebuilt from the fields it may hold: a caret, a
 * selection end, a pointer on a whiteboard. Anything else, such as a
 * `name` or `userId` meant to pass for someone else, is dropped here.
 */
export function cleanAwareness(state: unknown): DocumentAwareness {
  const raw = typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {};
  return { cursor: finite(raw.cursor), anchor: finite(raw.anchor), point: pointOf(raw.point) };
}
