import { describe, expect, test } from 'bun:test';
import { isLaidOut, plainLayout } from '@robis/shared';
import { layoutFromParams, layoutParams } from '@robis/web/features/board/board-view.ts';

describe('a board’s layout, as a saved view keeps it', () => {
  test('keeps only what its view uses, and leaves out the defaults', () => {
    expect(
      plainLayout({ view: 'board', sort: 'manual', grouped: 'status', group: 'status' }),
    ).toEqual({});
    expect(
      plainLayout({ view: 'table', by: 'due', dir: 'desc', grouped: 'cycle', group: 'status' }),
    ).toEqual({
      view: 'table',
      by: 'due',
      dir: 'desc',
      grouped: 'cycle',
    });
    // A direction means nothing without a column to sort by.
    expect(plainLayout({ view: 'table', dir: 'asc' })).toEqual({ view: 'table' });
    expect(plainLayout({ view: 'timeline', group: 'assignee', sort: 'priority' })).toEqual({
      view: 'timeline',
      sort: 'priority',
    });
  });

  test('comes out in one order whatever order it went in, so two compare as text', () => {
    const a = plainLayout({ grouped: 'status', view: 'table', sort: 'due' });
    const b = plainLayout({ sort: 'due', view: 'table', grouped: 'status' });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(Object.keys(a)).toEqual(['view', 'sort', 'grouped']);
  });

  test('the plain board is not laid out; anything else is', () => {
    expect(isLaidOut({})).toBe(false);
    expect(isLaidOut({ view: 'board', sort: 'manual' })).toBe(false);
    expect(isLaidOut({ sort: 'newest' })).toBe(true);
    expect(isLaidOut({ view: 'timeline' })).toBe(true);
  });

  test('is read from the address, a word that is not one left out', () => {
    const params = new URLSearchParams(
      'view=table&by=title&dir=sideways&grouped=assignee&status=DONE',
    );
    expect(layoutFromParams(params)).toEqual({ view: 'table', by: 'title', grouped: 'assignee' });
    expect(layoutFromParams(new URLSearchParams('view=calendar&sort=newest'))).toEqual({
      sort: 'newest',
    });
  });

  test('is written to the address with every other layout key taken out', () => {
    expect(layoutParams({ view: 'timeline', group: 'status' })).toEqual({
      view: 'timeline',
      sort: null,
      by: null,
      dir: null,
      grouped: null,
      nested: null,
      group: 'status',
    });
  });
});
