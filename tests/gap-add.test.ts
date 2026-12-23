import { describe, expect, test } from 'bun:test';
import {
  gapFieldKey,
  gapIssueInput,
  gapLabel,
  gapOf,
  gapShown,
  offersGapAdd,
} from '@robis/web/features/board/gap-add.ts';
import { dropPosition } from '@robis/web/lib/board-order.ts';

/**
 * Adding an issue in the gap between two cards: when it is offered, which
 * gaps show their button, what the button is called, and what is filed.
 */

const card = (id: string, key: string, position: string | null, pending = false) => ({
  id,
  key,
  title: `Title of ${key}`,
  status: 'TODO' as const,
  position,
  pending,
});
const column = [card('a', 'GTM-3', 'a0'), card('b', 'GTM-7', 'a1'), card('c', 'GTM-9', 'a2')];

describe('when the in-between add is offered', () => {
  const ready = {
    manual: true,
    canCreate: true,
    touchFirst: false,
    dragging: null,
    lifted: null,
  };

  test('on a board ordered by hand, to someone who may add issues, with a pointer', () => {
    expect(offersGapAdd(ready)).toBe(true);
  });

  test('not on a sorted board, where a place would mean nothing', () => {
    expect(offersGapAdd({ ...ready, manual: false })).toBe(false);
  });

  test('not to someone who may not add issues', () => {
    expect(offersGapAdd({ ...ready, canCreate: false })).toBe(false);
  });

  test('not on a touch screen, which has no hover', () => {
    expect(offersGapAdd({ ...ready, touchFirst: true })).toBe(false);
  });

  test('not while a card is being dragged or lifted by the keyboard', () => {
    expect(offersGapAdd({ ...ready, dragging: 'a' })).toBe(false);
    expect(offersGapAdd({ ...ready, lifted: { id: 'a' } })).toBe(false);
  });
});

describe('which gaps show a button', () => {
  const quiet = { hovered: false, focused: null, open: null };

  test('none while the column is neither pointed at nor focused', () => {
    expect([0, 1, 2, 3].filter((gap) => gapShown(gap, quiet))).toEqual([]);
  });

  test('every gap while the pointer is over the column', () => {
    const over = { ...quiet, hovered: true };
    expect([0, 1, 2, 3].filter((gap) => gapShown(gap, over))).toEqual([0, 1, 2, 3]);
  });

  test('only the two beside a focused card, so Tab meets two more stops, not dozens', () => {
    const focused = { ...quiet, focused: 1 };
    expect([0, 1, 2, 3].filter((gap) => gapShown(gap, focused))).toEqual([1, 2]);
  });

  test('the gap whose field is open, whatever else', () => {
    const open = { ...quiet, open: 3 };
    expect([0, 1, 2, 3].filter((gap) => gapShown(gap, open))).toEqual([3]);
  });
});

describe('what the button is called', () => {
  test('between two cards, by their keys', () => {
    expect(gapLabel(column, 1, 'Todo')).toBe('Add an issue between GTM-3 and GTM-7');
  });

  test('above the first and below the last', () => {
    expect(gapLabel(column, 0, 'Todo')).toBe('Add an issue above GTM-3');
    expect(gapLabel(column, 3, 'Todo')).toBe('Add an issue below GTM-9');
  });

  test('in an empty column, by the column', () => {
    expect(gapLabel([], 0, 'In progress')).toBe('Add an issue to In progress');
  });

  test('a card not yet synced has no key, so it is named by its title', () => {
    const withOffline = [card('n', '…', null, true), ...column];
    expect(gapLabel(withOffline, 1, 'Todo')).toBe('Add an issue between “Title of …” and GTM-3');
  });
});

describe('the field’s keys', () => {
  const key = (over: Partial<{ key: string; shiftKey: boolean; isComposing: boolean }>) => ({
    key: 'a',
    shiftKey: false,
    isComposing: false,
    ...over,
  });

  test('Escape and Shift-Enter put it away', () => {
    expect(gapFieldKey(key({ key: 'Escape' }))).toBe('cancel');
    expect(gapFieldKey(key({ key: 'Enter', shiftKey: true }))).toBe('cancel');
  });

  test('Enter files it, as the form does', () => {
    expect(gapFieldKey(key({ key: 'Enter' }))).toBe('file');
  });

  test('nothing while a word is still being composed, nor for other keys', () => {
    expect(gapFieldKey(key({ key: 'Enter', isComposing: true }))).toBe(null);
    expect(gapFieldKey(key({ key: 'Escape', isComposing: true }))).toBe(null);
    expect(gapFieldKey(key({}))).toBe(null);
  });
});

describe('what is filed', () => {
  test('the column’s status and a place between the cards around the gap', () => {
    const input = gapIssueInput('Fix the login', 'TODO', column, 2);
    expect(input?.title).toBe('Fix the login');
    expect(input?.status).toBe('TODO');
    expect(input!.position > 'a1' && input!.position < 'a2').toBe(true);
    expect(input && 'priority' in input).toBe(false);
  });

  test('the very place a card dropped in that gap would take', () => {
    for (const gap of [0, 1, 2, 3]) {
      expect(gapIssueInput('New', 'TODO', column, gap)?.position).toBe(
        dropPosition(column, 'not-on-the-board', gap),
      );
    }
  });

  test('a priority given as !high, taken out of the title', () => {
    const input = gapIssueInput('!high Fix the login', 'IN_PROGRESS', column, 0);
    expect(input?.title).toBe('Fix the login');
    expect(input?.priority).toBe('HIGH');
    expect(input?.status).toBe('IN_PROGRESS');
    expect(input!.position < 'a0').toBe(true);
  });

  test('nothing for a title of only spaces or only a priority', () => {
    expect(gapIssueInput('   ', 'TODO', column, 1)).toBe(null);
    expect(gapIssueInput('!low', 'TODO', column, 1)).toBe(null);
  });
});

describe('which gap an open field is in', () => {
  test('the one above the card it was opened above, wherever that card now is', () => {
    expect(gapOf(['a', 'b', 'c'], 'b')).toBe(1);
    expect(gapOf(['new', 'a', 'b', 'c'], 'b')).toBe(2);
  });

  test('below the last, when opened there or when the card below has gone', () => {
    expect(gapOf(['a', 'b'], null)).toBe(2);
    expect(gapOf(['a', 'c'], 'b')).toBe(2);
  });
});
