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
 * No longer blocked: when the last open issue blocking another is done or
 * cancelled, whoever that issue is given to hears it can start. Nobody
 * hears of their own move, nor of an issue still waiting on something else.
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
  const file = async (title: string) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: lead,
      payload: { title },
    });
    return made.json().issue as { id: string };
  };
  return { lead, dev, ws, workspaceId: workspace.id, projectId: project.id, file };
}

const patch = (actor: Actor, ws: string, issueId: string, payload: Record<string, unknown>) =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });

const block = (actor: Actor, ws: string, issueId: string, blockerId: string) =>
  request(`${ws}/issues/${issueId}/blocked-by`, { method: 'POST', actor, payload: { blockerId } });

async function runJobs() {
  const { workerDb } = await getHarness();
  await new Runner({ db: workerDb, handlers }).tick();
}

const unblocked = async (actor: Actor) =>
  ((await request('/notifications', { actor })).json().notifications as Item[]).filter(
    (n) => n.kind === 'issue_unblocked',
  );

describe('no longer blocked', () => {
  test('whoever has the waiting issue hears once when its blocker is done', async () => {
    const { lead, dev, ws, workspaceId, file } = await team();
    const api = await file('Ship the API');
    const screen = await file('Ship the screen');
    expect((await block(lead, ws, screen.id, api.id)).statusCode).toBe(201);
    await patch(lead, ws, screen.id, { assigneeId: dev.id });

    expect((await patch(lead, ws, api.id, { status: 'DONE' })).statusCode).toBe(200);
    await runJobs();
    // Out of Done and back again: still one notice.
    await patch(lead, ws, api.id, { status: 'IN_REVIEW' });
    await patch(lead, ws, api.id, { status: 'DONE' });
    await runJobs();

    const items = await unblocked(dev);
    expect(items).toHaveLength(1);
    const [item] = items as [Item];
    expect(item.entityId).toBe(screen.id);
    expect(item.payload).toMatchObject({ issueId: screen.id, issueTitle: 'Ship the screen' });
    const said = describeNotification(item);
    expect(said).toMatchObject({ actor: 'Lead', did: 'finished what was blocking' });
    expect(said.body).toBe('Ship the screen can start now');
    expect(notificationHref(item)).toContain(screen.id);
    expect(notificationHref(item)).toContain(workspaceId);
  });

  test('an issue still waiting on another says nothing until that one goes too', async () => {
    const { lead, dev, ws, file } = await team();
    const api = await file('Ship the API');
    const design = await file('Agree the design');
    const screen = await file('Ship the screen');
    await block(lead, ws, screen.id, api.id);
    await block(lead, ws, screen.id, design.id);
    await patch(lead, ws, screen.id, { assigneeId: dev.id });

    await patch(lead, ws, api.id, { status: 'DONE' });
    await runJobs();
    expect(await unblocked(dev)).toEqual([]);

    // Cancelled counts as out of the way, as it does for the board.
    await patch(lead, ws, design.id, { status: 'CANCELED' });
    await runJobs();
    expect(await unblocked(dev)).toHaveLength(1);
  });

  test('finishing a blocker of your own issue tells you nothing', async () => {
    const { lead, dev, ws, file } = await team();
    const api = await file('Ship the API');
    const screen = await file('Ship the screen');
    await block(lead, ws, screen.id, api.id);
    await patch(lead, ws, screen.id, { assigneeId: dev.id });
    await patch(dev, ws, api.id, { status: 'DONE' });
    await runJobs();
    expect(await unblocked(dev)).toEqual([]);
  });

  test('nobody to tell: unassigned, or already finished itself', async () => {
    const { lead, dev, ws, file } = await team();
    const api = await file('Ship the API');
    const loose = await file('Nobody has this');
    const shipped = await file('Already shipped');
    await block(lead, ws, loose.id, api.id);
    await block(lead, ws, shipped.id, api.id);
    await patch(lead, ws, shipped.id, { assigneeId: dev.id, status: 'DONE' });
    await patch(lead, ws, api.id, { status: 'DONE' });
    await runJobs();
    expect(await unblocked(dev)).toEqual([]);
    expect(await unblocked(lead)).toEqual([]);
  });

  test('moved back out of Done before the notice goes, nothing is said', async () => {
    const { lead, dev, ws, file } = await team();
    const api = await file('Ship the API');
    const screen = await file('Ship the screen');
    await block(lead, ws, screen.id, api.id);
    await patch(lead, ws, screen.id, { assigneeId: dev.id });
    await patch(lead, ws, api.id, { status: 'DONE' });
    await patch(lead, ws, api.id, { status: 'IN_PROGRESS' });
    await runJobs();
    expect(await unblocked(dev)).toEqual([]);
  });

  test('a blocker declined or marked a copy in triage frees what waits on it', async () => {
    const { lead, dev, ws, projectId, file } = await team();
    const turnOn = await request(`${ws}/projects/${projectId}`, {
      method: 'PATCH',
      actor: lead,
      payload: { triageEnabled: true },
    });
    expect(turnOn.statusCode).toBe(200);
    const fileForTriage = async (title: string) =>
      (
        await request(`${ws}/projects/${projectId}/issues`, {
          method: 'POST',
          actor: dev,
          payload: { title, triage: true },
        })
      ).json().issue as { id: string; triageEnteredAt: string | null };
    const asked = await fileForTriage('A wish from outside');
    const copy = await fileForTriage('The same wish again');
    expect(asked.triageEnteredAt).not.toBeNull();
    const original = await file('The wish, already planned');
    const screen = await file('Ship the screen');
    const later = await file('Ship the page');
    expect((await block(lead, ws, screen.id, asked.id)).statusCode).toBe(201);
    expect((await block(lead, ws, later.id, copy.id)).statusCode).toBe(201);
    await patch(lead, ws, screen.id, { assigneeId: dev.id });
    await patch(lead, ws, later.id, { assigneeId: dev.id });

    const declined = await request(`${ws}/issues/${asked.id}/triage/decline`, {
      method: 'POST',
      actor: lead,
      payload: { reason: 'Not something we build' },
    });
    expect(declined.statusCode).toBe(200);
    const copied = await request(`${ws}/issues/${copy.id}/triage/duplicate`, {
      method: 'POST',
      actor: lead,
      payload: { duplicateOfId: original.id },
    });
    expect(copied.statusCode).toBe(200);
    // Declining tells the person who filed it too: more than one tick of jobs.
    for (let tick = 0; tick < 4; tick++) await runJobs();

    const freed = (await unblocked(dev)).map((item) => item.entityId).sort();
    expect(freed).toEqual([screen.id, later.id].sort());
  });
});
