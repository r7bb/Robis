import { describe, expect, test } from 'bun:test';
import {
  EDGE_PX,
  edgeStep,
  isScroll,
  LIFT_MS,
  letGoAs,
  MAX_STEP_PX,
  SLOP_PX,
} from '@robis/web/features/board/touch-drag.ts';

/*
 * Moving a card with a finger: a press held still lifts it, a finger that
 * moves first is scrolling and is left alone, and once lifted the board
 * scrolls itself near an edge, faster the closer the finger is.
 */

describe('isScroll', () => {
  test('a finger held still is not scrolling', () => {
    expect(isScroll(0, 0)).toBe(false);
    expect(isScroll(3, -4)).toBe(false);
  });

  test('a finger that moves past the slop is scrolling, in any direction', () => {
    expect(isScroll(SLOP_PX + 1, 0)).toBe(true);
    expect(isScroll(0, -(SLOP_PX + 1))).toBe(true);
    expect(isScroll(SLOP_PX, SLOP_PX)).toBe(true);
  });
});

describe('edgeStep', () => {
  test('away from both edges, nothing scrolls', () => {
    expect(edgeStep(400, 0, 800)).toBe(0);
    expect(edgeStep(EDGE_PX + 1, 0, 800)).toBe(0);
  });

  test('near the start it scrolls back, near the end forward', () => {
    expect(edgeStep(10, 0, 800)).toBeLessThan(0);
    expect(edgeStep(790, 0, 800)).toBeGreaterThan(0);
  });

  test('faster the closer to the edge, never past the most', () => {
    const near = edgeStep(800 - 5, 0, 800);
    const nearer = edgeStep(800 - 1, 0, 800);
    expect(nearer).toBeGreaterThan(near);
    expect(edgeStep(900, 0, 800)).toBe(MAX_STEP_PX);
    expect(edgeStep(-50, 0, 800)).toBe(-MAX_STEP_PX);
  });

  test('works from an edge that is not at zero', () => {
    expect(edgeStep(110, 100, 600)).toBeLessThan(0);
    expect(edgeStep(350, 100, 600)).toBe(0);
  });
});

test('a lift waits long enough to tell a press from a tap, not so long it drags', () => {
  expect(LIFT_MS).toBeGreaterThanOrEqual(300);
  expect(LIFT_MS).toBeLessThanOrEqual(450);
});

describe('letGoAs', () => {
  test('a finger lifted before the card did was a tap, and does nothing here', () => {
    expect(letGoAs(false, false)).toBe('nothing');
  });

  test('a card lifted and let go where it was opens its menu', () => {
    expect(letGoAs(true, false)).toBe('menu');
  });

  test('a card lifted and carried is dropped where it was carried', () => {
    expect(letGoAs(true, true)).toBe('drop');
  });
});
