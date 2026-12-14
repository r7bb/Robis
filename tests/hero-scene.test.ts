import { describe, expect, test } from 'bun:test';
import { areaPath, paletteFor, stackSeries } from '@robis/web/features/home/hero-scene.ts';

/**
 * The signed-in home's hero: the activity river's stacking and shapes, and
 * the aurora's colours of the hour. The drawing is checked in Chrome.
 */

describe('stacking the river', () => {
  test('lays each workspace on top of the ones before it', () => {
    const [a, b] = stackSeries([
      { id: 'a', values: [1, 2, 0] },
      { id: 'b', values: [3, 0, 4] },
    ]);
    expect(a).toEqual({ id: 'a', lower: [0, 0, 0], upper: [1, 2, 0] });
    expect(b).toEqual({ id: 'b', lower: [1, 2, 0], upper: [4, 2, 4] });
  });

  test('is empty for no workspaces', () => {
    expect(stackSeries([])).toEqual([]);
  });
});

describe('the shape of a band', () => {
  test('runs along its top, then back along its bottom, and closes', () => {
    const d = areaPath([0, 50, 100], [10, 20, 10], [0, 0, 0], 100);
    expect(d.startsWith('M0,90')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    // Back along the baseline at the bottom of the box.
    expect(d).toContain('L100,100');
  });

  test('stays inside its box: a curve never dips below zero or above the peak', () => {
    const d = areaPath([0, 25, 50, 75, 100], [0, 40, 0, 40, 0], [0, 0, 0, 0, 0], 100);
    const ys = [...d.matchAll(/,(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
    }
  });
});

describe('a band follows its days smoothly', () => {
  /** The handles and ends of each curve, in order, as [x, y]. */
  const curves = (d: string) =>
    [...d.matchAll(/C(-?[\d.]+),(-?[\d.]+) (-?[\d.]+),(-?[\d.]+) (-?[\d.]+),(-?[\d.]+)/g)].map(
      (m) => m.slice(1).map(Number),
    );

  test('a steady rise is one slope, not a flight of steps', () => {
    // 10 more each day: the handles lie on the line, so it is not level at each day.
    const [first] = curves(areaPath([0, 30, 60, 90], [0, 10, 20, 30], [0, 0, 0, 0], 100));
    expect(first).toEqual([10, 96.67, 20, 93.33, 30, 90]);
  });

  test('passes through every day exactly', () => {
    const d = areaPath([0, 30, 60], [5, 40, 12], [0, 0, 0], 100);
    const ends = curves(d).map((c) => [c[4], c[5]]);
    expect(ends.slice(0, 2)).toEqual([
      [30, 60],
      [60, 88],
    ]);
  });

  test('a busiest day is a rounded crest, flat only at its very top', () => {
    const [up, down] = curves(areaPath([0, 30, 60], [0, 40, 0], [0, 0, 0], 100));
    // Level at the crest itself, so it never pokes above it.
    expect(up![3]).toBe(60);
    expect(down![1]).toBe(60);
  });
});

test('the colours follow the time of day', () => {
  expect(paletteFor(8).name).toBe('morning');
  expect(paletteFor(14).name).toBe('afternoon');
  expect(paletteFor(21).name).toBe('evening');
  expect(paletteFor(3).name).toBe('evening');
});
