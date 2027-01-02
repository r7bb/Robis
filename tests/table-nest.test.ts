import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardLayoutSchema, plainLayout } from '@robis/shared';
import { switchView } from '@robis/web/features/board/board-view.ts';
import {
  everyFolded,
  foldAllNext,
  foldedAway,
  foldKey,
  hiddenUnder,
  MAX_INDENT,
  nestRows,
  tableNestedFromParams,
} from '@robis/web/features/board/table-nest.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * The table with sub-issues under their parent: each follows its parent in
 * the table's order, only under a parent shown in the same list, and the
 * choice is kept in the address and in saved views like Group by.
 */

type Row = { id: string; key: string; parentId?: string | null };
const row = (id: string, parentId: string | null = null): Row => ({
  id,
  key: id.toUpperCase(),
  parentId,
});
const ids = (rows: readonly Row[]) => rows.map((each) => each.id);

describe('nesting the rows', () => {
  test('puts each sub-issue right after its parent, keeping the table’s order among siblings', () => {
    // Sorted so the sub-issues came first and apart from their parent.
    const sorted = [row('b2', 'b'), row('a'), row('b1', 'b'), row('b'), row('c')];
    const { rows, places } = nestRows(sorted);
    expect(ids(rows)).toEqual(['a', 'b', 'b2', 'b1', 'c']);
    expect(places.get('b2')).toEqual({ depth: 1, parentKey: 'B', parentId: 'b' });
    expect(places.has('b')).toBe(false);
  });

  test('puts a sub-issue’s own sub-issues under it, one level deeper', () => {
    const { rows, places } = nestRows([row('c', 'b'), row('b', 'a'), row('a')]);
    expect(ids(rows)).toEqual(['a', 'b', 'c']);
    expect(places.get('c')).toEqual({ depth: 2, parentKey: 'B', parentId: 'b' });
  });

  test('indents no deeper than its limit, so a title keeps its room', () => {
    const chain = [row('a'), row('b', 'a'), row('c', 'b'), row('d', 'c'), row('e', 'd')];
    const { places } = nestRows(chain);
    expect(places.get('e')?.depth).toBe(MAX_INDENT);
    expect(places.get('d')?.depth).toBe(MAX_INDENT);
  });

  test('leaves a sub-issue whose parent is not in the list where the table put it', () => {
    const { rows, places } = nestRows([row('a'), row('x', 'elsewhere'), row('b')]);
    expect(ids(rows)).toEqual(['a', 'x', 'b']);
    expect(places.size).toBe(0);
  });

  test('keeps every row, even in a loop of parents or one that names itself', () => {
    const { rows, places } = nestRows([row('a', 'b'), row('b', 'a'), row('s', 's'), row('c')]);
    // The loop's first row starts it at the top level, the other under it.
    expect(ids(rows)).toEqual(['s', 'c', 'a', 'b']);
    expect(places.has('a')).toBe(false);
    expect(places.get('b')).toEqual({ depth: 1, parentKey: 'A', parentId: 'a' });
    expect(places.has('s')).toBe(false);
  });

  test('keeps the list as it was when nothing in it is a sub-issue', () => {
    const flat = [row('a'), row('b'), row('c')];
    expect(nestRows(flat).rows).toEqual(flat);
  });
});

