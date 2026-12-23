/**
 * Where the faint marks behind "Everything around the work" fall
 * (`mark-field.tsx`): the app's own small signs, a room's #, a day on the
 * calendar, a message and a done box, scattered over the section's dot grid.
 *
 * Each mark sits in the middle of a square of four dots, so the marks and
 * the dots read as one grid. Which cells get a mark, and what kind, comes
 * from a hash of the cell, so the field is the same on every visit and a
 * resize back gives back the same picture. Cells under the heading and the
 * tiles stay empty: the heading reads on plain paper, and a mark under a
 * tile would only be drawn to be covered.
 */

/** The dot grid's spacing in px, as `[data-dots]` in `hero.css`. */
export const CELL = 22;
/** A mark's box in px: room for it between four dots, which are a cell apart. */
export const MARK_SIZE = 12;
/** Clear space kept between a mark and a quiet place, in px. */
const QUIET_GAP = 6;
/** The share of cells that would get a mark before neighbours are thinned out. */
const DENSITY = 0.09;
/** The share of marks drawn in lime. */
const LIME_SHARE = 0.16;
/** How many layers drift on their own, each a little differently. */
export const DRIFT_GROUPS = 3;
/** The most marks drawn, however large the screen. */
export const MAX_MARKS = 240;

export const MARK_KINDS = ['room', 'day', 'talk', 'done'] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export type Box = { left: number; top: number; right: number; bottom: number };

/** One mark: its centre in px from the field's top left corner. */
export type Mark = { x: number; y: number; kind: MarkKind; lime: boolean; group: number };

/** Salts so the hashes for placing, kind, lime and group do not agree. */
const SALT = { place: 1, kind: 2, lime: 3, group: 4 } as const;

/** A number from 0 up to 1 for a cell, the same every time. */
function cellHash(col: number, row: number, salt: number): number {
  let h =
    Math.imul(col + 1, 0x27d4eb2d) ^ Math.imul(row + 1, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 0x1_0000_0000;
}

function clearOf(quiet: readonly Box[], x: number, y: number): boolean {
  const reach = MARK_SIZE / 2 + QUIET_GAP;
  return quiet.every(
    (box) =>
      x + reach <= box.left ||
      x - reach >= box.right ||
      y + reach <= box.top ||
      y - reach >= box.bottom,
  );
}

/** Keeps at most `cap` marks, taken evenly through the field rather than from the top. */
function thinned(marks: readonly Mark[], cap: number): readonly Mark[] {
  if (marks.length <= cap) return marks;
  return Array.from(
    { length: cap },
    (_, index) => marks[Math.floor((index * marks.length) / cap)] as Mark,
  );
}

/** The mark for one cell, or null when the cell stays empty. */
function markAt(
  col: number,
  row: number,
  quiet: readonly Box[],
  taken: ReadonlySet<string>,
): Mark | null {
  if (cellHash(col, row, SALT.place) >= DENSITY) return null;
  if (taken.has(`${col - 1},${row}`) || taken.has(`${col},${row - 1}`)) return null;
  const x = col * CELL + CELL / 2;
  const y = row * CELL + CELL / 2;
  if (!clearOf(quiet, x, y)) return null;
  return {
    x,
    y,
    kind: MARK_KINDS[Math.floor(cellHash(col, row, SALT.kind) * MARK_KINDS.length)] ?? 'day',
    lime: cellHash(col, row, SALT.lime) < LIME_SHARE,
    group: Math.floor(cellHash(col, row, SALT.group) * DRIFT_GROUPS),
  };
}

/** The marks for a field of this size, keeping clear of the quiet boxes. */
export function markField({
  width,
  height,
  quiet,
}: {
  width: number;
  height: number;
  quiet: readonly Box[];
}): readonly Mark[] {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return [];
  const cols = Math.floor(width / CELL);
  const rows = Math.floor(height / CELL);
  const taken = new Set<string>();
  const marks: Mark[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const mark = markAt(col, row, quiet, taken);
      if (!mark) continue;
      taken.add(`${col},${row}`);
      marks.push(mark);
    }
  }
  return thinned(marks, MAX_MARKS);
}

/** A box measured from the field's top left corner, in whole pixels. */
export function relativeTo(field: Box, box: Box): Box {
  return {
    left: Math.round(box.left - field.left),
    top: Math.round(box.top - field.top),
    right: Math.round(box.right - field.left),
    bottom: Math.round(box.bottom - field.top),
  };
}
