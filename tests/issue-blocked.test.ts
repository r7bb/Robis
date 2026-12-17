import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { handlers } from '@robis/worker/handlers';
import { Runner } from '@robis/worker/runner';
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
 * Now blocked: when someone makes an issue wait on another, whoever has the
 * issue hears what it now waits on. Nobody hears of a link they made, of an
 * issue nobody has, or of a link taken off before the notice goes out.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = {
  kind: string;
  entityType: string | null;
  entityId: string | null;
  workspaceId: string | null;
  actorName: string | null;
  payload: Record<string, string>;
};

async function team() {
  const lead = await createActor('Lead');
  const dev = await createActor('Dev');
  const workspace = await createWorkspace(lead);
  await addMember(lead, workspace.id, dev, 'MEMBER');
  const project = await createProject(lead, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, assigneeId?: string) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: lead,
      payload: { title, ...(assigneeId ? { assigneeId } : {}) },
    });
    return made.json().issue as { id: string };
  };
  return { lead, dev, ws, workspaceId: workspace.id, file };
}

const block = (actor: Actor, ws: string, issueId: string, blockerId: string) =>
  request(`${ws}/issues/${issueId}/blocked-by`, { method: 'POST', actor, payload: { blockerId } });

const unblock = (actor: Actor, ws: string, issueId: string, blockerId: string) =>
  request(`${ws}/issues/${issueId}/blocked-by/${blockerId}`, { method: 'DELETE', actor });

const patch = (actor: Actor, ws: string, issueId: string, payload: Record<string, unknown>) =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });

async function runJobs() {
  const { workerDb } = await getHarness();
  await new Runner({ db: workerDb, handlers }).tick();
}

const blockedNotices = async (actor: Actor) =>
  ((await request('/notifications', { actor })).json().notifications as Item[]).filter(
    (n) => n.kind === 'issue_blocked',
  );

describe('now blocked', () => {
  test('whoever has the issue hears once what it now waits on', async () => {
    const { lead, dev, ws, workspaceId, file } = await team();
    const screen = await file('Ship the screen', dev.id);
    const api = await file('Ship the API');
    expect((await block(lead, ws, screen.id, api.id)).statusCode).toBe(201);
    await runJobs();
    // Linked again after being taken off: still one notice for that link.
    await unblock(lead, ws, screen.id, api.id);
    await block(lead, ws, screen.id, api.id);
    await runJobs();

    const items = await blockedNotices(dev);
    expect(items).toHaveLength(1);
    const [item] = items as [Item];
    expect(item.entityId).toBe(screen.id);
    expect(item.payload).toMatchObject({ issueId: screen.id, issueTitle: 'Ship the screen' });
    const said = describeNotification(item);
    expect(said).toMatchObject({ actor: 'Lead', did: 'blocked' });
    expect(said.body).toMatch(/^Now waits on [A-Z]+-\d+: Ship the API$/);
    expect(notificationHref(item)).toContain(screen.id);
    expect(notificationHref(item)).toContain(workspaceId);
  });

  test('a link you make yourself, or on an issue nobody has, tells nobody', async () => {
    const { lead, dev, ws, file } = await team();
    const mine = await file('My screen', dev.id);
    const nobodys = await file('Nobody’s screen');
    const api = await file('Ship the API');
    await block(dev, ws, mine.id, api.id);
    await block(lead, ws, nobodys.id, api.id);
    await runJobs();
    expect(await blockedNotices(dev)).toEqual([]);
    expect(await blockedNotices(lead)).toEqual([]);
  });

  test('taken off, or either side finished, before the notice goes: nothing is said', async () => {
    const { lead, dev, ws, file } = await team();
    const screen = await file('Ship the screen', dev.id);
    const api = await file('Ship the API');
    const done = await file('Old work');
    const later = await file('Later screen', dev.id);
    await block(lead, ws, screen.id, api.id);
    await unblock(lead, ws, screen.id, api.id);
    await patch(lead, ws, done.id, { status: 'DONE' });
    await block(lead, ws, later.id, done.id);
    await runJobs();
    expect(await blockedNotices(dev)).toEqual([]);
  });
});
