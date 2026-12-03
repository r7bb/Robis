import { describe, expect, test } from 'bun:test';
import { messageBudget } from '@robis/realtime/message-budget';

/** One connection's message budget on the live gateway: a burst, then a steady rate. */

describe('message budget', () => {
  test('a burst is allowed, then messages are dropped until it refills', () => {
    let clock = 0;
    const budget = messageBudget({ burst: 3, perSecond: 10, now: () => clock });
    expect([1, 2, 3, 4].map(() => budget.take('a'))).toEqual([true, true, true, false]);
    clock += 100; // a tenth of a second refills one
    expect(budget.take('a')).toBe(true);
    expect(budget.take('a')).toBe(false);
  });

  test('each connection has its own, and refilling stops at the burst', () => {
    let clock = 0;
    const budget = messageBudget({ burst: 2, perSecond: 10, now: () => clock });
    budget.take('a');
    budget.take('a');
    expect(budget.take('a')).toBe(false);
    expect(budget.take('b')).toBe(true);
    clock += 60_000;
    expect([1, 2, 3].map(() => budget.take('a'))).toEqual([true, true, false]);
  });

  test('a closed connection is forgotten and starts afresh', () => {
    const budget = messageBudget({ burst: 1, perSecond: 0, now: () => 0 });
    budget.take('a');
    expect(budget.take('a')).toBe(false);
    budget.forget('a');
    expect(budget.take('a')).toBe(true);
  });
});
