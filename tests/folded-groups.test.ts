import { describe, expect, test } from 'bun:test';
import {
  groupEstimate,
  openRows,
  readFoldedGroups,
} from '@robis/web/features/board/folded-groups.ts';
import { toggleIn } from '@robis/web/lib/use-stored-list.ts';

describe('folding a group of the table view', () => {
  test('folding adds it, folding again takes it back, the list given left as it was', () => {
    const before = ['DONE'];
    expect(toggleIn(before, 'TODO')).toEqual(['DONE', 'TODO']);
    expect(toggleIn(before, 'DONE')).toEqual([]);
    expect(before).toEqual(['DONE']);
  });

  test('what was kept is read back as keys; anything else is nothing folded', () => {
    expect(readFoldedGroups('["DONE",""]')).toEqual(['DONE', '']);
    expect(readFoldedGroups('["DONE",4,null]')).toEqual(['DONE']);
    expect(readFoldedGroups('{"DONE":true}')).toEqual([]);
    expect(readFoldedGroups('not json')).toEqual([]);
    expect(readFoldedGroups(null)).toEqual([]);
  });

  test('a kept list too long to be ours is cut short', () => {
    const long = JSON.stringify(Array.from({ length: 500 }, (_, i) => `g${i}`));
    expect(readFoldedGroups(long)).toHaveLength(200);
  });

  test('J and K step through the open groups only, in order', () => {
    const groups = [
      { key: 'TODO', label: 'Todo', rows: ['a', 'b'] },
      { key: 'IN_PROGRESS', label: 'In Progress', rows: ['c'] },
      { key: 'DONE', label: 'Done', rows: ['d', 'e'] },
    ];
    expect(openRows(groups, ['IN_PROGRESS'])).toEqual(['a', 'b', 'd', 'e']);
    expect(openRows(groups, [])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(openRows(groups, ['TODO', 'IN_PROGRESS', 'DONE'])).toEqual([]);
  });

  test('a group’s estimate is its rows’ added up, and nothing when none carry one', () => {
    expect(
      groupEstimate([{ estimateMinutes: 90 }, { estimateMinutes: null }, { estimateMinutes: 150 }]),
    ).toEqual({ text: '~4h', title: '4h estimated in all' });
    expect(groupEstimate([{ estimateMinutes: 45 }])).toEqual({
      text: '~45m',
      title: '45m estimated in all',
    });
    expect(groupEstimate([{}, { estimateMinutes: null }])).toBeNull();
    expect(groupEstimate([])).toBeNull();
  });
});
