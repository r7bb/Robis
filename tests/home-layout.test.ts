import { describe, expect, test } from 'bun:test';
import {
  defaultHomeLayout,
  HOME_WIDGETS,
  type HomeLayout,
  isDefaultHomeLayout,
  mergeHomeLayout,
  moveWidget,
  moveWidgetTo,
  readHomeLayout,
  shownWidgets,
  showWidget,
} from '@robis/shared';
import { columnsOf, columnWidths, WIDGET_TINTS } from '@robis/web/features/home/home-widgets.ts';
import { TINTS } from '@robis/web/lib/tints.ts';

const ids = (layout: HomeLayout) => layout.map((entry) => entry.id);

describe('reading a saved arrangement', () => {
  test('keeps known cards once each, and drops what is unknown or malformed', () => {
    expect(
      readHomeLayout([
        { id: 'mentions', shown: false },
        { id: 'retired-card', shown: true },
        { id: 'mentions', shown: true },
        { id: 'assigned', shown: 'yes' },
        null,
        'catch-up',
        { id: 'catch-up', shown: true },
      ]),
    ).toEqual([
      { id: 'mentions', shown: false },
      { id: 'catch-up', shown: true },
    ]);
  });

  test('anything but a list is no arrangement', () => {
    expect(readHomeLayout(null)).toBeNull();
    expect(readHomeLayout({ widgets: [] })).toBeNull();
    expect(readHomeLayout('catch-up')).toBeNull();
  });
});

describe('merging with the cards the home knows', () => {
  test('nothing saved is the usual home: every card, shown, in order', () => {
    expect(mergeHomeLayout(null)).toEqual(defaultHomeLayout());
    expect(ids(mergeHomeLayout(null))).toEqual([...HOME_WIDGETS]);
    expect(shownWidgets(mergeHomeLayout(null))).toEqual([...HOME_WIDGETS]);
  });

  test('a saved order and hidden cards hold', () => {
    const saved = [...HOME_WIDGETS].reverse().map((id) => ({ id, shown: id !== 'mentions' }));
    const merged = mergeHomeLayout(saved);
    expect(ids(merged)).toEqual([...HOME_WIDGETS].reverse());
    expect(shownWidgets(merged)).not.toContain('mentions');
  });

  test('a removed card is ignored and a new one appears, shown, after its usual neighbour', () => {
    const merged = mergeHomeLayout([
      { id: 'boards', shown: true },
      { id: 'gone-for-good', shown: true },
      { id: 'catch-up', shown: false },
      { id: 'your-day', shown: true },
      { id: 'meetings', shown: true },
      { id: 'mentions', shown: true },
    ]);
    // `assigned` usually follows `catch-up`, so it lands after it; `decisions`, the last usual card, lands last.
    expect(ids(merged)).toEqual([
      'boards',
      'catch-up',
      'assigned',
      'your-day',
      'meetings',
      'mentions',
      'decisions',
    ]);
    expect(merged.find((entry) => entry.id === 'assigned')?.shown).toBe(true);
    expect(merged.find((entry) => entry.id === 'catch-up')?.shown).toBe(false);
  });

  test('a new first card, with nothing before it saved, goes first', () => {
    const merged = mergeHomeLayout([{ id: 'mentions', shown: true }]);
    expect(ids(merged)[0]).toBe('catch-up');
    expect(ids(merged)).toHaveLength(HOME_WIDGETS.length);
  });
});

describe('arranging', () => {
  const usual = defaultHomeLayout();

  test('moves a card one step, and not past either end', () => {
    expect(ids(moveWidget(usual, 'assigned', -1)).slice(0, 2)).toEqual(['assigned', 'catch-up']);
    expect(ids(moveWidget(usual, 'assigned', 1)).slice(1, 3)).toEqual(['your-day', 'assigned']);
    expect(moveWidget(usual, 'catch-up', -1)).toBe(usual);
    expect(moveWidget(usual, 'decisions', 1)).toBe(usual);
  });

  test('moves a card to a place, held within the list, without changing the original', () => {
    const moved = moveWidgetTo(usual, 'boards', 0);
    expect(ids(moved)[0]).toBe('boards');
    expect(ids(moveWidgetTo(usual, 'catch-up', 99)).at(-1)).toBe('catch-up');
    expect(ids(usual)).toEqual([...HOME_WIDGETS]);
  });

  test('shows and hides a card; the default is known for what it is', () => {
    const hidden = showWidget(usual, 'meetings', false);
    expect(shownWidgets(hidden)).not.toContain('meetings');
    expect(isDefaultHomeLayout(usual)).toBe(true);
    expect(isDefaultHomeLayout(hidden)).toBe(false);
    expect(isDefaultHomeLayout(moveWidget(usual, 'boards', -1))).toBe(false);
    expect(isDefaultHomeLayout(showWidget(hidden, 'meetings', true))).toBe(true);
  });
});

describe('the columns on a wide screen', () => {
  test('fill in reading order, the earlier columns taking the extra card', () => {
    expect(columnsOf([1, 2, 3, 4])).toEqual([[1, 2], [3], [4]]);
    expect(columnsOf([1, 2, 3, 4, 5, 6])).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
    expect(columnsOf([1, 2, 3, 4, 5])).toEqual([[1, 2], [3, 4], [5]]);
    expect(columnsOf([1, 2])).toEqual([[1], [2]]);
    expect(columnsOf([])).toEqual([]);
  });
});

describe('the width of each column', () => {
  test('gives the column holding Needs you more room than the rest', () => {
    expect(columnWidths([['catch-up', 'assigned'], ['your-day'], ['boards']])).toBe(
      'minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)',
    );
    expect(columnWidths([['mentions'], ['assigned']])).toBe('minmax(0,1fr) minmax(0,1.4fr)');
  });

  test('shares the room evenly when Needs you is not shown', () => {
    expect(columnWidths([['mentions'], ['boards']])).toBe('minmax(0,1fr) minmax(0,1fr)');
  });
});

describe('card tints', () => {
  test('every card has a tint of the family, every tint is worn, and no neighbours share one', () => {
    const tints = HOME_WIDGETS.map((id) => WIDGET_TINTS[id]);

    for (const tint of tints) expect(TINTS).toContain(tint);
    expect(new Set(tints).size).toBe(Math.min(HOME_WIDGETS.length, TINTS.length));
    for (let at = 1; at < tints.length; at++) expect(tints[at]).not.toBe(tints[at - 1]);
  });
});
