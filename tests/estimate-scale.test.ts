import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { and, eq } from 'drizzle-orm';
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
 * A board's estimate scale: time by default; whoever may change the board
 * sets points or sizes, and every issue keeps its minutes and its points
 * through a switch or a move to another board. Points are one of 1, 2, 3,
 * 5, 8 or 13, refused with a 400 otherwise on any board; the list filters
 * by the board's own; nobody outside the workspace reaches either.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const settings = (actor: Actor, body: Record<string, unknown>, projectId = project.id) =>
    request(`${ws}/projects/${projectId}`, { method: 'PATCH', actor, payload: body });
  const file = async (title: string, extra: Record<string, unknown> = {}) => {
    const answer = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...extra },
    });
    expect(answer.statusCode).toBe(201);
    return answer.json().issue as {
      id: string;
      estimateMinutes: number | null;
      estimatePoints: number | null;
    };
  };
  const change = (issueId: string, body: Record<string, unknown>, actor: Actor = owner) =>
    request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload: body });
  return { owner, workspace, project, ws, settings, file, change };
}

describe('the board’s scale', () => {
  test('time by default; set to points or sizes, listed, and recorded', async () => {
    const { owner, workspace, project, ws, settings } = await board();
    const shown = (await request(`${ws}/projects/${project.id}`, { actor: owner })).json();
    expect(shown.project.estimateScale).toBe('time');

    const set = await settings(owner, { estimateScale: 'points' });
    expect(set.statusCode).toBe(200);
    expect(set.json().project.estimateScale).toBe('points');
    const listed = (await request(`${ws}/projects`, { actor: owner })).json().projects as {
      id: string;
      estimateScale: string;
    }[];
    expect(listed.find((p) => p.id === project.id)?.estimateScale).toBe('points');

    expect((await settings(owner, { estimateScale: 'sizes' })).json().project.estimateScale).toBe(
      'sizes',
    );

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'project.updated'),
        ),
      );
    expect(events.map((e) => JSON.parse(e.payload).fields)).toContainEqual(['estimateScale']);
  });

  test('only time, points or sizes are taken', async () => {
    const { owner, settings } = await board();
    for (const bad of ['hours', 'POINTS', null, 3]) {
      expect((await settings(owner, { estimateScale: bad })).statusCode).toBe(400);
    }
  });

  test('a guest cannot change it, and nobody outside the workspace reaches it', async () => {
    const { owner, workspace, settings } = await board();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await settings(guest, { estimateScale: 'points' })).statusCode).toBe(403);

    const stranger = await createActor('Stranger');
    await createWorkspace(stranger, 'Elsewhere');
    expect((await settings(stranger, { estimateScale: 'points' })).statusCode).toBe(404);
  });

  test('another workspace’s board is not reached through this one', async () => {
    const { owner, settings } = await board();
    const other = await createActor('Other');
    const theirs = await createWorkspace(other, 'Theirs');
    const theirBoard = await createProject(other, theirs.id, 'Theirs');
    const answer = await settings(owner, { estimateScale: 'points' }, theirBoard.id);
    expect(answer.statusCode).toBe(404);
    const kept = await request(`/workspaces/${theirs.id}/projects/${theirBoard.id}`, {
      actor: other,
    });
    expect(kept.json().project.estimateScale).toBe('time');
  });
});

describe('an issue’s points', () => {
  test('filed, changed and cleared; listed beside the minutes', async () => {
    const { owner, project, ws, settings, file, change } = await board();
    await settings(owner, { estimateScale: 'points' });
    const issue = await file('Rebuild the menu', { estimatePoints: 5 });
    expect(issue.estimatePoints).toBe(5);
    expect(issue.estimateMinutes).toBeNull();

    const changed = await change(issue.id, { estimatePoints: 13 });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().issue.estimatePoints).toBe(13);

    const listed = (await request(`${ws}/projects/${project.id}/issues`, { actor: owner })).json()
      .issues as { id: string; estimatePoints: number | null }[];
    expect(listed.find((row) => row.id === issue.id)?.estimatePoints).toBe(13);

    const cleared = await change(issue.id, { estimatePoints: null });
    expect(cleared.json().issue.estimatePoints).toBeNull();
  });

  test('points not offered are refused with a 400, on any board', async () => {
    const { owner, project, ws, settings, file, change } = await board();
    const issue = await file('Sized up');
    for (const bad of [0, 4, 21, 2.5, '3', 'M']) {
      expect((await change(issue.id, { estimatePoints: bad })).statusCode).toBe(400);
    }
    const filed = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Too big', estimatePoints: 20 },
    });
    expect(filed.statusCode).toBe(400);

    // On a sizes board too: a size is sent as its points.
    await settings(owner, { estimateScale: 'sizes' });
    expect((await change(issue.id, { estimatePoints: 4 })).statusCode).toBe(400);
    expect((await change(issue.id, { estimatePoints: 8 })).json().issue.estimatePoints).toBe(8);
  });

  test('switching the scale keeps both minutes and points', async () => {
    const { owner, ws, settings, file, change } = await board();
    const issue = await file('Both', { estimateMinutes: 180 });
    await settings(owner, { estimateScale: 'points' });
    await change(issue.id, { estimatePoints: 3 });
    await settings(owner, { estimateScale: 'time' });
    const kept = (await request(`${ws}/issues/${issue.id}`, { actor: owner })).json().issue;
    expect(kept).toMatchObject({ estimateMinutes: 180, estimatePoints: 3 });
  });

  test('the list filters by the board’s own scale', async () => {
    const { owner, project, ws, settings, file } = await board();
    await file('Pointed', { estimatePoints: 2 });
    await file('Timed', { estimateMinutes: 60 });
    await file('Neither');
    const base = `${ws}/projects/${project.id}/issues`;
    const titles = async (estimate: string) => {
      const answer = await request(`${base}?estimate=${estimate}`, { actor: owner });
      expect(answer.statusCode).toBe(200);
      return (answer.json().issues as { title: string }[]).map((i) => i.title).sort();
    };
    expect(await titles('set')).toEqual(['Timed']);
    await settings(owner, { estimateScale: 'points' });
    expect(await titles('set')).toEqual(['Pointed']);
    expect(await titles('none')).toEqual(['Neither', 'Timed']);
    expect(await titles('over')).toEqual([]);
  });

  test('a copy keeps its points', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Original', { estimatePoints: 8 });
    const copy = await request(`${ws}/issues/${issue.id}/duplicate`, {
      method: 'POST',
      actor: owner,
    });
    expect(copy.statusCode).toBe(201);
    const made = await request(`${ws}/issues/${copy.json().issue.id}`, { actor: owner });
    expect(made.json().issue.estimatePoints).toBe(8);
  });

  test('nobody outside the workspace sets an issue’s points', async () => {
    const { file, change } = await board();
    const issue = await file('Ours');
    const stranger = await createActor('Stranger');
    await createWorkspace(stranger, 'Elsewhere');
    expect((await change(issue.id, { estimatePoints: 3 }, stranger)).statusCode).toBe(404);
  });
});
