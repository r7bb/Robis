import { describe, expect, test } from 'bun:test';
import { keyColumns } from '@robis/web/features/board/board-classes.ts';
import {
  keepView,
  switchView,
  viewFromParams,
  withParams,
} from '@robis/web/features/board/board-view.ts';
import {
  ariaSort,
  nextTableSort,
  sortRows,
  type TableRow,
  tableFit,
  tableSortFromParams,
  tableSortParams,
} from '@robis/web/features/board/table-sort.ts';
import {
  cycleBands,
  dayOffset,
  groupFromParams,
  layOutTimeline,
  mondayOf,
  NO_ONE,
  timelineSpan,
  weekStarts,
  widenSpan,
} from '@robis/web/features/board/timeline-layout.ts';

/**
 * A board shown as a table or a timeline: which view the address asks for
 * and how it is kept, the table's sort, and where the timeline puts each
 * issue, all without React.
 */

const params = (query: string) => new URLSearchParams(query);

describe('the view in the address', () => {
  test('the board unless the address asks for another', () => {
    expect(viewFromParams(params(''))).toBe('board');
    expect(viewFromParams(params('view=table'))).toBe('table');
    expect(viewFromParams(params('view=timeline'))).toBe('timeline');
    expect(viewFromParams(params('view=gantt'))).toBe('board');
  });

  test('a change of filter keeps the view and its settings', () => {
    const query = keepView('status=TODO', params('view=table&by=due&dir=desc&priority=HIGH'));
    const kept = params(query);
    expect(kept.get('status')).toBe('TODO');
    expect(kept.get('view')).toBe('table');
    expect(kept.get('by')).toBe('due');
    expect(kept.get('dir')).toBe('desc');
    expect(kept.get('priority')).toBeNull();
  });

  test('switching keeps the filter and drops the other views’ settings', () => {
    const toTimeline = params(switchView('status=TODO&view=table&by=due&dir=asc', 'timeline'));
    expect(toTimeline.get('status')).toBe('TODO');
    expect(toTimeline.get('view')).toBe('timeline');
    expect(toTimeline.get('by')).toBeNull();
    expect(switchView('status=TODO&view=timeline&group=status', 'board')).toBe('status=TODO');
    expect(params(switchView('view=table&by=due', 'table')).get('by')).toBe('due');
  });

  test('switching keeps the issue open in the peek', () => {
    expect(params(switchView('issue=abc', 'table')).get('issue')).toBe('abc');
  });

  test('setting and taking out keys leaves the rest', () => {
    expect(withParams('a=1&b=2', { b: null, c: '3' })).toBe('a=1&c=3');
  });
});

