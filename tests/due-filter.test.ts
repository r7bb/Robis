import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { matchesDue, weekEnd } from '@robis/shared';
import { filterFromParams, filterToQuery, matchesFilter } from '@robis/web/lib/board-filter.ts';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The board's due filter: overdue, due today, due this week, or no due day,
 * read on the asker's own calendar day, the same on the device and the server.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const TODAY = '2026-12-01';
const open = (dueOn: string | null) => ({ dueOn, status: 'TODO' });

describe('which days', () => {
  test('overdue is a day gone by on open work only', () => {
    expect(matchesDue(open('2026-11-30'), 'overdue', TODAY)).toBe(true);
    expect(matchesDue({ dueOn: '2026-11-30', status: 'DONE' }, 'overdue', TODAY)).toBe(false);
    expect(matchesDue(open(TODAY), 'overdue', TODAY)).toBe(false);
    expect(matchesDue(open(null), 'overdue', TODAY)).toBe(false);
  });

  test('today, this week (today and the six after), and none', () => {
    expect(matchesDue(open(TODAY), 'today', TODAY)).toBe(true);
    expect(weekEnd(TODAY)).toBe('2026-12-07');
    expect(matchesDue(open('2026-12-07'), 'week', TODAY)).toBe(true);
    expect(matchesDue(open('2026-12-08'), 'week', TODAY)).toBe(false);
    expect(matchesDue(open('2026-11-30'), 'week', TODAY)).toBe(false);
    expect(matchesDue(open(null), 'none', TODAY)).toBe(true);
    expect(matchesDue(open(TODAY), 'none', TODAY)).toBe(false);
  });

  test('on the board: in the URL, and the cards it lets through', () => {
    expect(filterToQuery({ due: 'week' })).toBe('due=week');
    expect(filterFromParams(new URLSearchParams('due=week'))).toEqual({ due: 'week' });
    expect(filterFromParams(new URLSearchParams('due=someday'))).toEqual({});
    const card = { status: 'TODO' as const, priority: 'NONE' as const, assigneeId: null };
    expect(matchesFilter({ ...card, dueOn: '2026-11-29' }, { due: 'overdue' }, TODAY)).toBe(true);
    expect(matchesFilter({ ...card, dueOn: null }, { due: 'overdue' }, TODAY)).toBe(false);
  });
});

describe('the list', () => {
  test('filters the same way on the asker’s day', async () => {
    const me = await createActor('Me');
    const workspace = await createWorkspace(me);
    const project = await createProject(me, workspace.id, 'Web');
    const base = `/workspaces/${workspace.id}/projects/${project.id}/issues`;
    for (const [title, dueOn] of [
      ['Late', '2026-11-28'],
      ['Now', TODAY],
      ['Soon', '2026-12-05'],
      ['Later', '2026-12-20'],
      ['Whenever', null],
    ] as const) {
      await request(base, { method: 'POST', actor: me, payload: { title, dueOn } });
    }
    const titles = async (due: string) =>
      (
        (await request(`${base}?due=${due}&today=${TODAY}`, { actor: me })).json().issues as {
          title: string;
        }[]
      )
        .map((issue) => issue.title)
        .sort();
    expect(await titles('overdue')).toEqual(['Late']);
    expect(await titles('today')).toEqual(['Now']);
    expect(await titles('week')).toEqual(['Now', 'Soon']);
    expect(await titles('none')).toEqual(['Whenever']);
  });
});
