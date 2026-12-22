import { describe, expect, test } from 'bun:test';
import { ESTIMATE_MINUTES_MAX, planEstimateMinutes, planOrder, planWouldLoop } from '@robis/shared';

/** A plan's tasks put in an order they can be done in, or told what is wrong. */

const CALCULATOR = [
  { key: 'connect', waitsFor: ['ui', 'api'] },
  { key: 'api', waitsFor: ['contract'] },
  { key: 'ui', waitsFor: ['contract'] },
  { key: 'contract' },
];

describe('planOrder', () => {
  test('everything after what it waits for, the given order kept where it can be', () => {
    expect(planOrder(CALCULATOR)).toEqual({
      ok: true,
      order: ['contract', 'api', 'ui', 'connect'],
    });
  });

  test('a loop is named, not filed', () => {
    const result = planOrder([
      { key: 'a', waitsFor: ['b'] },
      { key: 'b', waitsFor: ['a'] },
      { key: 'c' },
    ]);
    expect(result).toEqual({ ok: false, problem: 'loop', keys: ['a', 'b'] });
  });

  test('a key given twice, or a wait for a task not in the plan or for itself, is refused', () => {
    expect(planOrder([{ key: 'a' }, { key: 'a' }])).toMatchObject({
      problem: 'repeat',
      keys: ['a'],
    });
    expect(planOrder([{ key: 'a', waitsFor: ['z'] }])).toMatchObject({ problem: 'unknown' });
    expect(planOrder([{ key: 'a', waitsFor: ['a'] }])).toMatchObject({ problem: 'unknown' });
  });

  test('would a new arrow close a loop', () => {
    expect(planWouldLoop(CALCULATOR, 'contract', 'connect')).toBe(true);
    expect(planWouldLoop(CALCULATOR, 'connect', 'contract')).toBe(false);
  });
});

describe('planEstimateMinutes', () => {
  test('a day is eight working hours, kept inside the estimate range', () => {
    expect(planEstimateMinutes(1)).toBe(480);
    expect(planEstimateMinutes(0.5)).toBe(240);
    expect(planEstimateMinutes(0.0001)).toBe(1);
    expect(planEstimateMinutes(1000)).toBe(ESTIMATE_MINUTES_MAX);
  });
});
