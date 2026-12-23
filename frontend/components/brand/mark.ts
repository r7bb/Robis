/**
 * The Robis mark, as data: an R built from four tiles of the colour family,
 * the shapes the landing page's tile board is cut from. Two squares stacked
 * are the stem, a tile rounded on its right is the bowl, and a slanted tile
 * is the leg. The gaps between them are the grid the tiles sit on.
 *
 * One home for the geometry, so the logo in the page (`logo.tsx`), the
 * favicon (`app/icon.svg`) and the installed app's icons
 * (`scripts/brand/icons.ts`) cannot drift apart (tests/landing-opening.test.ts).
 * Colours are literal: a favicon has no stylesheet, and the mark should
 * look the same on a dark page and a light one.
 */

export type MarkTile = { name: string; d: string; fill: string };

/** On a 32-unit square. */
export const MARK_TILES: readonly MarkTile[] = [
  {
    name: 'stem top',
    d: 'M3.5 2h9a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12.5v-9A1.5 1.5 0 0 1 3.5 2z',
    fill: '#c6f24a',
  },
  {
    name: 'bowl',
    d: 'M17.5 2H23a6 6 0 0 1 0 12h-5.5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 17.5 2z',
    fill: '#8ccdf5',
  },
  {
    name: 'stem foot',
    d: 'M3.5 16h9a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 26.5v-9A1.5 1.5 0 0 1 3.5 16z',
    fill: '#f9805a',
  },
  { name: 'leg', d: 'M16 16h7l7 12h-7z', fill: '#f6b84b' },
];

/** The dark tile the mark sits on where it needs a ground of its own (favicon, app icon). */
export const MARK_GROUND = '#111113';

/** The mark's tiles as SVG paths, for files that are not React (the favicon, the icon script). */
export function markPaths(): string {
  return MARK_TILES.map((tile) => `<path d="${tile.d}" fill="${tile.fill}"/>`).join('');
}