describe('folding a parent’s sub-issues', () => {
  // a has b and c; b has d; e stands alone.
  const tree = [row('a'), row('b', 'a'), row('d', 'b'), row('c', 'a'), row('e')];

  test('counts every row under each parent, at any depth', () => {
    const { below } = nestRows(tree);
    expect(below.get('a')).toBe(3);
    expect(below.get('b')).toBe(1);
    expect(below.has('d')).toBe(false);
    expect(below.has('e')).toBe(false);
  });

  test('puts away everything under a folded parent, at any depth, and nothing else', () => {
    const { rows, below } = nestRows(tree);
    expect([...foldedAway(rows, below, ['a'])]).toEqual(['b', 'd', 'c']);
    expect([...foldedAway(rows, below, ['b'])]).toEqual(['d']);
  });

  test('keeps the issue in the peek in its place, so J and K go on from it', () => {
    const { rows, below } = nestRows(tree);
    expect(foldedAway(rows, below, ['a'], 'd').has('d')).toBe(false);
    expect(foldedAway(rows, below, ['a'], 'd').has('b')).toBe(true);
  });

  test('counts only the rows really out of sight under each folded parent', () => {
    const { rows, below } = nestRows(tree);
    const away = foldedAway(rows, below, ['a', 'b'], 'd');
    // d is in the peek, so a has two rows away (b and c), and b none.
    expect(hiddenUnder(rows, below, away)).toEqual(new Map([['a', 2]]));
  });

  test('ignores a folded row that has nothing under it, or is not in the list', () => {
    const { rows, below } = nestRows(tree);
    expect(foldedAway(rows, below, ['e', 'gone']).size).toBe(0);
  });

  test('folds the rows a loop put under its first row', () => {
    const { rows, below } = nestRows([row('a', 'b'), row('b', 'a')]);
    expect([...foldedAway(rows, below, ['a'])]).toEqual(['b']);
  });

  test('folds an open parent on Left and brings a folded one back on Right', () => {
    const { places, below } = nestRows(tree);
    expect(foldKey('ArrowLeft', 'a', { places, below, folded: [] })).toEqual({
      kind: 'fold',
      id: 'a',
    });
    expect(foldKey('ArrowRight', 'a', { places, below, folded: ['a'] })).toEqual({
      kind: 'unfold',
      id: 'a',
    });
  });

  test('goes up to the parent on Left from a sub-issue with nothing open under it', () => {
    const { places, below } = nestRows(tree);
    expect(foldKey('ArrowLeft', 'd', { places, below, folded: [] })).toEqual({
      kind: 'parent',
      id: 'b',
    });
    // b is folded, so Left goes on up to a.
    expect(foldKey('ArrowLeft', 'b', { places, below, folded: ['b'] })).toEqual({
      kind: 'parent',
      id: 'a',
    });
  });

  test('leaves the key alone where there is nothing to fold, open or go up to', () => {
    const { places, below } = nestRows(tree);
    expect(foldKey('ArrowRight', 'a', { places, below, folded: [] })).toBeNull();
    expect(foldKey('ArrowLeft', 'e', { places, below, folded: [] })).toBeNull();
    expect(foldKey('ArrowRight', 'd', { places, below, folded: [] })).toBeNull();
    expect(foldKey('Enter', 'a', { places, below, folded: [] })).toBeNull();
    const flat = { places: new Map(), below: new Map(), folded: [] };
    expect(foldKey('ArrowLeft', 'a', flat)).toBeNull();
  });

  test('Fold all folds every parent, keeping what was already folded', () => {
    const { below } = nestRows(tree);
    expect(everyFolded(below, ['b'])).toBe(false);
    expect(foldAllNext(below, ['b', 'elsewhere'])).toEqual(['b', 'elsewhere', 'a']);
  });

  test('Open all, once every parent is folded, opens them and leaves ids not in the table alone', () => {
    const { below } = nestRows(tree);
    expect(everyFolded(below, ['a', 'b'])).toBe(true);
    expect(foldAllNext(below, ['a', 'elsewhere', 'b'])).toEqual(['elsewhere']);
  });

  test('has nothing to fold when no row has sub-issues under it', () => {
    expect(everyFolded(new Map(), [])).toBe(false);
    expect(foldAllNext(new Map(), ['x'])).toEqual(['x']);
  });

  test('are listed among the board’s shortcuts, both arrows, in each language', () => {
    const help = readFileSync(
      join(import.meta.dir, '../frontend/features/board/shortcut-help.tsx'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(help).toContain(
      '{t(\'keys.does.fold\')}</dt> <dd className="flex shrink-0 gap-1"> <Kbd>←</Kbd> <Kbd>→</Kbd>',
    );
    expect(es['keys.does.fold']).toBeTruthy();
    expect(es['keys.does.fold']).not.toBe(en['keys.does.fold']);
  });

  test('is said in Spanish too, one and many', () => {
    for (const key of [
      'table.subIssuesOf',
      'table.foldAll',
      'table.openAll',
      'table.foldedSubIssues.one',
      'table.foldedSubIssues.other',
    ] as const) {
      expect(es[key]).toBeTruthy();
      expect(es[key]).not.toBe(en[key]);
    }
    expect(es['table.subIssuesOf']).toContain('{key}');
    expect(es['table.foldedSubIssues.other']).toContain('{count}');
  });
});

describe('the choice', () => {
  test('is read from the address as nested=yes, and nothing else turns it on', () => {
    expect(tableNestedFromParams(new URLSearchParams('nested=yes'))).toBe(true);
    expect(tableNestedFromParams(new URLSearchParams('nested=1'))).toBe(false);
    expect(tableNestedFromParams(new URLSearchParams(''))).toBe(false);
  });

  test('is kept by a saved view of the table, and dropped off the table', () => {
    expect(plainLayout({ view: 'table', nested: 'yes' })).toEqual({ view: 'table', nested: 'yes' });
    expect(plainLayout({ view: 'timeline', nested: 'yes' })).toEqual({ view: 'timeline' });
    expect(boardLayoutSchema.safeParse({ nested: 'no' }).success).toBe(false);
  });

  test('goes with the table when the board switches to another view', () => {
    expect(switchView('view=table&nested=yes', 'board')).not.toContain('nested');
    expect(switchView('view=board', 'table')).not.toContain('nested');
  });

  test('is said in Spanish too', () => {
    for (const key of ['table.nested', 'table.subIssueOf'] as const) {
      expect(es[key]).toBeTruthy();
      expect(es[key]).not.toBe(en[key]);
    }
    expect(es['table.subIssueOf']).toContain('{key}');
  });
});
