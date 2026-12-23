/**
 * The plain parts of a row of actions that keeps to its width (the
 * priority-plus pattern): how many fit, what a hidden one is called in
 * More, moving through a menu by keyboard, and keeping a menu on screen.
 */

/** How close a menu may come to the window's edge, in pixels. */
const EDGE = 8;
/** How far a menu opened up or to the left sits off the point, so the pointer is not on its last item. */
const CLEAR = 2;

/**
 * How many actions, from the start, fit in the room there is. All of them
 * when they fit together; otherwise as many as leave room for More after a
 * gap. An action that draws nothing takes no room.
 */
export function fitCount(
  widths: readonly number[],
  available: number,
  gap: number,
  moreWidth: number,
): number {
  const drawn = widths.filter((w) => w > 0);
  const all = drawn.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, drawn.length - 1);
  if (all <= available) return widths.length;
  let used = moreWidth;
  let fits = 0;
  for (const width of widths) {
    if (width === 0) {
      fits += 1;
      continue;
    }
    used += width + gap;
    if (used > available) break;
    fits += 1;
  }
  return fits;
}

/** The room a row of actions keeps: its gap, More's width, and how many may show. */
type RowRules = {
  gap: number;
  moreWidth: number;
  /** Only this many may show however much room there is; the rest always wait in More. */
  atMost: number;
  /** This many, from the start, show even without the room. */
  pinned: number;
};

/**
 * How many actions show, from the start, and whether any of those left
 * draws at all, so More is needed. With actions past `atMost` More is there
 * whatever fits, so its room is kept first.
 */
export function shownActions(
  widths: readonly number[],
  available: number,
  rules: RowRules,
): { shown: number; folded: boolean } {
  const { gap, moreWidth, atMost, pinned } = rules;
  const forced = widths.slice(atMost).some((width) => width > 0);
  const fitting = forced
    ? fitCount(widths.slice(0, atMost), available - moreWidth - gap, gap, 0)
    : fitCount(widths, available, gap, moreWidth);
  const shown = Math.min(widths.length, Math.max(pinned, Math.min(atMost, fitting)));
  return { shown, folded: widths.slice(shown).some((width) => width > 0) };
}

/**
 * What a hidden action is called in More: its words when it has some, or
 * its name when it shows only a mark (×, a star), or its title.
 */
export function menuLabel(text: string, ariaLabel: string | null, title: string | null): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (/\p{L}/u.test(words)) return words;
  return (ariaLabel ?? title ?? words).trim();
}

/** The item an arrow, Home or End moves to, going round; undefined for any other key. */
export function stepMenu(index: number, key: string, count: number): number | undefined {
  if (key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return undefined;
}

type Point = { x: number; y: number };
type Size = { width: number; height: number };

/**
 * Where a menu opens: at the point when it fits, to the left or above it
 * when it would run off the right or the bottom, and never past the edge.
 */
export function placeMenu(at: Point, size: Size, viewport: Size): { left: number; top: number } {
  const left = at.x + size.width > viewport.width - EDGE ? at.x - size.width - CLEAR : at.x;
  const top = at.y + size.height > viewport.height - EDGE ? at.y - size.height - CLEAR : at.y;
  return {
    left: Math.max(EDGE, Math.min(left, viewport.width - EDGE - size.width)),
    top: Math.max(EDGE, top),
  };
}
