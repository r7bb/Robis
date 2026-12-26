import { describe, expect, test } from 'bun:test';
import {
  favouriteHref,
  isFavourite,
  moveFavourite,
} from '@robis/web/features/favourites/favourites-model.ts';

/**
 * The sidebar's favourites: where each opens (a board, a document, or a
 * saved view's board with its filter and layout in the address), a place up
 * or down in the order, and whether a thing is among them.
 */

const WS = 'w1';

describe('where a favourite opens', () => {
  test('a board opens its board', () => {
    expect(favouriteHref(WS, { kind: 'project', targetId: 'p1', view: null })).toBe(
      '/workspaces/w1/projects/p1',
    );
  });

  test('a document opens its page', () => {
    expect(favouriteHref(WS, { kind: 'document', targetId: 'd1', view: null })).toBe(
      '/workspaces/w1/documents/d1',
    );
  });

  test('a saved view opens its board, filtered and laid out as kept', () => {
    const href = favouriteHref(WS, {
      kind: 'view',
      targetId: 'v1',
      view: { projectId: 'p1', filter: { priority: 'URGENT' }, layout: { view: 'table' } },
    });
    const [path, query] = href.split('?');
    expect(path).toBe('/workspaces/w1/projects/p1');
    const params = new URLSearchParams(query);
    expect(params.get('priority')).toBe('URGENT');
    expect(params.get('view')).toBe('table');
  });

  test('a saved view with nothing in it opens the plain board', () => {
    expect(
      favouriteHref(WS, {
        kind: 'view',
        targetId: 'v1',
        view: { projectId: 'p1', filter: {}, layout: {} },
      }),
    ).toBe('/workspaces/w1/projects/p1');
  });
});

describe('moving a favourite', () => {
  const ids = ['a', 'b', 'c'] as const;

  test('up swaps it with the one before, down with the one after', () => {
    expect(moveFavourite(ids, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveFavourite(ids, 'b', 1)).toEqual(['a', 'c', 'b']);
  });

  test('past either end, or one not there, leaves the order as it was, in a new list', () => {
    expect(moveFavourite(ids, 'a', -1)).toEqual([...ids]);
    expect(moveFavourite(ids, 'c', 1)).toEqual([...ids]);
    const same = moveFavourite(ids, 'z', 1);
    expect(same).toEqual([...ids]);
    expect(same).not.toBe(ids);
  });
});

describe('whether something is a favourite', () => {
  const kept = [
    { kind: 'project' as const, targetId: 'p1' },
    { kind: 'view' as const, targetId: 'v1' },
  ];

  test('by kind and id together', () => {
    expect(isFavourite(kept, 'project', 'p1')).toBe(true);
    expect(isFavourite(kept, 'document', 'p1')).toBe(false);
    expect(isFavourite(kept, 'view', 'v2')).toBe(false);
  });
});
