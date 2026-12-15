import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications } from '@robis/database';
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
 * The Priority inbox reads where each entry's issue stands now: still open,
 * how many open issues wait on it while it is yours, and its priority. It is
 * read fresh, not kept on the notification, and never for a workspace you
 * have left.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Standing = { open: boolean; blocking: number; priority: string } | null;
type Listed = { id: string; kind: string; issue: Standing };

async function team() {
  const owner = await createActor('Owner');
  const me = await createActor('Me');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, me, 'MEMBER');
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, extra: Record<string, unknown> = {}) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...extra },
    });
    expect(made.statusCode).toBe(201);
    return made.json().issue as { id: string };
  };
  const change = (issueId: string, payload: Record<string, unknown>) =>
    request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor: owner, payload });
  const block = (issueId: string, blockerId: string) =>
    request(`${ws}/issues/${issueId}/blocked-by`, {
      method: 'POST',
      actor: owner,
      payload: { blockerId },
    });
  return { owner, me, workspace, ws, file, change, block };
}

/** A notification for `actor` about `issueId`, as the worker would have made it. */
async function tell(actor: Actor, workspaceId: string, kind: string, issueId: string | null) {
  const { ownerDb } = await getHarness();
  const [made] = await ownerDb
    .insert(notifications)
    .values({
      userId: actor.id,
      workspaceId,
      kind,
      entityType: 'issue',
      entityId: issueId,
      payload: JSON.stringify(issueId ? { issueId, issueKey: 'WEB-1' } : { title: 'Hello' }),
      dedupeKey: `${kind}:${issueId ?? 'none'}:${Math.random()}`,
    })
    .returning({ id: notifications.id });
  return made!.id;
}

async function standingOf(actor: Actor, id: string): Promise<Standing | undefined> {
  const listed = await request('/notifications', { actor });
  expect(listed.statusCode).toBe(200);
  return listed.json<{ notifications: Listed[] }>().notifications.find((n) => n.id === id)?.issue;
}

describe('where an entry’s issue stands', () => {
  test('an open issue of yours, with what waits on it and its priority', async () => {
    const { me, workspace, file, block } = await team();
    const mine = await file('Ship the API', { assigneeId: me.id, priority: 'URGENT' });
    const screen = await file('Ship the screen');
    const docs = await file('Write the docs');
    expect((await block(screen.id, mine.id)).statusCode).toBe(201);
    expect((await block(docs.id, mine.id)).statusCode).toBe(201);
    const id = await tell(me, workspace.id, 'assignment', mine.id);

    expect(await standingOf(me, id)).toEqual({ open: true, blocking: 2, priority: 'URGENT' });
  });

  test('only open issues count as waiting, and only while the issue is yours', async () => {
    const { owner, me, workspace, file, block, change } = await team();
    const mine = await file('Ship the API', { assigneeId: me.id });
    const screen = await file('Ship the screen');
    const docs = await file('Write the docs');
    await block(screen.id, mine.id);
    await block(docs.id, mine.id);
    await change(docs.id, { status: 'DONE' });
    const id = await tell(me, workspace.id, 'issue_due', mine.id);
    expect((await standingOf(me, id))?.blocking).toBe(1);

    // Given to someone else: it no longer waits on you.
    await change(mine.id, { assigneeId: owner.id });
    expect(await standingOf(me, id)).toEqual({ open: true, blocking: 0, priority: 'NONE' });
  });

  test('a finished issue is no longer open, and nothing waits on it', async () => {
    const { me, workspace, file, block, change } = await team();
    const mine = await file('Ship the API', { assigneeId: me.id });
    const screen = await file('Ship the screen');
    await block(screen.id, mine.id);
    const id = await tell(me, workspace.id, 'assignment', mine.id);
    await change(mine.id, { status: 'CANCELED' });

    expect(await standingOf(me, id)).toEqual({ open: false, blocking: 0, priority: 'NONE' });
  });

  test('an entry naming no issue has none', async () => {
    const { me, workspace } = await team();
    const id = await tell(me, workspace.id, 'nudge', null);
    expect(await standingOf(me, id)).toBe(null);
  });

  test('nothing is read from a workspace you have left', async () => {
    const { owner, me, workspace, ws, file } = await team();
    const mine = await file('Ship the API', { assigneeId: me.id, priority: 'HIGH' });
    const id = await tell(me, workspace.id, 'assignment', mine.id);
    expect((await standingOf(me, id))?.priority).toBe('HIGH');

    const removed = await request(`${ws}/members/${me.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    expect(await standingOf(me, id)).toBe(null);
  });
});
