import { describe, expect, test } from 'bun:test';
import {
  HIDEABLE_COLUMNS,
  readHiddenColumns,
  shownColumns,
} from '@robis/web/features/board/table-columns.ts';

describe('choosing the table view’s columns', () => {
  test('the key and title cannot be hidden: without them a row says nothing', () => {
    expect(HIDEABLE_COLUMNS).not.toContain('key');
    expect(HIDEABLE_COLUMNS).not.toContain('title');
    expect(HIDEABLE_COLUMNS).toEqual([
      'status',
      'priority',
      'assignee',
      'due',
      'estimate',
      'cycle',
    ]);
  });

  test('the columns shown keep the table’s order, whatever order they were hidden in', () => {
    expect(shownColumns(['cycle', 'estimate'])).toEqual([
      'key',
      'title',
      'status',
      'priority',
      'assignee',
      'due',
    ]);
    expect(shownColumns([])).toHaveLength(8);
  });

  test('what was kept is read back as hideable columns only, in the table’s order', () => {
    expect(readHiddenColumns('["cycle","estimate"]')).toEqual(['estimate', 'cycle']);
    expect(readHiddenColumns('["title","key","due","nonsense",3]')).toEqual(['due']);
    expect(readHiddenColumns('{"due":true}')).toEqual([]);
    expect(readHiddenColumns('not json')).toEqual([]);
    expect(readHiddenColumns(null)).toEqual([]);
  });
});
