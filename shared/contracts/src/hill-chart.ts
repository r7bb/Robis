/**
 * Hill charts, as Basecamp draws them: each piece of a board's work is a dot
 * on a hill. Going up (0 to 50) is figuring it out, the unknowns still
 * being worked through; going down (50 to 100) is making it happen, the
 * way known. People place the dots by feel; every move is kept, so the
 * chart can show where a dot was a week ago. Kept apart from the database
 * and the screen, so the API, the chart and the tests agree on the curve.
 */

/** The foot of the hill, where nothing has been figured out yet. */
export const HILL_MIN = 0;
/** The other foot: done. */
export const HILL_MAX = 100;
/** The top: everything figured out, only the doing left. */
export const HILL_TOP = 50;
/** How far an arrow key moves a dot. */
export const HILL_STEP = 5;
/** How far Page Up and Page Down move a dot. */
export const HILL_BIG_STEP = 25;
/** "Since last week": the ghost dot shows where each dot was this many days ago. */
export const HILL_GHOST_DAYS = 7;
/** The most moves the history under the chart lists. */
export const HILL_HISTORY_MAX = 20;
/** The most open parent issues a board without milestones puts on its hill. */
export const HILL_ISSUES_MAX = 20;

/** What a dot stands for: one of the board's milestones, or an open parent issue. */
export const HILL_SUBJECT_KINDS = ['milestone', 'issue'] as const;
export type HillSubjectKind = (typeof HILL_SUBJECT_KINDS)[number];

/** Which side of the hill a dot is on. */
export type HillPhase = 'uphill' | 'downhill';

/** The drawing's size: the hill fills it less the padding on each side. */
export type HillBox = { width: number; height: number; padX: number; padY: number };

/**
 * A place on the hill as given, made whole and kept between its feet. Not a
 * number at all is the foot of the hill.
 */
export function snapPosition(raw: number): number {
  if (!Number.isFinite(raw)) return HILL_MIN;
  return Math.min(HILL_MAX, Math.max(HILL_MIN, Math.round(raw)));
}

/** Uphill below the top, downhill from it on: at the top the figuring out is done. */
export function hillPhase(position: number): HillPhase {
  return snapPosition(position) < HILL_TOP ? 'uphill' : 'downhill';
}

/**
 * How high the hill is at a place, 0 at either foot and 1 at the top: one
 * smooth wave, the same going up as coming down.
 */
export function hillHeight(position: number): number {
  const share = snapPosition(position) / HILL_MAX;
  return (1 - Math.cos(2 * Math.PI * share)) / 2;
}

const rounded = (value: number) => Math.round(value * 10) / 10;

/** Where a place on the hill is drawn, in the box's own units, y growing down. */
export function hillPoint(position: number, box: HillBox): { x: number; y: number } {
  const across = box.width - 2 * box.padX;
  const up = box.height - 2 * box.padY;
  return {
    x: rounded(box.padX + (snapPosition(position) / HILL_MAX) * across),
    y: rounded(box.height - box.padY - hillHeight(position) * up),
  };
}

/** The hill's outline as an SVG path, foot to foot, in `steps` straight pieces. */
export function hillPath(box: HillBox, steps = 50): string {
  const points = Array.from({ length: steps + 1 }, (_, at) =>
    hillPoint((at / steps) * HILL_MAX, box),
  );
  return points.map((p, at) => `${at === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
}

/**
 * The place on the hill under a point across the drawing (a pointer's x in
 * the box's units): the dot follows the hill whatever height it is dragged at.
 */
export function positionAt(x: number, box: HillBox): number {
  const across = box.width - 2 * box.padX;
  if (across <= 0) return HILL_MIN;
  return snapPosition(((x - box.padX) / across) * HILL_MAX);
}

/**
 * Where a key moves a dot: arrows a step either way, Page Up and Down a
 * bigger one, Home and End to either foot. Null for any other key, which
 * the dot leaves to the page.
 */
export function steppedPosition(position: number, key: string): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return snapPosition(position + HILL_STEP);
    case 'ArrowLeft':
    case 'ArrowDown':
      return snapPosition(position - HILL_STEP);
    case 'PageUp':
      return snapPosition(position + HILL_BIG_STEP);
    case 'PageDown':
      return snapPosition(position - HILL_BIG_STEP);
    case 'Home':
      return HILL_MIN;
    case 'End':
      return HILL_MAX;
    default:
      return null;
  }
}

/** How a dot moved since an earlier look: placed for the first time, on, back, or not at all. */
export type HillChange =
  | { kind: 'new' }
  | { kind: 'forward' | 'back'; by: number }
  | { kind: 'still' };

/**
 * How a dot moved between where it was (`before`, null when it was not on
 * the hill then) and where it is now. A dot never placed has not moved.
 */
export function movedSince(before: number | null, now: number | null): HillChange {
  if (now === null) return { kind: 'still' };
  if (before === null) return { kind: 'new' };
  const by = snapPosition(now) - snapPosition(before);
  if (by === 0) return { kind: 'still' };
  return by > 0 ? { kind: 'forward', by } : { kind: 'back', by: -by };
}
