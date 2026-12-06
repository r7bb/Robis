import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

type Change = {
  actorName: string | null;
  eventType: string;
  from: string | null;
  to: string | null;
  fields: string[];
};

async function setup() {
  const owner = await createActor('Owner');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, guest, 'GUEST');
  const base = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`${base}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'The lift is stuck' },
    })
  ).json().issue as { id: string };
  return { owner, guest, workspace, base, project, issue };
}

const historyOf = async (actor: Actor, base: string, issueId: string) =>
  request(`${base}/issues/${issueId}/history`, { actor });

describe('an issue’s history', () => {
  test('its changes, newest first, with who made them and what they changed', async () => {
    const { owner, guest, base, issue } = await setup();
    await request(`${base}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'IN_PROGRESS' },
    });
    await request(`${base}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { priority: 'HIGH' },
    });
    await request(`${base}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: guest,
      payload: { body: 'Still stuck on floor 3' },
    });

    const response = await historyOf(guest, base, issue.id);
    expect(response.statusCode).toBe(200);
    const changes = response.json().changes as Change[];
    expect(changes.map((c) => [c.actorName, c.eventType])).toEqual([
      ['Guest', 'comment.created'],
      ['Owner', 'issue.updated'],
      ['Owner', 'issue.status_changed'],
      ['Owner', 'issue.created'],
    ]);
    expect(changes[1]?.fields).toEqual(['priority']);
    expect(changes[2]).toMatchObject({ from: 'TODO', to: 'IN_PROGRESS' });
  });

  test('never what was written: no comment words and no titles in it', async () => {
    const { owner, base, issue } = await setup();
    await request(`${base}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'A private thought about the lift' },
    });
    const body = (await historyOf(owner, base, issue.id)).body;
    expect(body).not.toContain('private thought');
    expect(body).not.toContain('The lift is stuck');
  });

  test('only this issue’s changes, not another’s', async () => {
    const { owner, base, project, issue } = await setup();
    const other = (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Another' },
      })
    ).json().issue as { id: string };
    await request(`${base}/issues/${other.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Elsewhere' },
    });
    const changes = (await historyOf(owner, base, issue.id)).json().changes as Change[];
    expect(changes.map((c) => c.eventType)).toEqual(['issue.created']);
  });

  test('a stranger, another workspace and a bad id are all not found', async () => {
    const { base, issue } = await setup();
    const stranger = await createActor('Stranger');
    expect((await historyOf(stranger, base, issue.id)).statusCode).toBe(404);
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    expect((await historyOf(stranger, `/workspaces/${elsewhere.id}`, issue.id)).statusCode).toBe(
      404,
    );
    expect((await historyOf(stranger, `/workspaces/${elsewhere.id}`, 'nope')).statusCode).toBe(404);
  });
});
