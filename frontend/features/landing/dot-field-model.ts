/**
 * The opening's dot field, as numbers (`dot-field.tsx` draws it).
 *
 * One lattice of dots on the page's own grid: the same 22px spacing and the
 * same centres as the dot grid in CSS (`[data-dots]` in `hero.css`), so the
 * still dots and the moving ones are one surface, never two laid over each
 * other. Kept pure so tests can hold the two grids together.
 */

/** The spacing of the page's dot grid, in CSS pixels. */
export const DOT_GAP = 22;

/**
 * Every dot's centre for a canvas `width` by `height` CSS pixels, as x, y
 * pairs. The CSS grid's tiles start 11px in and draw a dot at their centre,
 * so its dots sit on multiples of 22: so do these, one ring past each edge
 * so a dot that drifts never leaves a hole at the border.
 */
export function lattice(width: number, height: number, gap = DOT_GAP): Float32Array {
  const cols = Math.ceil(width / gap) + 2;
  const rows = Math.ceil(height / gap) + 2;
  const points = new Float32Array(cols * rows * 2);
  let i = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      points[i++] = (col - 1) * gap;
      points[i++] = (row - 1) * gap;
    }
  }
  return points;
}

type Rgb = readonly [number, number, number];

export type FieldTone = {
  /** The dots at rest, 0 to 1 channels. */
  ink: Rgb;
  /** The colour a cresting dot takes. */
  crest: Rgb;
  /** How opaque a dot at rest is: the CSS grid's own 0.13 by day. */
  rest: number;
  /** How lively the fall is, 1 at night and calmer by day. */
  flow: number;
};

const channels = (rgb: Rgb): Rgb => [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255] as const;

/** Light dots on the dark opening. */
export const NIGHT: FieldTone = {
  ink: channels([231, 229, 226]),
  crest: channels([190, 242, 70]),
  rest: 0.22,
  flow: 1,
};

/** Ink on paper, as the CSS grid draws them. */
export const DAY: FieldTone = {
  ink: channels([14, 14, 14]),
  crest: channels([96, 150, 16]),
  rest: 0.13,
  flow: 0.3,
};

/**
 * How tall the band between night and day is, as a share of the stage: the
 * skyline of tiles day rises as (`skyline-model.ts`), with the dots blending
 * from night to day across it.
 */
export const HORIZON_SOFTNESS = 0.3;

/**
 * Where day has reached, for `day` from 0 to 1: the soft band at the
 * horizon, as shares of the stage's height counted up from its bottom.
 * Below `low` it is day, above `high` night. At 0 the whole band is under
 * the stage, at 1 it is over it, so the ends are all night and all day.
 * The stylesheet draws the same band in the stage's own background
 * (`stage-dusk` in `hero.css`), so the ground and its dots turn together.
 */
export function horizonAt(day: number): { low: number; high: number } {
  const t = Math.min(Math.max(day, 0), 1);
  const high = t * (1 + HORIZON_SOFTNESS);
  return { low: high - HORIZON_SOFTNESS, high };
}
