import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { workflowProposals } from '@robis/database';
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
 * Changes waiting for you (agent workflows): every proposal you may answer
 * now, across your workspaces, for the home's Needs you. The one asked and
 * the admins; anyone who may edit issues when nobody in particular was
 * asked; never a guest, and nothing decided or lapsed.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Waiting = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  issueKey: string;
  summary: string;
  canDecide: boolean;
};

async function setUp({ rota }: { rota: boolean }) {
  const owner = await createActor('Owner');
  const sam = await createActor('Sam');
  const mia = await createActor('Mia');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, mia, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  if (rota) {
    // Sam's week on the board's triage rota: Sam is the one asked.
    await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageRota: [sam.id] },
    });
  }
  const agent = (
    await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Triage bot', role: 'MEMBER', triage: true },
    })
  ).json();
  const issue = (
    await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Checkout fails on Safari' },
    })
  ).json().issue as { id: string; key: string };
  const proposed = await request(`${ws}/issues/${issue.id}/proposals`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agent.token.secret}` },
    payload: { step: 'priority_hint', change: { priority: 'HIGH' } },
  });
  expect(proposed.statusCode).toBe(201);
  const proposalId = proposed.json().proposal.id as string;
  return { owner, sam, mia, guest, workspace, ws, issue, proposalId };
}

async function waitingFor(actor: Actor) {
  const answer = await request('/proposals/mine', { actor });
  expect(answer.statusCode).toBe(200);
  return answer.json().proposals as Waiting[];
}

describe('changes waiting for you', () => {
  test('the one asked sees it, with where it is and what it would change', async () => {
    const { sam, workspace, issue, proposalId } = await setUp({ rota: true });
    const [waiting] = await waitingFor(sam);
    expect(waiting).toMatchObject({
      id: proposalId,
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      issueKey: issue.key,
      canDecide: true,
    });
    expect(waiting?.summary).toContain('High');
  });

  test('someone else asked: an admin sees it, another member and a guest do not', async () => {
    const { owner, mia, guest } = await setUp({ rota: true });
    expect(await waitingFor(owner)).toHaveLength(1);
    expect(await waitingFor(mia)).toEqual([]);
    expect(await waitingFor(guest)).toEqual([]);
  });

  test('nobody in particular asked: anyone who may edit issues sees it, not a guest', async () => {
    const { sam, mia, guest } = await setUp({ rota: false });
    expect(await waitingFor(sam)).toHaveLength(1);
    expect(await waitingFor(mia)).toHaveLength(1);
    expect(await waitingFor(guest)).toEqual([]);
  });

  test('once answered it is gone, for everyone', async () => {
    const { owner, sam, ws, proposalId } = await setUp({ rota: true });
    const approved = await request(`${ws}/proposals/${proposalId}/approve`, {
      method: 'POST',
      actor: sam,
    });
    expect(approved.statusCode).toBe(200);
    expect(await waitingFor(sam)).toEqual([]);
    expect(await waitingFor(owner)).toEqual([]);
  });

  test('one past its seven days is not waiting any more', async () => {
    const { sam, proposalId } = await setUp({ rota: true });
    const { db } = await getHarness();
    await db
      .update(workflowProposals)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(workflowProposals.id, proposalId));
    expect(await waitingFor(sam)).toEqual([]);
  });

  test('a member with no picture yet is turned away, as on every workspace page', async () => {
    const { owner, workspace } = await setUp({ rota: false });
    const newcomer = await createActor('Newcomer', { withAvatar: false });
    await addMember(owner, workspace.id, newcomer, 'MEMBER');
    const answer = await request('/proposals/mine', { actor: newcomer });
    expect(answer.statusCode).toBe(403);
  });

  test('someone outside the workspace sees nothing of it', async () => {
    await setUp({ rota: false });
    const stranger = await createActor('Stranger');
    expect(await waitingFor(stranger)).toEqual([]);
  });
});
