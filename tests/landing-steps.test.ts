import { describe, expect, test } from 'bun:test';
import { stepAt } from '../frontend/features/landing/use-scroll.ts';

/*
 * The landing's name stage: which step is read is worked out from where the
 * spacers are, so a scroll that jumps clean over a short spacer (a flick,
 * the Home key) still lands on the right step.
 */
const LINE = 850;

describe('stepAt', () => {
  test('the first step while no spacer has reached the line', () => {
    expect(stepAt([1000, 1150, 1600], LINE)).toBe(0);
  });

  test('the last spacer whose top has reached the line', () => {
    expect(stepAt([400, 600, 1000], LINE)).toBe(1);
    expect(stepAt([400, 850, 1000], LINE)).toBe(1);
  });

  test('back at the top after a jump from deep in the stage, the first step', () => {
    expect(stepAt([1000, 1150, 1600], LINE)).toBe(0);
  });

  test('past the end it stays on the last', () => {
    expect(stepAt([-3000, -2500, -2000], LINE)).toBe(2);
  });

  test('no spacers, the first step', () => {
    expect(stepAt([], LINE)).toBe(0);
  });
});
