import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issues } from '@robis/database';
import { and, eq, sql } from 'drizzle-orm';
import {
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
 * Break it down (Insights): open work, finished work and cycle time by
 * label, priority, person or board. Done when: an issue with two labels
 * counts under each; the issues with no label, no priority or nobody
 * assigned are their own row; finished work keeps to the period by its
 * last move to done; another workspace's issues are never counted and a
 * stranger gets 404; and a guest may read it, as every other insight.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY = 86_400_000;

type Row = {
  bucket: 'item' | 'none' | 'other';
  key: string | null;
  name: string | null;
  issues: number;
  value: number | null;
};
type Breakdown = {
  measure: string;
  slice: string;
  weeks: number;
  minSample: number;
  total: number;
  otherSlices: number;
  rows: Row[];
};

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Web App');
  const ws = `/workspaces/${workspace.id}`;
  return { owner, workspace, project, ws };
}

async function file(actor: Actor, ws: string, projectId: string, payload: object = {}) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title: 'A piece of work', ...payload },
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue.id as string;
}

async function label(actor: Actor, ws: string, name: string) {
  const made = await request(`${ws}/labels`, {
    method: 'POST',
    actor,
    payload: { name, colour: 'rose' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().label.id as string;
}

async function tag(actor: Actor, ws: string, issueId: string, labelIds: string[]) {
  const put = await request(`${ws}/issues/${issueId}/labels`, {
    method: 'PUT',
    actor,
    payload: { labelIds },
  });
  expect(put.statusCode).toBe(200);
}

async function moveTo(actor: Actor, ws: string, issueId: string, status: string) {
  const moved = await request(`${ws}/issues/${issueId}`, {
    method: 'PATCH',
    actor,
    payload: { status },
  });
  expect(moved.statusCode).toBe(200);
}

/** Every status move of the issue, and its finish, moved `daysAgo` into the past. */
async function finishedDaysAgo(issueId: string, daysAgo: number) {
  const { ownerDb } = await getHarness();
  const at = new Date(Date.now() - daysAgo * DAY);
  await ownerDb.transaction(async (tx) => {
    await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
    await tx
      .update(auditEvents)
      .set({ createdAt: at })
      .where(
        and(eq(auditEvents.entityId, issueId), eq(auditEvents.eventType, 'issue.status_changed')),
      );
    await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
  });
  await ownerDb
    .update(issues)
    .set({ createdAt: new Date(at.getTime() - DAY), completedAt: at })
    .where(eq(issues.id, issueId));
}

function ask(actor: Actor | undefined, ws: string, query: Record<string, string>) {
  const search = new URLSearchParams({ period: '4w', ...query });
  return request(`${ws}/insights/breakdown?${search}`, actor ? { actor } : {});
}

async function breakdown(actor: Actor, ws: string, query: Record<string, string>) {
  const reply = await ask(actor, ws, query);
  expect(reply.statusCode).toBe(200);
  return reply.json() as Breakdown;
}

const shape = (rows: Row[]) => rows.map((row) => [row.bucket, row.name ?? row.key, row.value]);

describe('open work', () => {
  test('by label: an issue with two labels counts under each, the unlabelled their own row', async () => {
    const { owner, project, ws } = await setUp();
    const bug = await label(owner, ws, 'Bug');
    const design = await label(owner, ws, 'Design');
    await label(owner, ws, 'Unused');
    const both = await file(owner, ws, project.id);
    await tag(owner, ws, both, [bug, design]);
    await tag(owner, ws, await file(owner, ws, project.id), [bug]);
    await file(owner, ws, project.id);
    await file(owner, ws, project.id);
    // Closed work is not open.
    const shut = await file(owner, ws, project.id);
    await tag(owner, ws, shut, [design]);
    await moveTo(owner, ws, shut, 'CANCELED');

    const result = await breakdown(owner, ws, { measure: 'open', slice: 'label' });
    expect(result.total).toBe(4);
    expect(shape(result.rows)).toEqual([
      ['item', 'Bug', 2],
      ['none', null, 2],
      ['item', 'Design', 1],
    ]);
    expect(result.rows[0]!.key).toBe(bug);
    expect(result.otherSlices).toBe(0);
  });

  test('by person: names resolved, the unassigned their own row', async () => {
    const { owner, workspace, project, ws } = await setUp();
    const bo = await createActor('Bo');
    await addMember(owner, workspace.id, bo, 'MEMBER');
    await file(owner, ws, project.id, { assigneeId: bo.id });
    await file(owner, ws, project.id, { assigneeId: bo.id });
    await file(owner, ws, project.id, { assigneeId: owner.id });
    await file(owner, ws, project.id);

    const result = await breakdown(owner, ws, { measure: 'open', slice: 'assignee' });
    expect(result.rows).toEqual([
      { bucket: 'item', key: bo.id, name: 'Bo', issues: 2, value: 2 },
      { bucket: 'item', key: owner.id, name: 'Owner', issues: 1, value: 1 },
      { bucket: 'none', key: null, name: null, issues: 1, value: 1 },
    ]);
  });

  test('by priority and by board', async () => {
    const { owner, workspace, project, ws } = await setUp();
    const api = await createProject(owner, workspace.id, 'Platform API');
    await file(owner, ws, project.id, { priority: 'URGENT' });
    await file(owner, ws, project.id);
    await file(owner, ws, api.id);

    const byPriority = await breakdown(owner, ws, { measure: 'open', slice: 'priority' });
    expect(shape(byPriority.rows)).toEqual([
      ['none', null, 2],
      ['item', 'URGENT', 1],
    ]);
    const byBoard = await breakdown(owner, ws, { measure: 'open', slice: 'board' });
    expect(shape(byBoard.rows)).toEqual([
      ['item', 'Web App', 2],
      ['item', 'Platform API', 1],
    ]);
    // One board only.
    const one = await breakdown(owner, ws, {
      measure: 'open',
      slice: 'board',
      projectId: api.id,
    });
    expect(shape(one.rows)).toEqual([['item', 'Platform API', 1]]);
  });
});

describe('finished work', () => {
  test('keeps to the period by its last move to done', async () => {
    const { owner, project, ws } = await setUp();
    const bug = await label(owner, ws, 'Bug');
    const recent = await file(owner, ws, project.id);
    await tag(owner, ws, recent, [bug]);
    await moveTo(owner, ws, recent, 'DONE');
    await finishedDaysAgo(recent, 3);
    const older = await file(owner, ws, project.id);
    await tag(owner, ws, older, [bug]);
    await moveTo(owner, ws, older, 'DONE');
    await finishedDaysAgo(older, 20);
    // Still open: not finished.
    await tag(owner, ws, await file(owner, ws, project.id), [bug]);

    const twoWeeks = await breakdown(owner, ws, { measure: 'done', slice: 'label', period: '2w' });
    expect(twoWeeks.weeks).toBe(2);
    expect(shape(twoWeeks.rows)).toEqual([['item', 'Bug', 1]]);
    const fourWeeks = await breakdown(owner, ws, { measure: 'done', slice: 'label', period: '4w' });
    expect(shape(fourWeeks.rows)).toEqual([['item', 'Bug', 2]]);
  });

  test('cycle time counts the timed issues and, below the minimum sample, gives no median', async () => {
    const { owner, project, ws } = await setUp();
    const timed = await file(owner, ws, project.id);
    await moveTo(owner, ws, timed, 'IN_PROGRESS');
    await moveTo(owner, ws, timed, 'DONE');
    // Straight to done: finished, never timed.
    const untimed = await file(owner, ws, project.id);
    await moveTo(owner, ws, untimed, 'DONE');

    const result = await breakdown(owner, ws, { measure: 'cycle', slice: 'board' });
    expect(result.minSample).toBe(10);
    expect(result.total).toBe(1);
    expect(result.rows).toEqual([
      { bucket: 'item', key: project.id, name: 'Web App', issues: 1, value: null },
    ]);
    const done = await breakdown(owner, ws, { measure: 'done', slice: 'board' });
    expect(done.total).toBe(2);
  });
});

describe('who may see it', () => {
  test("another workspace's issues are never counted, nor its board asked for", async () => {
    const owner = await createActor('Owner');
    const mine = await createWorkspace(owner, 'Mine');
    await createProject(owner, mine.id, 'Web App');
    const theirs = await createWorkspace(owner, 'Theirs');
    const theirBoard = await createProject(owner, theirs.id, 'Their App');
    const theirWs = `/workspaces/${theirs.id}`;
    const theirLabel = await label(owner, theirWs, 'Theirs');
    await tag(owner, theirWs, await file(owner, theirWs, theirBoard.id), [theirLabel]);
    const finished = await file(owner, theirWs, theirBoard.id);
    await moveTo(owner, theirWs, finished, 'DONE');

    const ws = `/workspaces/${mine.id}`;
    for (const measure of ['open', 'done']) {
      for (const slice of ['label', 'board']) {
        const result = await breakdown(owner, ws, { measure, slice });
        expect(result.total).toBe(0);
        expect(result.rows).toEqual([]);
      }
    }
    const asked = await breakdown(owner, ws, {
      measure: 'open',
      slice: 'board',
      projectId: theirBoard.id,
    });
    expect(asked.rows).toEqual([]);
  });

  test('a guest may, a stranger gets 404, nobody signed out gets in, and a bad ask is refused', async () => {
    const { owner, workspace, ws } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const stranger = await createActor('Stranger');
    const query = { measure: 'open', slice: 'label' };

    expect((await ask(guest, ws, query)).statusCode).toBe(200);
    expect((await ask(stranger, ws, query)).statusCode).toBe(404);
    expect((await ask(undefined, ws, query)).statusCode).toBe(401);
    expect((await ask(owner, ws, { measure: 'everything', slice: 'label' })).statusCode).toBe(400);
    expect((await ask(owner, ws, { ...query, period: '1y' })).statusCode).toBe(400);
  });
});
