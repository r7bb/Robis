import { describe, expect, test } from 'bun:test';
import { cycleJustFinished } from '@robis/web/features/cycles/cycle-finished.ts';

const at = (done: number, counted = 6, id = 'c1') => ({ id, done, counted });

describe('a cycle just finished', () => {
  test('is the last of its issues done while you watched', () => {
    expect(cycleJustFinished(at(5), at(6))).toBe(true);
  });

  test('is not one already finished when the board opened', () => {
    expect(cycleJustFinished(null, at(6))).toBe(false);
    expect(cycleJustFinished(at(6), at(6))).toBe(false);
  });

  test('is not one still short, nor one with nothing in it', () => {
    expect(cycleJustFinished(at(4), at(5))).toBe(false);
    expect(cycleJustFinished(at(0, 0), at(0, 0))).toBe(false);
  });

  test('is not another cycle taking its place', () => {
    expect(cycleJustFinished(at(5, 6, 'c1'), at(6, 6, 'c2'))).toBe(false);
  });

  test('counts a cycle finished by its last open issue being taken out of it', () => {
    expect(cycleJustFinished(at(5, 6), at(5, 5))).toBe(true);
  });
});
