import { describe, expect, test } from 'bun:test';
import { switchView } from '@robis/web/features/board/board-view.ts';
import { groupRows, tableGroupFromParams } from '@robis/web/features/board/table-group.ts';

/**
 * The table view in groups: a heading a status, priority, assignee or
 * cycle, groups in a sensible order with the group of none last, and each
 * group's rows kept in the table's own order.
 */

type Row = {
  id: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE' | 'CANCELED';
  priority: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assigneeId: string | null;
  assigneeName: string | null;
  cycleId?: string | null;
};

const row = (id: string, fields: Partial<Row> = {}): Row => ({
  id,
  status: 'TODO',
  priority: 'MEDIUM',
  assigneeId: null,
  assigneeName: null,
  cycleId: null,
  ...fields,
});

const context = {
  cycleNames: new Map([
    ['c1', 'Groundwork'],
    ['c2', 'Part one'],
  ]),
  cycleOrder: new Map([
    ['c1', 0],
    ['c2', 1],
  ]),
};

const shape = (groups: { label: string; rows: Row[] }[]) =>
  groups.map((g) => [g.label, g.rows.map((r) => r.id)]);

describe('the table in groups', () => {
  test('by status, as the board’s columns run, keeping the table’s order inside', () => {
    const rows = [
      row('a', { status: 'DONE' }),
      row('b', { status: 'TODO' }),
      row('c', { status: 'IN_PROGRESS' }),
      row('d', { status: 'TODO' }),
    ];
    expect(shape(groupRows(rows, 'status', context))).toEqual([
      ['To do', ['b', 'd']],
      ['In progress', ['c']],
      ['Done', ['a']],
    ]);
  });

  test('by priority, the most urgent first and no priority last', () => {
    const rows = [
      row('a', { priority: 'LOW' }),
      row('b', { priority: 'NONE' }),
      row('c', { priority: 'URGENT' }),
    ];
    expect(shape(groupRows(rows, 'priority', context))).toEqual([
      ['Urgent', ['c']],
      ['Low', ['a']],
      ['No priority', ['b']],
    ]);
  });

  test('by assignee, by name with no one last', () => {
    const rows = [
      row('a'),
      row('b', { assigneeId: 'u2', assigneeName: 'Zoë' }),
      row('c', { assigneeId: 'u1', assigneeName: 'ada' }),
      row('d', { assigneeId: 'u2', assigneeName: 'Zoë' }),
    ];
    expect(shape(groupRows(rows, 'assignee', context))).toEqual([
      ['ada', ['c']],
      ['Zoë', ['b', 'd']],
      ['No one', ['a']],
    ]);
  });

  test('by cycle, by when each runs, with no cycle last', () => {
    const rows = [row('a', { cycleId: 'c2' }), row('b'), row('c', { cycleId: 'c1' })];
    expect(shape(groupRows(rows, 'cycle', context))).toEqual([
      ['Groundwork', ['c']],
      ['Part one', ['a']],
      ['No cycle', ['b']],
    ]);
  });

  test('no rows, no groups', () => {
    expect(groupRows([], 'status', context)).toEqual([]);
  });
});

describe('the grouping in the address', () => {
  const params = (query: string) => new URLSearchParams(query);
  test('a known grouping is read; anything else is none', () => {
    expect(tableGroupFromParams(params('view=table&grouped=assignee'))).toBe('assignee');
    expect(tableGroupFromParams(params('grouped=colour'))).toBeNull();
    expect(tableGroupFromParams(params(''))).toBeNull();
  });
  test('it belongs to the table, so leaving the table drops it', () => {
    expect(switchView('?view=table&grouped=status&by=due', 'timeline')).not.toContain('grouped');
  });
});
