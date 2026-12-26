import { describe, expect, test } from 'bun:test';
import { hoverPull } from '@robis/web/features/landing/use-bubbles.ts';

describe('a question leaning toward the pointer', () => {
  test('leans a share of the way toward a pointer near its middle', () => {
    expect(hoverPull(20, -10)).toEqual({ x: 4, y: -2 });
  });

  test('never leans further than a small step, however far the pointer is', () => {
    expect(hoverPull(400, -400)).toEqual({ x: 14, y: -14 });
  });

  test('stays put with the pointer right on its middle', () => {
    const pull = hoverPull(0, 0);
    expect(Math.abs(pull.x)).toBe(0);
    expect(Math.abs(pull.y)).toBe(0);
  });
});
