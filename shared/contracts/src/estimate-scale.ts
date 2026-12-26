/**
 * How a board estimates its issues: in time (minutes, typed as "3h"), in
 * points (1, 2, 3, 5, 8 or 13), or in sizes (XS to XL). Sizes are kept as
 * points, so a board's sums are the same whichever of the two it shows.
 *
 * An issue keeps both its minutes and its points whatever its board uses:
 * switching a board's scale, or moving an issue to a board with another,
 * loses nothing; the board only shows, sums, filters and sorts by its own.
 * Views counted in hours (workload, forecasts, the planner) read minutes
 * alone.
 */

/** The scales a board can estimate in; time is the default. */
export const ESTIMATE_SCALES = ['time', 'points', 'sizes'] as const;
export type EstimateScale = (typeof ESTIMATE_SCALES)[number];

/** The points an issue can be given, the only values the API takes. */
export const ESTIMATE_POINTS = [1, 2, 3, 5, 8, 13] as const;
export type EstimatePoints = (typeof ESTIMATE_POINTS)[number];

/** The sizes, smallest first, each with the points it is kept as. */
export const ESTIMATE_SIZES = [
  { size: 'XS', points: 1 },
  { size: 'S', points: 2 },
  { size: 'M', points: 3 },
  { size: 'L', points: 5 },
  { size: 'XL', points: 8 },
] as const satisfies readonly { size: string; points: EstimatePoints }[];
export type EstimateSize = (typeof ESTIMATE_SIZES)[number]['size'];

/** Whether a value is one of the points an issue can be given. */
export function isEstimatePoints(value: unknown): value is EstimatePoints {
  return (ESTIMATE_POINTS as readonly unknown[]).includes(value);
}

/** The points a size is kept as. */
export function pointsOfSize(size: EstimateSize): EstimatePoints {
  return ESTIMATE_SIZES.find((entry) => entry.size === size)?.points ?? 1;
}

/**
 * The size points are shown as: the size kept as exactly those points, or,
 * for points no size is kept as (13, given on a points board), the largest
 * size below them. Null for no points.
 */
export function sizeOfPoints(points: number | null | undefined): EstimateSize | null {
  if (!points || points < 1) return null;
  const fits = ESTIMATE_SIZES.filter((entry) => entry.points <= points);
  return fits.at(-1)?.size ?? null;
}

/** A board's scale as a stored value says it, time for anything else. */
export function estimateScaleOf(value: string | null | undefined): EstimateScale {
  return (ESTIMATE_SCALES as readonly string[]).includes(value ?? '')
    ? (value as EstimateScale)
    : 'time';
}

/** An issue's estimates, both kept whatever its board uses. */
export type Estimates = {
  estimateMinutes?: number | null;
  estimatePoints?: number | null;
};

/**
 * The estimate a board on `scale` reads from an issue: minutes on a time
 * board, points on a points or sizes board; null for none. What filters,
 * sorts and sums use.
 */
export function estimateValue(issue: Estimates, scale: EstimateScale): number | null {
  const value = scale === 'time' ? issue.estimateMinutes : issue.estimatePoints;
  return value ?? null;
}

/** The total a board on `scale` shows for some issues: minutes or points, none counted as 0. */
export function estimateTotal(issues: readonly Estimates[], scale: EstimateScale): number {
  return issues.reduce((sum, issue) => sum + (estimateValue(issue, scale) ?? 0), 0);
}
