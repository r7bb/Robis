import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { timeBlocks } from '@robis/database';
import { TIME_BLOCKS_PER_WEEK_MAX, weekStartUtc } from '@robis/shared';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Plan my week: time blocks on issues. Done when: a block is made, moved
 * and removed by its owner alone, and nobody else (an admin included)
 * reads or touches it; blocks are on quarter hours, in order, twelve hours
 * at most, never overlap, and a week holds a most; leaving, being removed,
 * deleting the issue and deleting the account take them; the account copy
 * holds them; the calendar feed carries them only once asked to.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** 09:00 UTC on next week's Monday: inside the feed's months, on a quarter hour. */
const NINE = weekStartUtc(Date.now()) + 7 * DAY + 9 * HOUR;
const iso = (at: number) => new Date(at).toISOString();

async function setUp() {
  const ada = await createActor('Ada');
  const workspace = await createWorkspace(ada);
  const ben = await createActor('Ben');
  await addMember(ada, workspace.id, ben, 'MEMBER');
  const project = await createProject(ada, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/projects/${project.id}/issues`, {
    method: 'POST',
    actor: ada,
    payload: { title: 'Ship the banner', assigneeId: ben.id },
  });
  expect(made.statusCode).toBe(201);
  const issue = made.json().issue as { id: string; number: number };
  const plan = (actor: Actor, start: number, end: number, issueId = issue.id) =>
    request(`${ws}/time-blocks`, {
      method: 'POST',
      actor,
      payload: { issueId, startsAt: iso(start), endsAt: iso(end) },
    });
  const move = (actor: Actor, blockId: string, start: number, end: number) =>
    request(`${ws}/time-blocks/${blockId}`, {
      method: 'PATCH',
      actor,
      payload: { startsAt: iso(start), endsAt: iso(end) },
    });
  const list = (actor: Actor, from = NINE - 9 * HOUR, to = NINE + 6 * DAY) =>
    request(`${ws}/time-blocks?from=${iso(from)}&to=${iso(to)}`, { actor });
  return { ada, ben, workspace, project, ws, issue, plan, move, list };
}

async function blocksOf(userId: string) {
  const { db } = await getHarness();
  return db.select().from(timeBlocks).where(eq(timeBlocks.userId, userId));
}

describe('a block of time on an issue', () => {
  test('planned, listed, moved and removed by its owner, with the issue’s key and title', async () => {
    const { ben, project, issue, plan, move, list, ws } = await setUp();
    const made = await plan(ben, NINE, NINE + 90 * MIN);
    expect(made.statusCode).toBe(201);
    const block = made.json().block;
    expect(block).toMatchObject({
      issueId: issue.id,
      issueKey: `${project.key}-${issue.number}`,
      issueTitle: 'Ship the banner',
      issueStatus: 'TODO',
      startsAt: iso(NINE),
      endsAt: iso(NINE + 90 * MIN),
    });
    expect((await list(ben)).json().blocks.map((b: { id: string }) => b.id)).toEqual([block.id]);

    const moved = await move(ben, block.id, NINE + DAY, NINE + DAY + 2 * HOUR);
    expect(moved.statusCode).toBe(200);
    expect(moved.json().block.startsAt).toBe(iso(NINE + DAY));

    const gone = await request(`${ws}/time-blocks/${block.id}`, { method: 'DELETE', actor: ben });
    expect(gone.statusCode).toBe(204);
    expect((await list(ben)).json().blocks).toEqual([]);
  });

  test('nobody else sees or touches it, not even an admin', async () => {
    const { ada, ben, plan, move, list, ws } = await setUp();
    const block = (await plan(ben, NINE, NINE + HOUR)).json().block as { id: string };
    expect((await list(ada)).json().blocks).toEqual([]);
    expect((await move(ada, block.id, NINE + HOUR, NINE + 2 * HOUR)).statusCode).toBe(404);
    const removed = await request(`${ws}/time-blocks/${block.id}`, {
      method: 'DELETE',
      actor: ada,
    });
    expect(removed.statusCode).toBe(404);
    expect(await blocksOf(ben.id)).toHaveLength(1);
  });

  test('another workspace’s issue, or a block id that is not one, is not found', async () => {
    const { ben, plan, move, ws } = await setUp();
    const other = await createWorkspace(ben, 'Elsewhere');
    const elsewhere = await createProject(ben, other.id, 'Away');
    const theirs = (
      await request(`/workspaces/${other.id}/projects/${elsewhere.id}/issues`, {
        method: 'POST',
        actor: ben,
        payload: { title: 'Not here' },
      })
    ).json().issue as { id: string };
    expect((await plan(ben, NINE, NINE + HOUR, theirs.id)).statusCode).toBe(404);
    expect((await plan(ben, NINE, NINE + HOUR, 'not-a-uuid')).statusCode).toBe(404);
    expect((await move(ben, 'not-a-uuid', NINE, NINE + HOUR)).statusCode).toBe(404);
    const missing = await request(`${ws}/time-blocks/${crypto.randomUUID()}`, {
      method: 'DELETE',
      actor: ben,
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('what a block may be', () => {
  test('on quarter hours, ending after it starts, twelve hours at most', async () => {
    const { ben, plan } = await setUp();
    const refused = async (start: number, end: number) => {
      const answer = await plan(ben, start, end);
      expect(answer.statusCode).toBe(400);
      return answer.json().error as string;
    };
    expect(await refused(NINE + 5 * MIN, NINE + HOUR)).toBe('step');
    expect(await refused(NINE, NINE)).toBe('order');
    expect(await refused(NINE + HOUR, NINE)).toBe('order');
    expect(await refused(NINE, NINE + 12 * HOUR + 15 * MIN)).toBe('too_long');
    expect((await plan(ben, NINE, NINE + 12 * HOUR)).statusCode).toBe(201);
  });

  test('two never overlap; one ending as the next starts is fine', async () => {
    const { ben, plan, move } = await setUp();
    const first = (await plan(ben, NINE, NINE + HOUR)).json().block as { id: string };
    const overlap = await plan(ben, NINE + 30 * MIN, NINE + 90 * MIN);
    expect(overlap.statusCode).toBe(409);
    expect(overlap.json().error).toBe('overlap');
    const next = await plan(ben, NINE + HOUR, NINE + 2 * HOUR);
    expect(next.statusCode).toBe(201);
    const second = next.json().block as { id: string };
    expect((await move(ben, second.id, NINE + 45 * MIN, NINE + 2 * HOUR)).json().error).toBe(
      'overlap',
    );
    // A block moved within its own time does not count against itself.
    expect((await move(ben, first.id, NINE + 15 * MIN, NINE + HOUR)).statusCode).toBe(200);
  });

  test('another person’s blocks at the same time are no overlap', async () => {
    const { ada, ben, plan } = await setUp();
    expect((await plan(ben, NINE, NINE + HOUR)).statusCode).toBe(201);
    expect((await plan(ada, NINE, NINE + HOUR)).statusCode).toBe(201);
  });

  test('a week holds a most, counted from Monday; the next week is free', async () => {
    const { ben, workspace, issue, plan } = await setUp();
    const { db } = await getHarness();
    const monday = weekStartUtc(NINE);
    await db.insert(timeBlocks).values(
      Array.from({ length: TIME_BLOCKS_PER_WEEK_MAX }, (_, index) => ({
        workspaceId: workspace.id,
        userId: ben.id,
        issueId: issue.id,
        startsAt: new Date(monday + index * 15 * MIN),
        endsAt: new Date(monday + (index + 1) * 15 * MIN),
      })),
    );
    const full = await plan(ben, monday + 3 * DAY, monday + 3 * DAY + HOUR);
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('week_full');
    expect((await plan(ben, monday + 7 * DAY, monday + 7 * DAY + HOUR)).statusCode).toBe(201);
  });

  test('the database refuses a block in the wrong order or over twelve hours', async () => {
    const { ben, workspace, issue } = await setUp();
    const { db } = await getHarness();
    const row = (end: number) => ({
      workspaceId: workspace.id,
      userId: ben.id,
      issueId: issue.id,
      startsAt: new Date(NINE),
      endsAt: new Date(end),
    });
    // A query is only a thenable: made a promise, so `rejects` can wait on it.
    const insert = (end: number) => Promise.resolve(db.insert(timeBlocks).values(row(end)));
    await expect(insert(NINE)).rejects.toThrow();
    await expect(insert(NINE + 13 * HOUR)).rejects.toThrow();
  });

  test('one read covers nine days at most, and ends after it starts', async () => {
    const { ben, list } = await setUp();
    expect((await list(ben, NINE, NINE + 10 * DAY)).json().error).toBe('range_too_long');
    expect((await list(ben, NINE, NINE)).json().error).toBe('bad_range');
    expect((await list(ben, NINE, NINE + 9 * DAY)).statusCode).toBe(200);
  });
});

describe('when blocks go', () => {
  test('leaving the workspace takes your plan there', async () => {
    const { ben, plan, ws } = await setUp();
    await plan(ben, NINE, NINE + HOUR);
    const left = await request(`${ws}/members/me`, { method: 'DELETE', actor: ben });
    expect(left.statusCode).toBe(204);
    expect(await blocksOf(ben.id)).toEqual([]);
  });

  test('being removed from the workspace takes it too', async () => {
    const { ada, ben, plan, ws } = await setUp();
    await plan(ben, NINE, NINE + HOUR);
    const removed = await request(`${ws}/members/${ben.id}`, { method: 'DELETE', actor: ada });
    expect(removed.statusCode).toBe(204);
    expect(await blocksOf(ben.id)).toEqual([]);
  });

  test('deleting the issue takes its blocks', async () => {
    const { ada, ben, issue, plan, ws } = await setUp();
    await plan(ben, NINE, NINE + HOUR);
    const deleted = await request(`${ws}/issues/${issue.id}`, { method: 'DELETE', actor: ada });
    expect(deleted.statusCode).toBe(204);
    expect(await blocksOf(ben.id)).toEqual([]);
  });

  test('the copy of your account holds your blocks, and deleting the account erases them', async () => {
    const { ben, project, issue, plan, workspace } = await setUp();
    await plan(ben, NINE, NINE + HOUR);
    const copy = await request('/me/export', {
      method: 'POST',
      actor: ben,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().timeBlocks).toEqual([
      {
        workspace: workspace.name,
        issue: `${project.key}-${issue.number}`,
        startsAt: iso(NINE),
        endsAt: iso(NINE + HOUR),
        createdAt: expect.any(String),
      },
    ]);
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    expect(await blocksOf(ben.id)).toEqual([]);
  });
});

describe('in the calendar feed', () => {
  const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+\/api/, '');

  test('off until turned on; then each of yours at its time, and nobody else’s', async () => {
    const { ada, ben, project, issue, plan } = await setUp();
    await plan(ben, NINE, NINE + 90 * MIN);
    await plan(ada, NINE + 3 * HOUR, NINE + 4 * HOUR);
    const made = await request('/me/calendar-feed', { method: 'POST', actor: ben });
    expect(made.json().feed.plannedTime).toBe(false);
    const url = made.json().url as string;
    const key = `${project.key}-${issue.number}`;

    expect((await request(pathOf(url))).body).not.toContain(`SUMMARY:${key}`);

    const on = await request('/me/calendar-feed', {
      method: 'PATCH',
      actor: ben,
      payload: { plannedTime: true },
    });
    expect(on.statusCode).toBe(200);
    expect(on.json().feed).toMatchObject({ plannedTime: true, dueIssues: false });

    const body = (await request(pathOf(url))).body.replace(/\r\n /g, '');
    expect(body).toContain(`SUMMARY:${key} Ship the banner`);
    expect(body).toContain('X-WR-CALNAME:Robis meetings and planned time');
    const stamp = (at: number) => `${iso(at).slice(0, 19).replace(/[-:]/g, '')}Z`;
    expect(body).toContain(`DTSTART:${stamp(NINE)}`);
    expect(body).not.toContain(`DTSTART:${stamp(NINE + 3 * HOUR)}`);
  });

  test('a change says what to change', async () => {
    const { ben } = await setUp();
    await request('/me/calendar-feed', { method: 'POST', actor: ben });
    const empty = await request('/me/calendar-feed', { method: 'PATCH', actor: ben, payload: {} });
    expect(empty.statusCode).toBe(400);
  });
});
