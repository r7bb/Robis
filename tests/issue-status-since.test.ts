import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { stuckMark, timeInStatus } from '@robis/web/lib/time-in-status.ts';
import { inArray } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Time in status: how long an issue has been where it is, from its last
 * move in the audit trail, or from when it was filed if it never moved.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const issue = (
    await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Receipts print twice' },
    })
  ).json().issue as { id: string; createdAt: string };
  const read = async () =>
    (await request(`${ws}/issues/${issue.id}`, { actor: owner })).json().issue as {
      statusSince: string;
      createdAt: string;
      statusTimes: { status: string; ms: number }[];
    };
  const change = (payload: Record<string, unknown>) =>
    request(`${ws}/issues/${issue.id}`, { method: 'PATCH', actor: owner, payload });
  return { issue, read, change };
}

describe('how long an issue has been in its status', () => {
  test('never moved: since it was filed', async () => {
    const { read } = await setUp();
    const issue = await read();
    expect(issue.statusSince).toBe(issue.createdAt);
  });

  test('moved: since its last move, and a title change does not count', async () => {
    const { read, change } = await setUp();
    await Bun.sleep(5);
    expect((await change({ status: 'IN_PROGRESS' })).statusCode).toBe(200);
    const moved = await read();
    expect(Date.parse(moved.statusSince)).toBeGreaterThan(Date.parse(moved.createdAt));
    await Bun.sleep(5);
    await change({ title: 'Receipts print twice on Safari' });
    expect((await read()).statusSince).toBe(moved.statusSince);
    await Bun.sleep(5);
    await change({ status: 'IN_REVIEW' });
    expect(Date.parse((await read()).statusSince)).toBeGreaterThan(Date.parse(moved.statusSince));
  });
});

describe('time in each status before the last move', () => {
  test('never moved: none counted', async () => {
    const { read } = await setUp();
    expect((await read()).statusTimes).toEqual([]);
  });

  test('each status it left, added up when it comes back', async () => {
    const { read, change } = await setUp();
    await Bun.sleep(5);
    await change({ status: 'IN_PROGRESS' });
    await Bun.sleep(5);
    await change({ status: 'TODO' });
    await Bun.sleep(5);
    await change({ status: 'IN_PROGRESS' });
    const { statusTimes, statusSince, createdAt } = await read();
    expect(statusTimes.map((time) => time.status)).toEqual(['TODO', 'IN_PROGRESS']);
    expect(statusTimes.every((time) => time.ms > 0)).toBe(true);
    const total = statusTimes.reduce((sum, time) => sum + time.ms, 0);
    expect(total).toBe(Date.parse(statusSince) - Date.parse(createdAt));
  });
});

describe('how it reads', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;

  test('short spans in plain words', () => {
    expect(timeInStatus(ago(10 * 60_000), now)).toBe('less than an hour');
    expect(timeInStatus(ago(HOUR), now)).toBe('1 hour');
    expect(timeInStatus(ago(5 * HOUR), now)).toBe('5 hours');
  });

  test('days, then weeks, then months', () => {
    expect(timeInStatus(ago(DAY), now)).toBe('1 day');
    expect(timeInStatus(ago(3 * DAY), now)).toBe('3 days');
    expect(timeInStatus(ago(15 * DAY), now)).toBe('2 weeks');
    expect(timeInStatus(ago(70 * DAY), now)).toBe('2 months');
  });

  test('a clock a little ahead never reads as a negative span', () => {
    expect(timeInStatus(new Date(now.getTime() + 30_000), now)).toBe('less than an hour');
  });
});

describe('on the board', () => {
  test('each card in the list says since when it has been in its status', async () => {
    const owner = await createActor('Lister');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);
    const ws = `/workspaces/${workspace.id}`;
    const filed = (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Card that moves' },
      })
    ).json().issue as { id: string };
    await Bun.sleep(5);
    await request(`${ws}/issues/${filed.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'IN_PROGRESS' },
    });

    const listed = (await request(`${ws}/projects/${project.id}/issues`, { actor: owner })).json()
      .issues as { id: string; statusSince: string; createdAt: string }[];
    const read = (await request(`${ws}/issues/${filed.id}`, { actor: owner })).json().issue as {
      statusSince: string;
    };
    expect(listed[0]!.statusSince).toBe(read.statusSince);
    expect(Date.parse(listed[0]!.statusSince)).toBeGreaterThan(Date.parse(listed[0]!.createdAt));
  });
});

describe('the stuck mark on a card', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

  test('shows after a week in progress or in review', () => {
    expect(stuckMark('IN_PROGRESS', daysAgo(9), now)).toEqual({
      text: '9d here',
      title: 'In progress for 9 days',
    });
    expect(stuckMark('IN_REVIEW', daysAgo(15), now)?.title).toBe('In review for 2 weeks');
  });

  test('says nothing inside a week, elsewhere on the board, or without a date', () => {
    expect(stuckMark('IN_PROGRESS', daysAgo(6), now)).toBeNull();
    expect(stuckMark('TODO', daysAgo(40), now)).toBeNull();
    expect(stuckMark('DONE', daysAgo(40), now)).toBeNull();
    expect(stuckMark('IN_REVIEW', undefined, now)).toBeNull();
    expect(stuckMark('IN_REVIEW', null, now)).toBeNull();
  });
});

describe('the board’s stuck filter', () => {
  test('lists only work a week or more in progress or in review', async () => {
    const owner = await createActor('Filterer');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id);
    const ws = `/workspaces/${workspace.id}`;
    const file = async (title: string, status: string) =>
      (
        await request(`${ws}/projects/${project.id}/issues`, {
          method: 'POST',
          actor: owner,
          payload: { title, status },
        })
      ).json().issue as { id: string };
    const stalled = await file('Stalled in progress', 'IN_PROGRESS');
    const queued = await file('Waiting in todo', 'TODO');
    await file('Just started', 'IN_PROGRESS');

    // Filed ten days ago and never moved since.
    const { ownerDb } = await getHarness();
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
    await ownerDb
      .update(issues)
      .set({ createdAt: tenDaysAgo })
      .where(inArray(issues.id, [stalled.id, queued.id]));

    const listed = (
      await request(`${ws}/projects/${project.id}/issues?stuck=yes`, { actor: owner })
    ).json().issues as { title: string }[];
    expect(listed.map((i) => i.title)).toEqual(['Stalled in progress']);
  });
});
