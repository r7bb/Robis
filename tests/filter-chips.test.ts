import { describe, expect, test } from 'bun:test';
import { type FilterChoice, filterChips } from '@robis/web/features/board/filter-chips.ts';

const FIELDS: FilterChoice[] = [
  {
    field: 'status',
    name: 'Status',
    any: 'Any status',
    options: [{ value: 'DONE', label: 'Done' }],
  },
  {
    field: 'assigneeId',
    name: 'Assignee',
    any: 'Anyone',
    options: [
      { value: 'me', label: 'Rohit' },
      { value: 'ana', label: 'Ana' },
    ],
  },
  { field: 'labelId', name: 'Label', any: 'Any label', options: [] },
];

describe('the filters in use, as words', () => {
  test('nothing chosen, nothing shown', () => {
    expect(filterChips({}, FIELDS, 'me')).toEqual([]);
  });

  test('each chosen field reads as its name and its choice, in the order offered', () => {
    expect(filterChips({ assigneeId: 'ana', status: 'DONE' }, FIELDS, 'me')).toEqual([
      { field: 'status', name: 'Status', value: 'Done' },
      { field: 'assigneeId', name: 'Assignee', value: 'Ana' },
    ]);
  });

  test('your own name as assignee is left to Mine', () => {
    expect(filterChips({ assigneeId: 'me' }, FIELDS, 'me')).toEqual([]);
    expect(filterChips({ assigneeId: 'me' }, FIELDS, null)).toEqual([
      { field: 'assigneeId', name: 'Assignee', value: 'Rohit' },
    ]);
  });

  test('a choice no longer offered still shows, so it can be taken off', () => {
    expect(filterChips({ labelId: '7d2c1e4a-0000-4000-8000-000000000000' }, FIELDS)).toEqual([
      { field: 'labelId', name: 'Label', value: 'one not listed' },
    ]);
  });
});
