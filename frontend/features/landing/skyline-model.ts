/**
 * The skyline day rises as, between the night of the name and the day of
 * the promise (`skyline.tsx`, `hero.css`).
 *
 * Sixteen columns, each a paper bar capped with one tile of the mark, as the
 * board on the next screen holds its tiles in columns. As the page scrolls
 * each column rises and falls inside the band at its own pace, from its own
 * start, so the edge of day moves like a row of bars rather than a line.
 * Four caps wear the mark's colours, one each; the rest are paper.
 */

export type SkylineColumn = {
  /** Which tile of `MARK_TILES` caps it. */
  tile: 0 | 1 | 2 | 3;
  /** In the tile's own colour, or paper. */
  coloured: boolean;
  /** Where its rise and fall starts, in radians. */
  phase: number;
  /** How many times it rises and falls across the whole change. */
  pace: number;
};

export const SKYLINE: readonly SkylineColumn[] = [
  { tile: 2, coloured: false, phase: 0.4, pace: 1.3 },
  { tile: 0, coloured: false, phase: 2.1, pace: 1.7 },
  { tile: 0, coloured: true, phase: 4.0, pace: 1.2 },
  { tile: 3, coloured: false, phase: 1.2, pace: 2.1 },
  { tile: 1, coloured: false, phase: 5.3, pace: 1.5 },
  { tile: 2, coloured: false, phase: 3.1, pace: 1.9 },
  { tile: 1, coloured: true, phase: 0.9, pace: 1.4 },
  { tile: 0, coloured: false, phase: 4.6, pace: 2.3 },
  { tile: 3, coloured: false, phase: 2.6, pace: 1.1 },
  { tile: 1, coloured: false, phase: 5.9, pace: 1.8 },
  { tile: 3, coloured: true, phase: 1.6, pace: 1.6 },
  { tile: 2, coloured: false, phase: 3.6, pace: 2.0 },
  { tile: 0, coloured: false, phase: 0.1, pace: 1.35 },
  { tile: 2, coloured: true, phase: 5.0, pace: 1.75 },
  { tile: 1, coloured: false, phase: 2.9, pace: 1.25 },
  { tile: 3, coloured: false, phase: 4.3, pace: 2.2 },
];

/**
 * How much of the band a column fills, from 0 to 1, at `day` from 0 to 1.
 * The stylesheet draws the same rule from the same numbers (`--pace`,
 * `--phase`): `0.5 + 0.5 * sin(day * pace * 2π + phase)`.
 */
export function liftAt(column: SkylineColumn, day: number): number {
  return 0.5 + 0.5 * Math.sin(day * column.pace * 6.2832 + column.phase);
}
