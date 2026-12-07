import { describe, expect, test } from 'bun:test';
import { carriesDue, DUE_TYPE, moveDue } from '@robis/web/features/calendar/due-drag.ts';

describe('a drag a day on the calendar takes', () => {
  test('one carrying a due issue', () => {
    expect(carriesDue([DUE_TYPE])).toBe(true);
    expect(carriesDue(['text/plain', DUE_TYPE])).toBe(true);
  });

  test('not files, words, a board card, or nothing', () => {
    expect(carriesDue(['Files'])).toBe(false);
    expect(carriesDue(['text/plain'])).toBe(false);
    expect(carriesDue(undefined)).toBe(false);
  });
});

describe('moving an issue’s due day', () => {
  test('that one moves, the rest stay, the list given left as it was', () => {
    const before = [
      { id: 'a', dueOn: '2026-12-07' },
      { id: 'b', dueOn: '2026-12-08' },
    ];
    expect(moveDue(before, 'a', '2026-12-10')).toEqual([
      { id: 'a', dueOn: '2026-12-10' },
      { id: 'b', dueOn: '2026-12-08' },
    ]);
    expect(before[0]?.dueOn).toBe('2026-12-07');
  });
});
