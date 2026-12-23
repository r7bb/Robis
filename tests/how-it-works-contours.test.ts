import { describe, expect, test } from 'bun:test';
import { CONTOUR_RINGS, contourPath } from '@robis/web/features/how-it-works/contour-model.ts';

const numbers = (path: string) => [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

describe('the contour lines behind How it works', () => {
  test('each ring is one closed path of smooth curves', () => {
    for (let ring = 0; ring < CONTOUR_RINGS; ring += 1) {
      const path = contourPath(ring);
      expect(path.startsWith('M')).toBe(true);
      expect(path.endsWith('Z')).toBe(true);
      expect(path.match(/C/g)?.length).toBe(36);
      expect(numbers(path).every(Number.isFinite)).toBe(true);
    }
  });

  test('is drawn the same every time, so the server and the browser agree', () => {
    expect(contourPath(3)).toBe(contourPath(3));
  });

  test('each ring lies outside the one before it', () => {
    const reach = (ring: number) => {
      const xs = numbers(contourPath(ring)).filter((_, index) => index % 2 === 0);
      return Math.max(...xs) - Math.min(...xs);
    };
    for (let ring = 1; ring < CONTOUR_RINGS; ring += 1) {
      expect(reach(ring)).toBeGreaterThan(reach(ring - 1));
    }
  });
});
