import { describe, expect, test } from 'bun:test';
import { keepView, switchView } from '@robis/web/features/board/board-view.ts';
import {
  COLUMN_PARAM,
  keepColumn,
  keptColumn,
  openingColumn,
  openingDue,
} from '@robis/web/features/board/column-strip.ts';

/**
 * A phone shows a board a column at a time, so it opens on one worth
 * seeing (UI review, finding 6): never an empty To do while the cards sit
 * off to the right. The column in view is kept in the address, as the view
 * is, and for the session, so Back and coming back open on it again.
 */

const COLUMNS = [
  { key: 'BACKLOG', closed: false },
  { key: 'TODO', closed: false },
  { key: 'IN_PROGRESS', closed: false },
  { key: 'IN_REVIEW', closed: false },
  { key: 'DONE', closed: true },
];
const card = (column: string, mine = false) => ({ column, mine });

describe('the column a phone board opens on', () => {
  test('the first with cards, not an empty one before it', () => {
    expect(openingColumn(COLUMNS, [card('IN_PROGRESS'), card('IN_REVIEW')])).toBe(2);
  });

  test('the one holding your own open work, before any other', () => {
    expect(openingColumn(COLUMNS, [card('TODO'), card('IN_REVIEW', true)])).toBe(3);
  });

  test('your work only in Done: the first with open work instead', () => {
    expect(openingColumn(COLUMNS, [card('DONE', true), card('IN_REVIEW')])).toBe(3);
  });

  test('only finished cards: the column they are in', () => {
    expect(openingColumn(COLUMNS, [card('DONE')])).toBe(4);
  });

  test('an empty board opens at the start', () => {
    expect(openingColumn(COLUMNS, [])).toBe(0);
  });

  test('the address, then where this browser left it, come first', () => {
    const cards = [card('IN_PROGRESS', true)];
    expect(openingColumn(COLUMNS, cards, ['TODO', 'DONE'])).toBe(1);
    expect(openingColumn(COLUMNS, cards, [null, 'DONE'])).toBe(4);
    // A column this board does not have (an old link) is passed over.
    expect(openingColumn(COLUMNS, cards, ['GONE', null])).toBe(2);
  });
});

describe('the column, kept', () => {
  const shelf = () => {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
  };

  test('per board, for the session', () => {
    const s = shelf();
    keepColumn(s, 'board-1', 'DONE');
    keepColumn(s, 'board-2', 'TODO');
    expect(keptColumn(s, 'board-1')).toBe('DONE');
    expect(keptColumn(s, 'board-2')).toBe('TODO');
    expect(keptColumn(s, 'board-3')).toBeNull();
    expect(keptColumn(null, 'board-1')).toBeNull();
  });

  test('storage that refuses costs only the convenience', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(() => keepColumn(refusing, 'board-1', 'DONE')).not.toThrow();
    expect(keptColumn(refusing, 'board-1')).toBeNull();
  });

  test('in the address beside the filter, kept as it changes, dropped for the table', () => {
    const here = new URLSearchParams(`${COLUMN_PARAM}=IN_REVIEW&status=TODO`);
    expect(new URLSearchParams(keepView('priority=HIGH', here)).get(COLUMN_PARAM)).toBe(
      'IN_REVIEW',
    );
    expect(switchView(here.toString(), 'table')).not.toContain(COLUMN_PARAM);
    expect(switchView(here.toString(), 'board')).toContain(`${COLUMN_PARAM}=IN_REVIEW`);
  });
});

describe('when the phone board picks its opening column (UI review 3, finding 1)', () => {
  const at = { ready: true, opened: false, cards: 0, asked: false, moved: false };

  test('waits while the first paint from this browser has no cards yet', () => {
    expect(openingDue(at)).toBe(false);
  });

  test('picks once the cards arrive from the server', () => {
    expect(openingDue({ ...at, cards: 6 })).toBe(true);
  });

  test('a column the address or this session asks for needs no cards to open on', () => {
    expect(openingDue({ ...at, asked: true })).toBe(true);
  });

  test('never before the board has loaded, and only once', () => {
    expect(openingDue({ ...at, cards: 6, ready: false })).toBe(false);
    expect(openingDue({ ...at, cards: 6, opened: true })).toBe(false);
  });

  test('leaves alone a strip the person has already swiped', () => {
    expect(openingDue({ ...at, cards: 6, moved: true })).toBe(false);
  });
});
