import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { matchesEstimate } from '@robis/shared';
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
 * The board's estimate filter: issues with an estimate, issues without one,
 * and issues over theirs (more time logged than estimated), the same on the
 * device and on the server.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const issue = (estimateMinutes: number | null, loggedMinutes = 0) => ({
  estimateMinutes,
  loggedMinutes,
});

describe('which issues', () => {
  test('estimated, not estimated, and over the estimate', () => {
    expect(matchesEstimate(issue(60), 'set')).toBe(true);
    expect(matchesEstimate(issue(null), 'set')).toBe(false);
    expect(matchesEstimate(issue(null, 90), 'none')).toBe(true);
    expect(matchesEstimate(issue(60), 'none')).toBe(false);
    expect(matchesEstimate(issue(60, 61), 'over')).toBe(true);
    // Exactly on the estimate is not over it, and time with no estimate is over nothing.
    expect(matchesEstimate(issue(60, 60), 'over')).toBe(false);
    expect(matchesEstimate(issue(null, 500), 'over')).toBe(false);
  });

  test('on the board: in the URL, and the cards it lets through', () => {
    const filter = filterFromParams(new URLSearchParams('estimate=over'));
    expect(filter).toEqual({ estimate: 'over' });
    expect(filterToQuery(filter)).toBe('estimate=over');
    expect(filterFromParams(new URLSearchParams('estimate=huge'))).toEqual({});
    const card = { status: 'TODO' as const, priority: 'NONE' as const, assigneeId: null };
    expect(matchesFilter({ ...card, estimateMinutes: 30, loggedMinutes: 45 }, filter)).toBe(true);
    expect(matchesFilter({ ...card, estimateMinutes: 30, loggedMinutes: 10 }, filter)).toBe(false);
    // A card made offline knows no estimate yet: it has none.
    expect(matchesFilter(card, { estimate: 'none' })).toBe(true);
  });
});

describe('the list', () => {
  test('filters the same way on the server', async () => {
    const me = await createActor('Me');
    const workspace = await createWorkspace(me);
    const project = await createProject(me, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    const base = `${ws}/projects/${project.id}/issues`;
    const ids: Record<string, string> = {};
    for (const [title, estimateMinutes] of [
      ['Under', 120],
      ['Over', 60],
      ['On the dot', 30],
      ['Unestimated', null],
    ] as const) {
      const filed = await request(base, {
        method: 'POST',
        actor: me,
        payload: { title, estimateMinutes },
      });
      ids[title] = filed.json().issue.id;
    }
    const log = (title: string, minutes: number) =>
      request(`${ws}/issues/${ids[title]}/time`, {
        method: 'POST',
        actor: me,
        payload: { minutes, spentOn: '2026-12-01' },
      });
    await log('Under', 30);
    await log('Over', 45);
    await log('Over', 30);
    await log('On the dot', 30);
    await log('Unestimated', 200);

    const titles = async (estimate: string) => {
      const answer = await request(`${base}?estimate=${estimate}`, { actor: me });
      expect(answer.statusCode).toBe(200);
      return (answer.json().issues as { title: string }[]).map((i) => i.title).sort();
    };
    expect(await titles('set')).toEqual(['On the dot', 'Over', 'Under']);
    expect(await titles('none')).toEqual(['Unestimated']);
    expect(await titles('over')).toEqual(['Over']);
    expect((await request(`${base}?estimate=huge`, { actor: me })).statusCode).toBe(400);
  });
});