const row = (number: number, extra: Partial<TableRow> = {}): TableRow & { id: string } => ({
  id: `R-${number}`,
  number,
  title: `Issue ${number}`,
  status: 'TODO',
  priority: 'NONE',
  assigneeName: null,
  dueOn: null,
  estimateMinutes: null,
  cycleId: null,
  ...extra,
});
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe('sorting the table', () => {
  test('no sort is the board’s order, as a new list', () => {
    const rows = [row(2), row(1)];
    const sorted = sortRows(rows, null);
    expect(ids(sorted)).toEqual(['R-2', 'R-1']);
    expect(sorted).not.toBe(rows);
  });

  test('a header pressed goes its first way, then the other, then back to none', () => {
    expect(nextTableSort(null, 'title')).toEqual({ column: 'title', direction: 'asc' });
    expect(nextTableSort({ column: 'title', direction: 'asc' }, 'title')).toEqual({
      column: 'title',
      direction: 'desc',
    });
    expect(nextTableSort({ column: 'title', direction: 'desc' }, 'title')).toBeNull();
    // The most urgent first, and the biggest first.
    expect(nextTableSort(null, 'priority')?.direction).toBe('desc');
    expect(nextTableSort(null, 'estimate')?.direction).toBe('desc');
    expect(nextTableSort({ column: 'priority', direction: 'desc' }, 'priority')?.direction).toBe(
      'asc',
    );
    // Another column starts afresh.
    expect(nextTableSort({ column: 'title', direction: 'desc' }, 'due')).toEqual({
      column: 'due',
      direction: 'asc',
    });
  });

  test('the sort round trips through the address', () => {
    const sort = { column: 'due', direction: 'desc' } as const;
    const { by, dir } = tableSortParams(sort);
    expect(tableSortFromParams(params(`by=${by}&dir=${dir}`))).toEqual(sort);
    expect(tableSortParams(null)).toEqual({ by: null, dir: null });
    expect(tableSortFromParams(params('by=colour'))).toBeNull();
    expect(tableSortFromParams(params('by=priority'))).toEqual({
      column: 'priority',
      direction: 'desc',
    });
  });

  test('titles alphabetically, numbers within them in number order, case ignored', () => {
    const rows = [row(1, { title: 'b10' }), row(2, { title: 'B2' }), row(3, { title: 'a' })];
    expect(ids(sortRows(rows, { column: 'title', direction: 'asc' }))).toEqual([
      'R-3',
      'R-2',
      'R-1',
    ]);
    expect(ids(sortRows(rows, { column: 'title', direction: 'desc' }))).toEqual([
      'R-1',
      'R-2',
      'R-3',
    ]);
  });

  test('ties keep the board’s order either way', () => {
    const rows = [row(3, { priority: 'HIGH' }), row(1, { priority: 'HIGH' }), row(2)];
    expect(ids(sortRows(rows, { column: 'priority', direction: 'desc' }))).toEqual([
      'R-3',
      'R-1',
      'R-2',
    ]);
    expect(ids(sortRows(rows, { column: 'priority', direction: 'asc' }))).toEqual([
      'R-2',
      'R-3',
      'R-1',
    ]);
  });

  test('empty cells are last whichever way', () => {
    const rows = [row(1), row(2, { dueOn: '2026-12-20' }), row(3, { dueOn: '2026-12-10' })];
    expect(ids(sortRows(rows, { column: 'due', direction: 'asc' }))).toEqual(['R-3', 'R-2', 'R-1']);
    expect(ids(sortRows(rows, { column: 'due', direction: 'desc' }))).toEqual([
      'R-2',
      'R-3',
      'R-1',
    ]);
    const people = [row(1), row(2, { assigneeName: 'Zoe' }), row(3, { assigneeName: 'ada' })];
    expect(ids(sortRows(people, { column: 'assignee', direction: 'asc' }))).toEqual([
      'R-3',
      'R-2',
      'R-1',
    ]);
  });

  test('status in the board’s order, key by number, estimate by size', () => {
    const rows = [
      row(10, { status: 'DONE', estimateMinutes: 30 }),
      row(9, { status: 'TODO', estimateMinutes: 120 }),
      row(11, { status: 'IN_REVIEW' }),
    ];
    expect(ids(sortRows(rows, { column: 'status', direction: 'asc' }))).toEqual([
      'R-9',
      'R-11',
      'R-10',
    ]);
    expect(ids(sortRows(rows, { column: 'key', direction: 'asc' }))).toEqual([
      'R-9',
      'R-10',
      'R-11',
    ]);
    expect(ids(sortRows(rows, { column: 'estimate', direction: 'desc' }))).toEqual([
      'R-9',
      'R-10',
      'R-11',
    ]);
  });

  test('cycles by when they run, an unknown cycle with none', () => {
    const order = new Map([
      ['early', 0],
      ['late', 1],
    ]);
    const rows = [
      row(1, { cycleId: 'late' }),
      row(2, { cycleId: 'gone' }),
      row(3, { cycleId: 'early' }),
    ];
    expect(ids(sortRows(rows, { column: 'cycle', direction: 'asc' }, order))).toEqual([
      'R-3',
      'R-1',
      'R-2',
    ]);
  });

  test('a header says how it sorts', () => {
    expect(ariaSort({ column: 'due', direction: 'asc' }, 'due')).toBe('ascending');
    expect(ariaSort({ column: 'due', direction: 'desc' }, 'due')).toBe('descending');
    expect(ariaSort({ column: 'due', direction: 'asc' }, 'title')).toBe('none');
    expect(ariaSort(null, 'title')).toBe('none');
  });
});

type Issue = {
  id: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  assigneeId: string | null;
  assigneeName: string | null;
  dueOn: string | null;
};
const issue = (id: string, extra: Partial<Issue> = {}): Issue => ({
  id,
  status: 'TODO',
  assigneeId: null,
  assigneeName: null,
  dueOn: null,
  ...extra,
});

// A Monday.
const TODAY = '2026-12-14';

