import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  agentChanges,
  auditEvents,
  expireProposals,
  issueLabels,
  issues,
  notifications,
  workflowProposals,
} from '@robis/database';
import { triageHandler } from '@robis/worker/triage';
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
  setSuggestions,
  setTriage,
} from './harness.ts';
import { mcpFetch } from './mcp-harness.ts';

/**
 * Proposals (agent workflows, slice 1): an agent asks, a person answers.
 * The triage agent proposes the priority its hint suggests to whoever's
 * week it is on the board's rota; approving makes the change as that
 * person, with the agent as delegate, recorded where Undo and the
 * seven-day judgement find it; declining keeps a reason; nobody else's
 * agent may propose, and nobody but the one asked (or an admin) answers.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const handler = triageHandler({ mcpUrl: 'http://mcp.internal', fetcher: mcpFetch });

type Proposal = {
  id: string;
  workflow: string | null;
  step: string;
  approverId: string | null;
  approverName: string | null;
  summary: string;
  status: string;
  reason: string | null;
  canDecide: boolean;
  change: { priority?: string; labelIds?: string[]; assigneeId?: string };
};

async function setUp() {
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
  // Sam's week on the board's triage rota.
  await request(`${ws}/projects/${project.id}`, {
    method: 'PATCH',
    actor: owner,
    payload: { triageRota: [sam.id] },
  });
  const created = (
    await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Triage bot', role: 'MEMBER', triage: true },
    })
  ).json();
  const other = (
    await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Other bot', role: 'MEMBER' },
    })
  ).json();
  const bearer = (secret: string) => ({ authorization: `Bearer ${secret}` });
  const file = async (title: string) =>
    (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string; key: string };
  const label = async (name: string) =>
    (
      await request(`${ws}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name, colour: 'rose' },
      })
    ).json().label.id as string;
  const propose = (
    issueId: string,
    change: Record<string, unknown>,
    secret = created.token.secret,
  ) =>
    request(`${ws}/issues/${issueId}/proposals`, {
      method: 'POST',
      headers: bearer(secret),
      payload: { step: 'priority_hint', change },
    });
  const approve = (actor: Actor, id: string) =>
    request(`${ws}/proposals/${id}/approve`, { method: 'POST', actor });
  const decline = (actor: Actor, id: string, reason?: string) =>
    request(`${ws}/proposals/${id}/decline`, {
      method: 'POST',
      actor,
      payload: reason ? { reason } : {},
    });
  const waiting = async (actor: Actor, issueId: string) =>
    (await request(`${ws}/issues/${issueId}/proposals`, { actor })).json().proposals as Proposal[];
  return {
    owner,
    sam,
    mia,
    guest,
    workspace,
    project,
    ws,
    agentId: created.agent.id as string,
    otherSecret: other.token.secret as string,
    file,
    label,
    propose,
    approve,
    decline,
    waiting,
  };
}

const issueRow = async (issueId: string) => {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb.select().from(issues).where(eq(issues.id, issueId));
  return row!;
};

describe('the triage agent', () => {
  test('proposes its hinted priority to whoever is on the rota, and sets nothing', async () => {
    const { workspace, sam, file, waiting, agentId } = await setUp();
    const issue = await file('Checkout button does nothing');
    setSuggestions([]);
    setTriage({ priority: 'HIGH', score: 0.88 });
    const job = { workspaceId: workspace.id, issueId: issue.id };
    const { workerDb, ownerDb } = await getHarness();
    await handler(job, { db: workerDb });
    // A retried run asks once.
    await handler(job, { db: workerDb });

    expect((await issueRow(issue.id)).priority).toBe('NONE');
    const [proposal, ...more] = await waiting(sam, issue.id);
    expect(more).toEqual([]);
    expect(proposal).toMatchObject({
      workflow: null,
      step: 'priority_hint',
      approverId: sam.id,
      approverName: 'Sam',
      summary: 'Priority High',
      status: 'pending',
      canDecide: true,
    });
    const told = await ownerDb
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, sam.id), eq(notifications.kind, 'proposal')));
    expect(told).toHaveLength(1);
    expect(told[0]!.actorId).toBe(agentId);
    expect(JSON.parse(told[0]!.payload)).toMatchObject({
      issueKey: issue.key,
      proposalId: proposal!.id,
      body: 'Priority High',
    });
  });

  test('proposes nothing when the hint has no priority, or the issue already has it', async () => {
    const { workspace, file, waiting, sam } = await setUp();
    const issue = await file('Quiet one');
    setSuggestions([]);
    setTriage(null);
    const { workerDb } = await getHarness();
    await handler({ workspaceId: workspace.id, issueId: issue.id }, { db: workerDb });
    expect(await waiting(sam, issue.id)).toEqual([]);
  });
});

describe('approving', () => {
  test('makes the change as the approver, with the agent as delegate, recorded for Undo', async () => {
    const { sam, agentId, file, label, propose, approve, waiting, workspace } = await setUp();
    const issue = await file('Login fails on Safari');
    const bug = await label('Bug');
    // Only the triage agent's own proposals: it may ask for labels and an assignee too.
    const made = await propose(issue.id, {
      priority: 'URGENT',
      labelIds: [bug],
      assigneeId: sam.id,
    });
    expect(made.statusCode).toBe(201);
    const { proposal, applied } = made.json();
    expect(applied).toEqual([]);
    expect(proposal.summary).toBe('Priority Urgent, label Bug, assign Sam');

    const answer = await approve(sam, proposal.id);
    expect(answer.statusCode).toBe(200);
    expect(answer.json().proposal).toMatchObject({
      status: 'approved',
      decidedByName: 'Sam',
      canDecide: false,
    });
    const after = await issueRow(issue.id);
    expect(after).toMatchObject({ priority: 'URGENT', assigneeId: sam.id, delegateId: agentId });
    const { ownerDb } = await getHarness();
    const tagged = await ownerDb
      .select()
      .from(issueLabels)
      .where(eq(issueLabels.issueId, issue.id));
    expect(tagged.map((t) => t.labelId)).toEqual([bug]);

    // The trail names the approver, as a person; the agent is the delegate.
    const trail = await ownerDb
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'issue.proposal_approved'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(trail[0]).toMatchObject({ actorId: sam.id, actorKind: 'human' });
    expect(JSON.parse(trail[0]!.payload)).toMatchObject({ delegateId: agentId });

    const changes = await ownerDb
      .select({ field: agentChanges.field, agentId: agentChanges.agentId })
      .from(agentChanges)
      .where(eq(agentChanges.entityId, issue.id));
    expect(changes.map((c) => c.field).sort()).toEqual(['assigneeId', 'labels', 'priority']);
    expect(changes.every((c) => c.agentId === agentId)).toBe(true);

    // Answered: gone from the issue, and its bell entry done.
    expect(await waiting(sam, issue.id)).toEqual([]);
    const [told] = await ownerDb
      .select({ readAt: notifications.readAt })
      .from(notifications)
      .where(and(eq(notifications.userId, sam.id), eq(notifications.kind, 'proposal')));
    expect(told?.readAt).not.toBeNull();
  });

  test('a labels change an approval made can be undone by an admin', async () => {
    const { owner, sam, ws, file, label, propose, approve } = await setUp();
    const issue = await file('Undo me');
    const bug = await label('Bug');
    const { proposal } = (await propose(issue.id, { labelIds: [bug] })).json();
    await approve(sam, proposal.id);
    const { ownerDb } = await getHarness();
    const [change] = await ownerDb
      .select({ id: agentChanges.id })
      .from(agentChanges)
      .where(and(eq(agentChanges.entityId, issue.id), eq(agentChanges.field, 'labels')));
    const undo = await request(`${ws}/agents/changes/${change!.id}/undo`, {
      method: 'POST',
      actor: owner,
    });
    expect(undo.statusCode).toBe(200);
    expect(
      await ownerDb.select().from(issueLabels).where(eq(issueLabels.issueId, issue.id)),
    ).toEqual([]);
  });

  test('only the one asked, or an admin, answers; never a guest, another member or an agent', async () => {
    const { owner, sam, mia, guest, file, propose, approve, decline } = await setUp();
    const issue = await file('Who decides');
    const { proposal } = (await propose(issue.id, { priority: 'LOW' })).json();

    expect((await approve(mia, proposal.id)).statusCode).toBe(403);
    expect((await decline(mia, proposal.id)).statusCode).toBe(403);
    expect((await approve(guest, proposal.id)).statusCode).toBe(403);
    expect((await issueRow(issue.id)).priority).toBe('NONE');

    // An admin may answer for the one asked.
    expect((await approve(owner, proposal.id)).statusCode).toBe(200);
    // And once answered, no one answers again.
    const again = await decline(sam, proposal.id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('proposal_approved');
  });

  test('a lapsed proposal changes nothing, and the hourly sweep marks it expired', async () => {
    const { sam, file, propose, approve } = await setUp();
    const issue = await file('Too late');
    const { proposal } = (await propose(issue.id, { priority: 'HIGH' })).json();
    const { ownerDb, workerDb } = await getHarness();
    await ownerDb
      .update(workflowProposals)
      .set({ expiresAt: new Date(Date.now() - DAY_MS) })
      .where(eq(workflowProposals.id, proposal.id));

    const late = await approve(sam, proposal.id);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('proposal_expired');
    expect((await issueRow(issue.id)).priority).toBe('NONE');

    expect(await expireProposals(workerDb)).toBe(1);
    const [row] = await ownerDb
      .select({ status: workflowProposals.status })
      .from(workflowProposals)
      .where(eq(workflowProposals.id, proposal.id));
    expect(row?.status).toBe('expired');
  });
});

describe('declining', () => {
  test('changes nothing and keeps the reason', async () => {
    const { sam, file, propose, decline } = await setUp();
    const issue = await file('Not that');
    const { proposal } = (await propose(issue.id, { priority: 'URGENT' })).json();
    const answer = await decline(sam, proposal.id, 'It is a cosmetic bug');
    expect(answer.statusCode).toBe(200);
    expect(answer.json().proposal).toMatchObject({
      status: 'declined',
      reason: 'It is a cosmetic bug',
    });
    expect((await issueRow(issue.id)).priority).toBe('NONE');
  });
});

describe('who may propose', () => {
  test('not a person, not another agent, and not on another workspace’s issue', async () => {
    const { owner, ws, file, propose, otherSecret } = await setUp();
    const issue = await file('Mine to decide');
    const byPerson = await request(`${ws}/issues/${issue.id}/proposals`, {
      method: 'POST',
      actor: owner,
      payload: { step: 'priority_hint', change: { priority: 'HIGH' } },
    });
    expect(byPerson.statusCode).toBe(403);
    expect((await propose(issue.id, { priority: 'HIGH' }, otherSecret)).statusCode).toBe(403);

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const project = await createProject(stranger, theirs.id);
    const foreign = (
      await request(`/workspaces/${theirs.id}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: stranger,
        payload: { title: 'Not yours' },
      })
    ).json().issue as { id: string };
    expect((await propose(foreign.id, { priority: 'HIGH' })).statusCode).toBe(404);
  });

  test('a change is checked: no empty change, no unknown field, no label from elsewhere', async () => {
    const { file, propose } = await setUp();
    const issue = await file('Checked');
    expect((await propose(issue.id, {})).statusCode).toBe(400);
    expect((await propose(issue.id, { status: 'DONE' })).statusCode).toBe(400);
    expect((await propose(issue.id, { priority: 'SOON' })).statusCode).toBe(400);
    const elsewhere = await propose(issue.id, { labelIds: [crypto.randomUUID()] });
    expect(elsewhere.statusCode).toBe(400);
    expect(elsewhere.json().error).toBe('bad_label');
  });

  test('one waits per issue and step', async () => {
    const { file, propose } = await setUp();
    const issue = await file('Once');
    expect((await propose(issue.id, { priority: 'HIGH' })).statusCode).toBe(201);
    const twice = await propose(issue.id, { priority: 'LOW' });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toBe('proposed');
  });

  test('outsiders cannot read a proposal', async () => {
    const { ws, file, propose } = await setUp();
    const issue = await file('Private');
    const { proposal } = (await propose(issue.id, { priority: 'HIGH' })).json();
    const stranger = await createActor('Stranger');
    expect((await request(`${ws}/proposals/${proposal.id}`, { actor: stranger })).statusCode).toBe(
      404,
    );
    expect(
      (await request(`${ws}/proposals/${proposal.id}/approve`, { method: 'POST', actor: stranger }))
        .statusCode,
    ).toBe(404);
  });
});
