import { describe, expect, test } from 'bun:test';
import { moveChoices, priorityChoices } from '@robis/web/features/board/held-card.ts';

/*
 * A board card held still on a phone opens a menu of the board's columns,
 * to move it in one tap: in the board's own order, so the list reads as
 * the columns do, with the one it is in now marked.
 */

describe('moveChoices', () => {
  const columns = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;

  test('lists every column in the board order', () => {
    expect(moveChoices(columns, 'IN_REVIEW').map((choice) => choice.status)).toEqual([...columns]);
  });

  test('marks only the column the card is in now', () => {
    const here = moveChoices(columns, 'IN_REVIEW').filter((choice) => choice.here);
    expect(here.map((choice) => choice.status)).toEqual(['IN_REVIEW']);
  });

  test('a card in a column the board hides is marked nowhere', () => {
    expect(moveChoices(columns, 'CANCELED').some((choice) => choice.here)).toBe(false);
  });
});

describe('a held card’s priorities', () => {
  test('most urgent first, none last, with the card’s own marked', () => {
    expect(priorityChoices('MEDIUM')).toEqual([
      { priority: 'URGENT', here: false },
      { priority: 'HIGH', here: false },
      { priority: 'MEDIUM', here: true },
      { priority: 'LOW', here: false },
      { priority: 'NONE', here: false },
    ]);
  });
});
