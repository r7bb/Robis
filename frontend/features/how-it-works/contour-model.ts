/**
 * The contour lines behind the opening of How it works: closed, wavy
 * rings around one point, as a map draws a hill. Worked out from fixed
 * numbers, so the drawing is the same on the server and in every browser.
 * No React, so tested alone.
 */

/** The rings drawn, from the innermost out. */
export const CONTOUR_RINGS = 9;

/** Where the hill stands in the drawing's 1000 by 600 box. */
const CENTRE = { x: 760, y: 220 };
const INNER = 46;
const STEP = 42;
const POINTS = 36;
/** The rings are drawn wider than tall, the way the page is wide. */
const WIDE = 1.35;

/** Each ring's radius at an angle: a circle with two slow waves on it, turning a little per ring. */
function radiusAt(ring: number, angle: number): number {
  const base = INNER + ring * STEP;
  const wave = 0.1 * Math.sin(3 * angle + ring * 0.55) + 0.06 * Math.sin(5 * angle - ring * 0.4);
  return base * (1 + wave);
}

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The ring as an SVG path: points around it joined by smooth curves
 * (Catmull-Rom, written as cubic Béziers), closed back on itself.
 */
export function contourPath(ring: number): string {
  const points = Array.from({ length: POINTS }, (_, index) => {
    const angle = (index / POINTS) * Math.PI * 2;
    const radius = radiusAt(ring, angle);
    return {
      x: CENTRE.x + radius * WIDE * Math.cos(angle),
      y: CENTRE.y + radius * Math.sin(angle),
    };
  });
  const at = (index: number) => points[(index + POINTS) % POINTS] ?? { x: 0, y: 0 };
  const start = at(0);
  const curves = points.map((_, index) => {
    const [before, from, to, after] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    const c1 = { x: from.x + (to.x - before.x) / 6, y: from.y + (to.y - before.y) / 6 };
    const c2 = { x: to.x - (after.x - from.x) / 6, y: to.y - (after.y - from.y) / 6 };
    return `C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(to.x)} ${round(to.y)}`;
  });
  return `M${round(start.x)} ${round(start.y)}${curves.join('')}Z`;
}