describe('the timeline’s axis', () => {
  test('weeks start on a Monday', () => {
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2026-12-16')).toBe('2026-12-14');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });

  test('with nothing due, a little before today and a few weeks after', () => {
    const span = timelineSpan(TODAY, [], []);
    expect(span.start).toBe('2026-12-07');
    expect(span.days % 7).toBe(0);
    expect(dayOffset(span, TODAY)).toBe(7);
    expect(span.days).toBeGreaterThanOrEqual(7 * 5);
  });

  test('stretches to the earliest and latest due day and cycle', () => {
    const span = timelineSpan(
      TODAY,
      ['2026-11-18', '2027-02-03'],
      [{ startsOn: '2026-11-02', endsOn: '2026-11-15' }],
    );
    expect(span.start).toBe('2026-11-02');
    expect(dayOffset(span, '2027-02-03')).toBeLessThan(span.days);
    const weeks = weekStarts(span);
    expect(weeks[0]).toBe('2026-11-02');
    expect(weeks[1]).toBe('2026-11-09');
    expect(weeks).toHaveLength(span.days / 7);
  });

  test('never more than half a year back or a year ahead', () => {
    const span = timelineSpan(TODAY, ['2020-01-01', '2031-01-01'], []);
    expect(dayOffset(span, TODAY)).toBeLessThanOrEqual(26 * 7 + 6);
    expect(span.days).toBeLessThanOrEqual((26 + 52 + 2) * 7);
  });
});

describe('laying out the timeline', () => {
  const span = timelineSpan(TODAY, [], []);

  test('issues with no due day are listed apart, in the order given', () => {
    const { rows, undated } = layOutTimeline(
      [issue('a'), issue('b', { dueOn: TODAY }), issue('c')],
      'assignee',
      span,
      10,
    );
    expect(undated.map((i) => i.id)).toEqual(['a', 'c']);
    expect(rows.flatMap((r) => r.placed.map((p) => p.issue.id))).toEqual(['b']);
  });

  test('by assignee: rows by name, those given to no one last', () => {
    const { rows } = layOutTimeline(
      [
        issue('a', { dueOn: TODAY }),
        issue('b', { dueOn: TODAY, assigneeId: 'u2', assigneeName: 'Zoe' }),
        issue('c', { dueOn: TODAY, assigneeId: 'u1', assigneeName: 'Ada' }),
      ],
      'assignee',
      span,
      10,
    );
    expect(rows.map((r) => r.id)).toEqual(['u1', 'u2', NO_ONE]);
    expect(rows.map((r) => r.name)).toEqual(['Ada', 'Zoe', null]);
  });

  test('by status: rows in the board’s order', () => {
    const { rows } = layOutTimeline(
      [
        issue('a', { dueOn: TODAY, status: 'DONE' }),
        issue('b', { dueOn: TODAY, status: 'TODO' }),
        issue('c', { dueOn: TODAY, status: 'IN_REVIEW' }),
      ],
      'status',
      span,
      10,
    );
    expect(rows.map((r) => r.status)).toEqual(['TODO', 'IN_REVIEW', 'DONE']);
  });

  test('each issue at its due day; ones too close share no lane, ones far apart do', () => {
    const { rows } = layOutTimeline(
      [
        issue('late', { dueOn: '2026-12-30' }),
        issue('first', { dueOn: '2026-12-14' }),
        issue('near', { dueOn: '2026-12-16' }),
      ],
      'status',
      span,
      10,
    );
    const placed = rows[0]!.placed;
    expect(placed.map((p) => [p.issue.id, p.day, p.lane])).toEqual([
      ['first', 7, 0],
      ['near', 9, 1],
      ['late', 23, 0],
    ]);
    expect(rows[0]!.lanes).toBe(2);
  });

  test('due before or after the span: drawn at its edge and marked', () => {
    const { rows } = layOutTimeline(
      [issue('old', { dueOn: '2001-01-01' }), issue('far', { dueOn: '2099-01-01' })],
      'status',
      span,
      10,
    );
    const placed = rows[0]!.placed;
    expect(placed[0]).toMatchObject({ day: 0, outside: 'before' });
    expect(placed[1]).toMatchObject({ day: span.days - 1, outside: 'after' });
  });

  test('cycles as bands, cut to the span, those outside it left out', () => {
    const bands = cycleBands(
      [
        { id: 'a', name: 'Sprint 1', startsOn: '2026-12-01', endsOn: '2026-12-13' },
        { id: 'b', name: 'Sprint 2', startsOn: '2026-12-14', endsOn: '2026-12-27' },
        { id: 'c', name: 'Long ago', startsOn: '2020-01-01', endsOn: '2020-01-14' },
      ],
      span,
    );
    expect(bands).toEqual([
      { id: 'a', name: 'Sprint 1', from: 0, length: 7 },
      { id: 'b', name: 'Sprint 2', from: 7, length: 14 },
    ]);
  });

  test('grouping from the address, by assignee unless it asks for status', () => {
    expect(groupFromParams(params(''))).toBe('assignee');
    expect(groupFromParams(params('group=status'))).toBe('status');
    expect(groupFromParams(params('group=label'))).toBe('assignee');
  });
});

describe('the keys in each view', () => {
  const cards = [
    { id: 'a', status: 'TODO' as const },
    { id: 'b', status: 'DONE' as const },
    { id: 'c', status: 'TODO' as const },
  ];

  test('on the board, column by column, a folded one left out', () => {
    expect(keyColumns(['TODO', 'DONE'], [], cards, null)).toEqual([['a', 'c'], ['b']]);
    expect(keyColumns(['TODO', 'DONE'], ['DONE'], cards, null)).toEqual([['a', 'c'], []]);
  });

  test('in a table or timeline, every issue as shown, as one column', () => {
    expect(keyColumns(['TODO', 'DONE'], [], cards, ['c', 'b', 'a'])).toEqual([['c', 'b', 'a']]);
  });
});

describe('fitting the table to its box', () => {
  test('a list until measured and on a narrow box, faces only between, names when wide', () => {
    expect(tableFit(null)).toBe('list');
    expect(tableFit(375)).toBe('list');
    expect(tableFit(808)).toBe('compact');
    expect(tableFit(1200)).toBe('full');
  });
});

describe('filling a wide box', () => {
  test('whole weeks are added at the end, never taken away', () => {
    const span = { start: '2026-12-07', days: 35 };
    expect(widenSpan(span, 20)).toBe(span);
    expect(widenSpan(span, 50)).toEqual({ start: '2026-12-07', days: 56 });
  });
});
