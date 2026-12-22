import { describe, expect, test } from 'bun:test';
import { BOARD_SORTS } from '@robis/shared';
import { sortCards, sortFromParams } from '@robis/web/lib/board-sort.ts';

/**
 * Ordering a board's columns: by hand (the order dragged into), or by
 * priority, estimate, due day or newest, the rest of each tie left in
 * hand order. A sort never edits the list it is given.
 */

const card = (
  id: string,
  extra: Partial<{
    priority: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
    estimateMinutes: number | null;
    dueOn: string | null;
    number: number;
  }> = {},
) => ({ id, priority: 'NONE' as const, estimateMinutes: null, dueOn: null, number: 1, ...extra });

describe('ordering by what holds others up', () => {
  test('the card freeing the most waiting work first, then the most urgent, then hand order', () => {
    const cards = [
      card('none'),
      card('one-low', { priority: 'LOW' }),
      card('two'),
      card('one-urgent', { priority: 'URGENT' }),
    ];
    const holding = new Map([
      ['two', ['REL-1', 'REL-2']],
      ['one-low', ['REL-3']],
      ['one-urgent', ['REL-4']],
    ]);
    expect(sortCards(cards, 'holding', holding).map((c) => c.id)).toEqual([
      'two',
      'one-urgent',
      'one-low',
      'none',
    ]);
    expect(sortFromParams(new URLSearchParams('sort=holding'))).toBe('holding');
  });

  test('with nothing known to wait, it falls back to priority', () => {
    const cards = [card('low', { priority: 'LOW' }), card('high', { priority: 'HIGH' })];
    expect(sortCards(cards, 'holding').map((c) => c.id)).toEqual(['high', 'low']);
  });
});

describe('ordering a board', () => {
  test('by hand is the order given, untouched', () => {
    const cards = [card('b'), card('a')];
    const sorted = sortCards(cards, 'manual');
    expect(sorted.map((c) => c.id)).toEqual(['b', 'a']);
    expect(sorted).not.toBe(cards);
  });

  test('priority: urgent first, ties in hand order', () => {
    const cards = [
      card('low', { priority: 'LOW' }),
      card('urgent', { priority: 'URGENT' }),
      card('none'),
      card('high1', { priority: 'HIGH' }),
      card('high2', { priority: 'HIGH' }),
    ];
    expect(sortCards(cards, 'priority').map((c) => c.id)).toEqual([
      'urgent',
      'high1',
      'high2',
      'low',
      'none',
    ]);
  });

  test('estimate: the biggest first, unestimated last', () => {
    const cards = [
      card('none'),
      card('small', { estimateMinutes: 30 }),
      card('big', { estimateMinutes: 480 }),
    ];
    expect(sortCards(cards, 'estimate').map((c) => c.id)).toEqual(['big', 'small', 'none']);
  });

  test('due: the soonest first, no due day last; newest by number', () => {
    const cards = [
      card('later', { dueOn: '2026-12-20', number: 1 }),
      card('none', { number: 3 }),
      card('soon', { dueOn: '2026-12-03', number: 2 }),
    ];
    expect(sortCards(cards, 'due').map((c) => c.id)).toEqual(['soon', 'later', 'none']);
    expect(sortCards(cards, 'newest').map((c) => c.id)).toEqual(['none', 'soon', 'later']);
  });

  test('read from the address, an unknown one is by hand', () => {
    expect(sortFromParams(new URLSearchParams('sort=estimate'))).toBe('estimate');
    expect(sortFromParams(new URLSearchParams('sort=nonsense'))).toBe('manual');
    expect(sortFromParams(new URLSearchParams(''))).toBe('manual');
    expect(BOARD_SORTS[0]).toBe('manual');
  });
});
