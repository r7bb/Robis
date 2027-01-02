import { describe, expect, test } from 'bun:test';
import { boardLayoutSchema, plainLayout } from '@robis/shared';
import { switchView } from '@robis/web/features/board/board-view.ts';
import {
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
    expect(places.get('b2')).toEqual({ depth: 1, parentKey: 'B' });
    expect(places.has('b')).toBe(false);
  });

  test('puts a sub-issue’s own sub-issues under it, one level deeper', () => {
    const { rows, places } = nestRows([row('c', 'b'), row('b', 'a'), row('a')]);
    expect(ids(rows)).toEqual(['a', 'b', 'c']);
    expect(places.get('c')).toEqual({ depth: 2, parentKey: 'B' });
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
    expect(places.get('b')).toEqual({ depth: 1, parentKey: 'A' });
    expect(places.has('s')).toBe(false);
  });

  test('keeps the list as it was when nothing in it is a sub-issue', () => {
    const flat = [row('a'), row('b'), row('c')];
    expect(nestRows(flat).rows).toEqual(flat);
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
