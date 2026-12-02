import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { ESTIMATE_MINUTES_MAX, parseDuration } from '@robis/shared';
import { estimateLine, estimateShare } from '@robis/web/lib/estimate.ts';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * An issue's estimate, set against the time logged on it: typed as time is
 * logged, up to 500 hours, kept on the issue, listed for the board with the
 * time logged so far, and shown on the card as "logged / estimated".
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('typing an estimate', () => {
  test('reads as logged time does, past a day, up to 500 hours', () => {
    expect(parseDuration('3h', ESTIMATE_MINUTES_MAX)).toBe(180);
    expect(parseDuration('40h', ESTIMATE_MINUTES_MAX)).toBe(2400);
    expect(parseDuration('500h', ESTIMATE_MINUTES_MAX)).toBe(30_000);
    expect(parseDuration('501h', ESTIMATE_MINUTES_MAX)).toBeNull();
    // One entry of logged time still stops at a day.
    expect(parseDuration('40h')).toBeNull();
  });
});

describe('the card', () => {
  test('says logged against estimated, and when it is over', () => {
    expect(estimateLine(null, 0)).toBeNull();
    expect(estimateLine(180, 0)?.text).toBe('~3h');
    expect(estimateLine(null, 90)?.text).toBe('1h 30m');
    expect(estimateLine(180, 90)).toEqual({
      text: '1h 30m / 3h',
      title: '1h 30m logged of 3h estimated',
      over: false,
    });
    expect(estimateLine(60, 90)).toEqual({
      text: '1h 30m / 1h',
      title: '1h 30m logged, 30m over the 1h estimate',
      over: true,
    });
    expect(estimateShare(180, 90)).toBe(50);
    expect(estimateShare(60, 90)).toBe(100);
    expect(estimateShare(null, 90)).toBeNull();
  });
});

describe('an issue’s estimate', () => {
  test('is set, listed with the time logged, changed and cleared; nonsense refused', async () => {
    const me = await createActor('Estimator');
    const workspace = await createWorkspace(me);
    const board = await createProject(me, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;

    const filed = await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: me,
      payload: { title: 'Rebuild the menu', estimateMinutes: 180 },
    });
    expect(filed.statusCode).toBe(201);
    const issue = filed.json().issue as { id: string; estimateMinutes: number | null };
    expect(issue.estimateMinutes).toBe(180);

    await request(`${ws}/issues/${issue.id}/time`, {
      method: 'POST',
      actor: me,
      payload: { minutes: 45, spentOn: '2026-12-01' },
    });
    await request(`${ws}/issues/${issue.id}/time`, {
      method: 'POST',
      actor: me,
      payload: { minutes: 30, spentOn: '2026-12-01' },
    });
    const listed = (await request(`${ws}/projects/${board.id}/issues`, { actor: me })).json()
      .issues as { id: string; estimateMinutes: number | null; loggedMinutes: number }[];
    expect(listed.find((row) => row.id === issue.id)).toMatchObject({
      estimateMinutes: 180,
      loggedMinutes: 75,
    });

    const patch = (estimateMinutes: unknown) =>
      request(`${ws}/issues/${issue.id}`, {
        method: 'PATCH',
        actor: me,
        payload: { estimateMinutes },
      });
    expect((await patch(2400)).json().issue.estimateMinutes).toBe(2400);
    for (const bad of [0, -5, 30_001, 1.5, '3h']) {
      expect((await patch(bad)).statusCode).toBe(400);
    }
    expect((await patch(null)).json().issue.estimateMinutes).toBeNull();
    const fetched = await request(`${ws}/issues/${issue.id}`, { actor: me });
    expect(fetched.json().issue.estimateMinutes).toBeNull();
  });

  test('an issue with no time logged lists none', async () => {
    const me = await createActor('Quiet');
    const workspace = await createWorkspace(me);
    const board = await createProject(me, workspace.id, 'Ops');
    const ws = `/workspaces/${workspace.id}`;
    await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: me,
      payload: { title: 'Nothing yet' },
    });
    const [row] = (await request(`${ws}/projects/${board.id}/issues`, { actor: me })).json()
      .issues as { estimateMinutes: number | null; loggedMinutes: number }[];
    expect(row).toMatchObject({ estimateMinutes: null, loggedMinutes: 0 });
  });
});
