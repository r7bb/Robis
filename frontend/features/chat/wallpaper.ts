import type { CSSProperties } from 'react';
import { MARK_TILES } from '../../components/brand/mark.ts';

/**
 * The chat's wallpaper: the Robis mark and its four tiles scattered and
 * turned across a square that repeats, at a few percent. Off unless someone
 * turns on Pattern behind chat in Appearance (`lib/display-prefs.ts`): two
 * design reviews found it cost the bubbles legibility, so it came back
 * fainter and as a choice (`chat.css` draws it only under that mark).
 *
 * Built here from the mark's own paths and colours (`components/brand/mark.ts`),
 * so there is no image file to drift from the logo, and handed to CSS as a
 * data URI (the policy allows `data:` images). No React, so it is tested alone.
 */

/** The repeating square's side, in CSS pixels. */
const WALLPAPER_SIZE = 240;
/** Cells across and down; each holds one shape, nudged off its centre. */
const CELLS = 4;
const CELL = WALLPAPER_SIZE / CELLS;
/** How far a shape may sit off its cell's centre, so the grid is not seen. */
const JITTER = 8;
/** One cell in this many holds the whole mark rather than one tile of it. */
const WHOLE_MARK_EVERY = 4;
/** Sizes: a lone tile drawn bigger than in the mark, the whole mark smaller. */
const TILE_SCALE = { min: 1.05, max: 1.45 };
const MARK_SCALE = { min: 0.8, max: 1 };

/**
 * Where each tile sits in the mark's 32-unit square: the middle of its
 * bounds, so a lone tile turns about itself. In MARK_TILES' order.
 */
const TILE_CENTRES: readonly (readonly [number, number])[] = [
  [8, 8],
  [22.5, 8],
  [8, 22],
  [23, 22],
];
const MARK_CENTRE = [16, 15] as const;

/**
 * How faint the wallpaper is: a few percent, so it is felt more than seen
 * and never competes with the words between the bubbles (day labels,
 * names, the unread line); lighter on a dark page, where colour glows more.
 */
export const WALLPAPER_OPACITY = { dark: 0.022, light: 0.03 } as const;

/** A small fixed pseudo-random sequence, so the scatter is the same on every render. */
function scatter(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

function between(next: () => number, low: number, high: number): number {
  return low + (high - low) * next();
}

/** Two decimals: enough for a 240-pixel square, and a shorter URI. */
const round = (value: number) => Math.round(value * 100) / 100;

function tilePath(index: number): string {
  const tile = MARK_TILES[index % MARK_TILES.length]!;
  return `<path d="${tile.d}" fill="${tile.fill}"/>`;
}

/** One cell's shape: a lone tile, or now and then the whole mark. */
function shape(cell: number, next: () => number): string {
  const column = cell % CELLS;
  const row = Math.floor(cell / CELLS);
  const x = round(column * CELL + CELL / 2 + between(next, -JITTER, JITTER));
  const y = round(row * CELL + CELL / 2 + between(next, -JITTER, JITTER));
  const turn = Math.round(between(next, -40, 40));
  // One whole mark a row, two columns over from the row above's, so they never line up.
  const whole = (column + 2 * row) % WHOLE_MARK_EVERY === 0;
  const size = whole ? MARK_SCALE : TILE_SCALE;
  const scale = round(between(next, size.min, size.max));
  // Tiles take turns along a row and shift a place each row, so neighbours differ.
  const tile = (column + row) % MARK_TILES.length;
  const [cx, cy] = whole ? MARK_CENTRE : TILE_CENTRES[tile]!;
  const body = whole ? MARK_TILES.map((_, index) => tilePath(index)).join('') : tilePath(tile);
  return `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale}) translate(${-cx} ${-cy})">${body}</g>`;
}

/** The repeating square as SVG, its shapes at `opacity`. */
export function wallpaperSvg(opacity: number): string {
  const next = scatter(7);
  const shapes = Array.from({ length: CELLS * CELLS }, (_, cell) => shape(cell, next)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WALLPAPER_SIZE}" height="${WALLPAPER_SIZE}" viewBox="0 0 ${WALLPAPER_SIZE} ${WALLPAPER_SIZE}"><g opacity="${opacity}">${shapes}</g></svg>`;
}

/** The wallpaper as a CSS `url(...)` value, at `opacity`. */
function wallpaperUrl(opacity: number): string {
  return `url("data:image/svg+xml,${encodeURIComponent(wallpaperSvg(opacity))}")`;
}

/**
 * The wallpaper behind a conversation's messages, a room's or a direct
 * one's, under `[data-chat-wallpaper]`: both schemes' versions as custom
 * properties, and chat.css picks one.
 */
export const WALLPAPER_STYLE: CSSProperties = {
  ['--chat-wallpaper-dark' as string]: wallpaperUrl(WALLPAPER_OPACITY.dark),
  ['--chat-wallpaper-light' as string]: wallpaperUrl(WALLPAPER_OPACITY.light),
  backgroundSize: `${WALLPAPER_SIZE}px ${WALLPAPER_SIZE}px`,
};
