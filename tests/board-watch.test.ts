import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import { describeNotification } from '@robis/web/lib/notification-text.ts';
import { handlers } from '@robis/worker/handlers';
import { BOARD_NOTICES_PER_HOUR } from '@robis/worker/notify-board-issue';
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
 * Watching a board: whoever watches it hears of each issue that arrives on
 * it, filed straight onto the board or accepted from its triage. Nobody
 * hears of an issue they brought, its assignee hears of it as theirs, and
 * an import does not flood anyone.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = {
  kind: string;
  entityId: string | null;
  workspaceId: string | null;
  actorName: string | null;
  payload: Record<string, string>;
};

async function team() {
  const lead = await createActor('Lead');
  const dev = await createActor('Dev');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(lead);
  await addMember(lead, workspace.id, dev, 'MEMBER');
  await addMember(lead, workspace.id, guest, 'GUEST');
  const project = await createProject(lead, workspace.id, 'Web App');
  const ws = `/workspaces/${workspace.id}`;
  const watchUrl = `${ws}/projects/${project.id}/watch`;
  const file = async (actor: Actor, payload: Record<string, unknown>) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor,
      payload,
    });
    expect(made.statusCode).toBe(201);
    return made.json().issue as { id: string; key: string };
  };
  return { lead, dev, guest, ws, project, watchUrl, file, workspaceId: workspace.id };
}

async function runJobs() {
  const { workerDb } = await getHarness();
  const runner = new Runner({ db: workerDb, handlers });
  await runner.tick();
  await runner.tick();
}

const boardNotices = async (actor: Actor) =>
  ((await request('/notifications', { actor })).json().notifications as Item[]).filter(
    (n) => n.kind === 'board_issue',
  );

describe('watching a board', () => {
  test('watch, read it back, and stop; anyone who may read issues may', async () => {
    const { guest, watchUrl } = await team();
    expect((await request(watchUrl, { actor: guest })).json() as unknown).toEqual({
      watching: false,
    });
    const on = await request(watchUrl, { method: 'PUT', actor: guest });
    expect(on.statusCode).toBe(200);
    expect(on.json() as unknown).toEqual({ watching: true });
    // Twice is still once.
    expect((await request(watchUrl, { method: 'PUT', actor: guest })).json() as unknown).toEqual({
      watching: true,
    });
    expect((await request(watchUrl, { actor: guest })).json() as unknown).toEqual({
      watching: true,
    });
    const off = await request(watchUrl, { method: 'DELETE', actor: guest });
    expect(off.json() as unknown).toEqual({ watching: false });
  });

  test("another workspace's board, or none, is not found, nor to a stranger", async () => {
    const { lead, ws, watchUrl } = await team();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    const theirBoard = await createProject(stranger, theirs.id);
    const cross = await request(`${ws}/projects/${theirBoard.id}/watch`, {
      method: 'PUT',
      actor: lead,
    });
    expect(cross.statusCode).toBe(404);
    expect((await request(`${ws}/projects/not-a-board/watch`, { actor: lead })).statusCode).toBe(
      404,
    );
    expect((await request(watchUrl, { method: 'PUT', actor: stranger })).statusCode).toBe(404);
  });
});

describe('the boards you watch', () => {
  type Listed = { workspaceName: string; key: string; name: string; projectId: string };
  const listed = async (actor: Actor) =>
    (await request('/me/board-watches', { actor })).json().boards as Listed[];

  test('lists only your own watches, by workspace then board name', async () => {
    const { lead, dev, guest, ws, project, watchUrl, workspaceId } = await team();
    const api = await createProject(lead, workspaceId, 'Api');
    await request(watchUrl, { method: 'PUT', actor: dev });
    await request(`${ws}/projects/${api.id}/watch`, { method: 'PUT', actor: dev });
    await request(watchUrl, { method: 'PUT', actor: guest });
    const mine = await listed(dev);
    expect(mine.map((b) => b.name)).toEqual(['Api', 'Web App']);
    expect(mine[1]).toMatchObject({ projectId: project.id, key: project.key });
    expect((await listed(guest)).map((b) => b.name)).toEqual(['Web App']);
    expect(await listed(lead)).toEqual([]);
  });

  test('leaves out archived boards and workspaces you have left', async () => {
    const { lead, dev, ws, project, watchUrl, workspaceId } = await team();
    const api = await createProject(lead, workspaceId, 'Api');
    await request(watchUrl, { method: 'PUT', actor: dev });
    await request(`${ws}/projects/${api.id}/watch`, { method: 'PUT', actor: dev });
    const archived = await request(`${ws}/projects/${api.id}`, {
      method: 'PATCH',
      actor: lead,
      payload: { archived: true },
    });
    expect(archived.statusCode).toBe(200);
    expect((await listed(dev)).map((b) => b.projectId)).toEqual([project.id]);
    await request(`/workspaces/${workspaceId}/members/${dev.id}`, {
      method: 'DELETE',
      actor: lead,
    });
    expect(await listed(dev)).toEqual([]);
  });

  test('leaving or being removed ends your watches there; coming back does not bring them', async () => {
    const { lead, dev, guest, watchUrl, workspaceId } = await team();
    await request(watchUrl, { method: 'PUT', actor: dev });
    await request(watchUrl, { method: 'PUT', actor: guest });
    const left = await request(`/workspaces/${workspaceId}/members/me`, {
      method: 'DELETE',
      actor: guest,
    });
    expect(left.statusCode).toBe(204);
    await request(`/workspaces/${workspaceId}/members/${dev.id}`, {
      method: 'DELETE',
      actor: lead,
    });
    await addMember(lead, workspaceId, dev, 'MEMBER');
    await addMember(lead, workspaceId, guest, 'GUEST');
    for (const actor of [dev, guest]) {
      expect((await request(watchUrl, { actor })).json() as unknown).toEqual({ watching: false });
      expect(await listed(actor)).toEqual([]);
    }
  });

  test('needs you to be signed in', async () => {
    expect((await request('/me/board-watches')).statusCode).toBe(401);
  });
});

