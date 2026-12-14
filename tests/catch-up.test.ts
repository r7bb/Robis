import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { eq } from 'drizzle-orm';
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
 * Catch me up: across your workspaces, what others changed since you last
 * looked. Issues filed, moved or closed; comments on issues you watch or
 * are assigned; and the rooms with messages waiting. Never your own doing,
 * never a workspace you are not in, and never more than a week back.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;
const anHourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();

type Body = {
  since: string;
  issues: { id: string; key: string; change: string; status: string; actorName: string | null }[];
  comments: { issueId: string; count: number; commentId: string; actorName: string | null }[];
  rooms: {
    channelId: string;
    name: string;
    unread: number;
    workspaceId: string;
    workspaceName: string;
  }[];
};

async function catchUp(actor: Actor, since = anHourAgo()) {
  const response = await request(`/workspaces/catch-up?since=${encodeURIComponent(since)}`, {
    actor,
  });
  expect(response.statusCode).toBe(200);
  return response.json() as Body;
}

/** Me and Mia in one workspace with one board. */
async function team() {
  const me = await createActor('Me');
  const mia = await createActor('Mia');
  const workspace = await createWorkspace(me);
  await addMember(me, workspace.id, mia, 'MEMBER');
  const project = await createProject(me, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  return { me, mia, workspace, project, ws };
}

async function file(actor: Actor, ws: string, projectId: string, fields: Record<string, unknown>) {
  const response = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: fields,
  });
  expect(response.statusCode).toBe(201);
  return response.json().issue as { id: string };
}

async function move(actor: Actor, ws: string, issueId: string, status: string) {
  const response = await request(`${ws}/issues/${issueId}`, {
    method: 'PATCH',
    actor,
    payload: { status },
  });
  expect(response.statusCode).toBe(200);
}

async function comment(actor: Actor, ws: string, issueId: string, body: string) {
  const response = await request(`${ws}/issues/${issueId}/comments`, {
    method: 'POST',
    actor,
    payload: { body },
  });
  expect(response.statusCode).toBe(201);
  return response.json().comment as { id: string };
}

/** Make an issue look as if it was filed days ago. */
async function backdate(issueId: string, days: number) {
  const { db } = await getHarness();
  const then = new Date(Date.now() - days * DAY_MS);
  await db.update(issues).set({ createdAt: then, updatedAt: then }).where(eq(issues.id, issueId));
}

describe('catching up on issues', () => {
  test('lists what others filed, moved and closed, newest first; never your own', async () => {
    const { me, mia, project, ws } = await team();
    const filed = await file(mia, ws, project.id, { title: 'New from Mia' });
    const moved = await file(me, ws, project.id, { title: 'Mine, moved by Mia' });
    await backdate(moved.id, 3);
    await move(mia, ws, moved.id, 'IN_REVIEW');
    const closed = await file(me, ws, project.id, { title: 'Mine, closed by Mia' });
    await backdate(closed.id, 3);
    await move(mia, ws, closed.id, 'DONE');
    await file(me, ws, project.id, { title: 'Mine, untouched' });

    const body = await catchUp(me);
    expect(body.issues.map((issue) => [issue.id, issue.change, issue.status])).toEqual([
      [closed.id, 'closed', 'DONE'],
      [moved.id, 'moved', 'IN_REVIEW'],
      [filed.id, 'created', 'TODO'],
    ]);
    expect(body.issues[0]).toMatchObject({
      actorName: 'Mia',
      key: expect.stringMatching(/^[A-Z]+-\d+$/),
    });
  });

  test('a move of your own is not news, even on an issue someone else filed', async () => {
    const { me, mia, project, ws } = await team();
    const theirs = await file(mia, ws, project.id, { title: 'Theirs' });
    await backdate(theirs.id, 3);
    await move(me, ws, theirs.id, 'IN_PROGRESS');

    expect((await catchUp(me)).issues).toEqual([]);
  });

  test('only from the moment given, and never more than a week back', async () => {
    const { me, mia, project, ws } = await team();
    const old = await file(mia, ws, project.id, { title: 'Ten days ago' });
    await backdate(old.id, 10);
    const recent = await file(mia, ws, project.id, { title: 'Two days ago' });
    await backdate(recent.id, 2);

    expect((await catchUp(me)).issues).toEqual([]);
    const yearAgo = new Date(Date.now() - 365 * DAY_MS).toISOString();
    const body = await catchUp(me, yearAgo);
    expect(body.issues.map((issue) => issue.id)).toEqual([recent.id]);
    expect(Date.now() - new Date(body.since).getTime()).toBeLessThanOrEqual(7 * DAY_MS + 60_000);
  });

  test('another workspace is not seen', async () => {
    const { me, project, ws } = await team();
    const stranger = await createActor('Stranger');
    await file(me, ws, project.id, { title: 'Ours' });

    const body = await catchUp(stranger);
    expect(body).toMatchObject({ issues: [], comments: [], rooms: [] });
  });
});

describe('catching up on comments', () => {
  test('counts others’ comments on issues you watch or are assigned, and names the newest', async () => {
    const { me, mia, project, ws } = await team();
    const assigned = await file(mia, ws, project.id, { title: 'Yours', assigneeId: me.id });
    const watched = await file(mia, ws, project.id, { title: 'Watched' });
    await request(`${ws}/issues/${watched.id}/watch`, { method: 'PUT', actor: me });
    const elsewhere = await file(mia, ws, project.id, { title: 'Not yours' });

    await comment(mia, ws, assigned.id, 'First');
    const newest = await comment(mia, ws, assigned.id, 'Second');
    await comment(me, ws, assigned.id, 'My own');
    await comment(mia, ws, watched.id, 'On the watched one');
    await comment(mia, ws, elsewhere.id, 'Somewhere else');

    const { comments } = await catchUp(me);
    expect(comments.map((c) => [c.issueId, c.count])).toEqual([
      [watched.id, 1],
      [assigned.id, 2],
    ]);
    expect(comments[1]).toMatchObject({ commentId: newest.id, actorName: 'Mia' });
  });
});

describe('catching up on chat', () => {
  test('lists rooms with messages waiting, by name, and leaves muted and read rooms out', async () => {
    const { me, mia, workspace, ws } = await team();
    const room = async (name: string) =>
      (await request(`${ws}/channels`, { method: 'POST', actor: me, payload: { name } })).json()
        .channel.id as string;
    const say = (channelId: string, body: string) =>
      request(`${ws}/channels/${channelId}/messages`, {
        method: 'POST',
        actor: mia,
        payload: { body },
      });
    const busy = await room('busy');
    const muted = await room('muted');
    const quiet = await room('quiet');
    await say(busy, 'One');
    await say(busy, 'Two');
    await say(muted, 'Shh');
    await request(`${ws}/channels/${muted}/mute`, { method: 'PUT', actor: me });

    const { rooms } = await catchUp(me);
    expect(rooms).toEqual([
      {
        channelId: busy,
        name: 'busy',
        unread: 2,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
      },
    ]);
    expect(rooms.some((r) => r.channelId === quiet)).toBe(false);
  });
});

describe('asking', () => {
  test('needs a moment that is a date', async () => {
    const { me } = await team();
    const response = await request('/workspaces/catch-up?since=yesterday', { actor: me });
    expect(response.statusCode).toBe(400);
  });

  test('needs you signed in', async () => {
    const response = await request(`/workspaces/catch-up?since=${encodeURIComponent(anHourAgo())}`);
    expect(response.statusCode).toBe(401);
  });
});
