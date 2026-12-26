import { describe, expect, test } from 'bun:test';
import {
  bringIntoView,
  centreOn,
  fitView,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  spread,
  wheelFactor,
  zoomAt,
} from '@robis/web/features/graph/pan-zoom.ts';

/** Moving about the graph: zooming round a point, fitting, centring, keeping a card in view. */

describe('zooming', () => {
  test('the point under the pointer stays put', () => {
    const view = zoomAt({ x: 10, y: 20, k: 1 }, 2, 110, 70);
    // The graph point under (110, 70) was (100, 50); it still shows there.
    expect(100 * view.k + view.x).toBeCloseTo(110);
    expect(50 * view.k + view.y).toBeCloseTo(70);
  });

  test('never past the least or the most zoom', () => {
    expect(zoomAt({ x: 0, y: 0, k: 1 }, 100, 0, 0).k).toBe(MAX_ZOOM);
    expect(zoomAt({ x: 0, y: 0, k: 1 }, 0.0001, 0, 0).k).toBe(MIN_ZOOM);
  });

  test('a wheel turned up zooms in, down zooms out; lines count as more', () => {
    expect(wheelFactor(-100, 0)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0)).toBeLessThan(1);
    expect(wheelFactor(3, 1)).toBeLessThan(wheelFactor(3, 0));
    // A trackpad's pinch, small turns, zooms about as much as a mouse's notch.
    expect(wheelFactor(-10, 0, true)).toBeGreaterThan(wheelFactor(-10, 0));
  });

  test('panning moves, and two touches have a spread', () => {
    expect(panBy({ x: 1, y: 2, k: 1.5 }, 3, -4)).toEqual({ x: 4, y: -2, k: 1.5 });
    expect(spread({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});

describe('fitting and centring', () => {
  test('a small graph is centred at its own size, not blown up', () => {
    expect(fitView(100, 50, 500, 300)).toEqual({ k: 1, x: 200, y: 125 });
  });

  test('a big graph is shrunk to fit, within the least zoom', () => {
    const view = fitView(2000, 400, 532, 400);
    expect(view.k).toBeCloseTo(0.25);
    expect(fitView(100000, 100, 500, 300).k).toBe(MIN_ZOOM);
    expect(fitView(0, 0, 500, 300)).toEqual({ x: 0, y: 0, k: 1 });
  });

  test('a point centred keeps the zoom', () => {
    const view = centreOn({ x: 0, y: 0, k: 2 }, 100, 50, 400, 300);
    expect(view).toEqual({ k: 2, x: 0, y: 50 });
  });

  test('a card already in view stays; one off the edge is brought in', () => {
    const view = { x: 0, y: 0, k: 1 };
    const card = { x: 50, y: 50, width: 100, height: 40 };
    expect(bringIntoView(view, card, 400, 300)).toBe(view);
    const moved = bringIntoView(view, { ...card, x: 380 }, 400, 300, 10);
    expect(380 + 100 + moved.x).toBe(390);
    const left = bringIntoView(view, { ...card, x: -200 }, 400, 300, 10);
    expect(-200 + left.x).toBe(10);
  });
});