describe('new on a board you watch', () => {
  test('a watcher hears once of an issue filed onto it; the filer and assignee do not', async () => {
    const { lead, dev, guest, watchUrl, file, workspaceId, project } = await team();
    for (const actor of [lead, dev, guest]) await request(watchUrl, { method: 'PUT', actor });
    const issue = await file(lead, { title: 'Fix the login loop', assigneeId: dev.id });
    await runJobs();
    await runJobs();
    const notices = await boardNotices(guest);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      entityId: issue.id,
      workspaceId,
      actorName: 'Lead',
      payload: {
        issueKey: issue.key,
        issueTitle: 'Fix the login loop',
        title: 'Web App',
        projectId: project.id,
      },
    });
    expect(await boardNotices(lead)).toHaveLength(0);
    expect(await boardNotices(dev)).toHaveLength(0);
    expect(describeNotification(notices[0]!)).toMatchObject({
      actor: 'Lead',
      did: 'added',
      subject: issue.key,
      body: 'On Web App: Fix the login loop',
    });
  });

  test('someone not watching, or who stopped, hears nothing', async () => {
    const { lead, dev, guest, watchUrl, file } = await team();
    await request(watchUrl, { method: 'PUT', actor: guest });
    await request(watchUrl, { method: 'DELETE', actor: guest });
    await file(lead, { title: 'Quiet one' });
    await runJobs();
    expect(await boardNotices(guest)).toHaveLength(0);
    expect(await boardNotices(dev)).toHaveLength(0);
  });

  test('from triage: heard when it is accepted onto the board, not when it arrives', async () => {
    const { lead, dev, guest, ws, project, watchUrl, file } = await team();
    await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: lead,
      payload: { triageEnabled: true },
    });
    await request(watchUrl, { method: 'PUT', actor: guest });
    const waiting = await file(dev, { title: 'Shared to Robis', triage: true });
    await runJobs();
    expect(await boardNotices(guest)).toHaveLength(0);
    const accepted = await request(`${ws}/issues/${waiting.id}/triage/accept`, {
      method: 'POST',
      actor: lead,
      payload: {},
    });
    expect(accepted.statusCode).toBe(200);
    await runJobs();
    const notices = await boardNotices(guest);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ entityId: waiting.id, actorName: 'Lead' });
  });

  test('a member who leaves hears nothing more', async () => {
    const { lead, dev, watchUrl, file, workspaceId } = await team();
    await request(watchUrl, { method: 'PUT', actor: dev });
    const removed = await request(`/workspaces/${workspaceId}/members/${dev.id}`, {
      method: 'DELETE',
      actor: lead,
    });
    expect(removed.statusCode).toBeLessThan(300);
    await file(lead, { title: 'After they left' });
    await runJobs();
    expect(await boardNotices(dev)).toHaveLength(0);
  });

  test('a burst stops reaching a watcher after an hour’s share', async () => {
    const { lead, guest, watchUrl, file } = await team();
    await request(watchUrl, { method: 'PUT', actor: guest });
    for (let i = 0; i <= BOARD_NOTICES_PER_HOUR; i++) await file(lead, { title: `Issue ${i}` });
    for (let i = 0; i < 4; i++) await runJobs();
    expect(await boardNotices(guest)).toHaveLength(BOARD_NOTICES_PER_HOUR);
  });

  test('an import brings many at once and tells no watcher', async () => {
    const { lead, guest, ws, project, watchUrl } = await team();
    await request(watchUrl, { method: 'PUT', actor: guest });
    const imported = await request(`${ws}/projects/${project.id}/import/csv`, {
      method: 'POST',
      actor: lead,
      payload: ['Title,Status', 'Write the docs,todo', 'Fix the build,todo'].join('\n'),
      headers: { 'content-type': 'text/csv' },
    });
    expect(imported.json()).toMatchObject({ created: 2 });
    await runJobs();
    expect(await boardNotices(guest)).toHaveLength(0);
  });

  test('the mail line names the issue and the board', () => {
    expect(
      notificationLine({
        kind: 'board_issue',
        actor: 'Lead',
        issueKey: 'WEB-4',
        issueTitle: 'Fix the login loop',
        title: 'Web App',
        link: 'https://example.test',
      }),
    ).toContain('Lead added WEB-4 to Web App: Fix the login loop');
  });
});
