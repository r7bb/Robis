/**
 * The plain parts of the home's hero, kept apart from React so they can be
 * tested: the activity river's stacking and band shapes, and the aurora's
 * colours of the hour.
 */

export type Series = { id: string; values: readonly number[] };
export type Stacked = { id: string; lower: number[]; upper: number[] };

/** Each workspace's band sits on top of the ones before it, day by day. */
export function stackSeries(series: readonly Series[]): Stacked[] {
  const floor = Array<number>(series[0]?.values.length ?? 0).fill(0);
  return series.map((s) => {
    const lower = [...floor];
    const upper = s.values.map((v, i) => lower[i]! + v);
    upper.forEach((v, i) => {
      floor[i] = v;
    });
    return { id: s.id, lower, upper };
  });
}

/** A coordinate short enough for a path, to the hundredth. */
const at = (n: number) => Math.round(n * 100) / 100;

/**
 * The slope of the curve at each point (Fritsch and Carlson's monotone
 * cubic): the mean of the slopes either side, level at a peak or a dip,
 * and held back where it would carry the curve past its next point.
 */
function monotoneSlopes(points: readonly (readonly [number, number])[]): number[] {
  const n = points.length;
  const secants = points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i]!;
    return x === px ? 0 : (y - py) / (x - px);
  });
  const slopes = points.map((_, i) => {
    if (i === 0) return secants[0] ?? 0;
    if (i === n - 1) return secants[i - 1] ?? 0;
    const before = secants[i - 1]!;
    const after = secants[i]!;
    return before * after <= 0 ? 0 : (before + after) / 2;
  });
  secants.forEach((secant, i) => {
    if (secant === 0) {
      slopes[i] = 0;
      slopes[i + 1] = 0;
      return;
    }
    const a = slopes[i]! / secant;
    const b = slopes[i + 1]! / secant;
    const reach = a * a + b * b;
    if (reach <= 9) return;
    const hold = 3 / Math.sqrt(reach);
    slopes[i] = hold * a * secant;
    slopes[i + 1] = hold * b * secant;
  });
  return slopes;
}

/**
 * A smooth line through points that keeps each rise a rise and each fall a
 * fall, so it never overshoots above a peak or below zero, and a steady
 * climb reads as one slope rather than a flight of steps.
 */
function smoothLine(points: readonly (readonly [number, number])[], move: boolean): string {
  const slopes = monotoneSlopes(points);
  let d = '';
  points.forEach(([x, y], i) => {
    if (i === 0) {
      d += `${move ? 'M' : 'L'}${at(x)},${at(y)}`;
      return;
    }
    const [px, py] = points[i - 1]!;
    const third = (x - px) / 3;
    const c1 = `${at(px + third)},${at(py + slopes[i - 1]! * third)}`;
    const c2 = `${at(x - third)},${at(y - slopes[i]! * third)}`;
    d += ` C${c1} ${c2} ${at(x)},${at(y)}`;
  });
  return d;
}

/**
 * The SVG path of one band, in a box `height` tall where 0 is the top and
 * values run from 0 up to `height`: along the band's top, back along its
 * bottom, closed.
 */
export function areaPath(
  xs: readonly number[],
  upper: readonly number[],
  lower: readonly number[],
  height: number,
): string {
  const top = xs.map((x, i) => [x, height - upper[i]!] as const);
  const bottom = xs.map((x, i) => [x, height - lower[i]!] as const).reverse();
  return `${smoothLine(top, true)} ${smoothLine(bottom, false)} Z`;
}

export type Palette = {
  name: 'morning' | 'afternoon' | 'evening';
  /** Two aurora colours, as `r g b` channels for `rgb(var(--x) / a)`. */
  a: string;
  b: string;
};

/** Warm in the morning, clear in the afternoon, deep in the evening. */
export function paletteFor(hour: number): Palette {
  if (hour >= 5 && hour < 12) return { name: 'morning', a: '251 146 60', b: '244 114 182' };
  if (hour >= 12 && hour < 18) return { name: 'afternoon', a: '45 212 191', b: '56 189 248' };
  return { name: 'evening', a: '129 140 248', b: '192 132 252' };
}

/** The SVG path of a band's top edge alone, for its outline. */
export function topPath(xs: readonly number[], upper: readonly number[], height: number): string {
  return smoothLine(
    xs.map((x, i) => [x, height - upper[i]!] as const),
    true,
  );
}
