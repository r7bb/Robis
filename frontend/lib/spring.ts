/**
 * A spring for things that land: a quick rise, about 9 per cent past the
 * mark, then a settle. Sampled from a damped spring (stiffness 170,
 * damping 16) as a CSS `linear()` curve, so no spring library runs. The
 * landing's tiles land on it, and an issue opening out of its card
 * (issue-morph.ts) grows on it.
 */
export const SPRING =
  'linear(0, 0.046, 0.16, 0.309, 0.469, 0.623, 0.758, 0.87, 0.956, 1.018, 1.058, 1.079, 1.087, 1.084, 1.075, 1.063, 1.049, 1.036, 1.023, 1.013, 1.005, 0.999, 0.996, 0.993, 0.992, 0.993, 0.993, 0.994, 0.995, 0.997, 0.998, 0.999, 0.999, 1, 1, 1, 1)';

/** The spring where the browser can draw `linear()`, `fallback` elsewhere. */
export function springOr(fallback: string): string {
  return typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', SPRING)
    ? SPRING
    : fallback;
}
