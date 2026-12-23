import { TINTS, type Tint } from '../../lib/tints.ts';

/**
 * The hero mosaic, as data.
 *
 * A strip of tiles in the colour family, each one a simple shape: square,
 * circle, arch, quarter, leaf, triangle or diamond, turned a quarter at a
 * time. A few tiles change every couple of seconds, so the strip is always
 * moving without anything looping on a timer you could count.
 *
 * Pure and seeded so the server and the first client render draw the same
 * mosaic (anything random at render time would be a hydration mismatch).
 */

export const SHAPES = [
  'square',
  'circle',
  'arch',
  'quarter',
  'leaf',
  'triangle',
  'diamond',
  'blank',
] as const;
type Shape = (typeof SHAPES)[number];

type Turn = 0 | 1 | 2 | 3;

export type Tile = { shape: Shape; tint: Tint; turn: Turn };

/** Columns and rows of the strip on a wide screen; phones show the middle six columns. */
export const MOSAIC_COLUMNS = 12;
export const MOSAIC_ROWS = 3;
/** The tile that holds the mark instead of a shape: middle row, just right of centre. */
export const MARK_INDEX = MOSAIC_COLUMNS + MOSAIC_COLUMNS / 2;

/** How many tiles change on each step, and how often. */
export const TILES_PER_STEP = 3;
export const STEP_MS = 1800;

/** One in this many tiles is left empty, so the strip has room to breathe. */
const BLANK_EVERY = 7;

/** A small seeded generator (mulberry32): the same seed, the same sequence. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)] as T;
}

/** A tile drawn from the generator; blanks come up about one time in seven. */
export function tileFrom(random: () => number): Tile {
  const blank = random() < 1 / BLANK_EVERY;
  const shapes = SHAPES.filter((shape) => shape !== 'blank');
  return {
    shape: blank ? 'blank' : pick(shapes, random),
    tint: pick(TINTS, random),
    turn: Math.floor(random() * 4) as Turn,
  };
}

/** The opening mosaic: the same for a given seed, every time. */
export function mosaicOf(seed: number, count = MOSAIC_COLUMNS * MOSAIC_ROWS): Tile[] {
  const random = seeded(seed);
  return Array.from({ length: count }, () => tileFrom(random));
}

/** Whether two tiles look alike on screen: a blank shows no colour. */
function looksSame(a: Tile, b: Tile): boolean {
  if (a.shape !== b.shape) return false;
  return a.shape === 'blank' || a.tint === b.tint;
}

/**
 * The next frame: a few tiles changed, the rest left alone, the mark's tile
 * never touched. Returns a new array; the one passed in is not modified.
 */
export function changeSome(
  tiles: readonly Tile[],
  random: () => number,
  howMany = TILES_PER_STEP,
): Tile[] {
  const next = [...tiles];
  const free = tiles.map((_, index) => index).filter((index) => index !== MARK_INDEX);
  for (let n = 0; n < Math.min(howMany, free.length); n++) {
    const at = free.splice(Math.floor(random() * free.length), 1)[0] as number;
    const current = tiles[at] as Tile;
    let fresh = tileFrom(random);
    // A change you cannot see is a wasted step: the same shape and colour,
    // or one blank for another, is drawn again.
    while (looksSame(fresh, current)) fresh = tileFrom(random);
    next[at] = fresh;
  }
  return next;
}
