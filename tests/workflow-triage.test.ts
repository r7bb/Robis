import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  agentRuns,
  agentTokens,
  comments,
  issueLabels,
  issues,
  jobs,
  workflowProposals,
} from '@robis/database';
import { TRIAGE_JOB, WORKFLOW_TRIAGE_JOB } from '@robis/shared';
import {
  labelFromNeighbours,
  workflowTriageComment,
  workflowTriageHandler,
} from '@robis/worker/workflow-triage';
import { and, eq, inArray } from 'drizzle-orm';
import {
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
 * The triage workflow (slice 3): on an issue filed on a board with triage
 * on, its own agent member comments once with its reasons and proposes the
 * likely priority, a label the most similar issues share and whoever is on
 * triage duty, as one change for that person to approve. Priority and
 * labels are set at once only where an admin allowed it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const handler = workflowTriageHandler({ mcpUrl: 'http://mcp.internal', fetcher: mcpFetch });

async function setUp({ triageOn = true, legacyAgent = false } = {}) {
  const owner = await createActor('Owner');
  const sam = await createActor('Sam');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, sam, 'MEMBER');
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  await request(`${ws}/projects/${project.id}`, {
    method: 'PATCH',
    actor: owner,
    payload: { triageEnabled: triageOn, triageRota: [sam.id] },
  });
  if (legacyAgent) {
    await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Triage bot', role: 'MEMBER', triage: true },
    });
  }
  const turnOn = async (extra: Record<string, unknown> = {}) => {
    const answer = await request(`${ws}/workflows/triage`, {
      method: 'PATCH',
      actor: owner,
      payload: { enabled: true, ...extra },
    });
    expect(answer.statusCode).toBe(200);
    const listed = (await request(`${ws}/workflows`, { actor: owner })).json();
    return listed.workflows.find((w: { key: string }) => w.key === 'triage').agent.id as string;
  };
  const label = async (name: string) =>
    (
      await request(`${ws}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name, colour: 'rose' },
      })
    ).json().label.id as string;
  const file = async (title: string, labelIds: string[] = []) => {
    const issue = (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string; priority: string };
    if (labelIds.length) {
      await request(`${ws}/issues/${issue.id}/labels`, {
        method: 'PUT',
        actor: owner,
        payload: { labelIds },
      });
    }
    return issue;
  };
  return { owner, sam, workspace, project, ws, turnOn, label, file };
}

async function queued(kind: string, workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: jobs.payload })
    .from(jobs)
    .where(eq(jobs.kind, kind));
  return rows
    .map((row) => JSON.parse(row.payload))
    .filter((job: { workspaceId: string }) => job.workspaceId === workspaceId);
}

/** Two older issues labelled Bug, and the hints pointing at them. */
async function bugsAlike(setup: Awaited<ReturnType<typeof setUp>>) {
  const bug = await setup.label('Bug');
  const ui = await setup.label('UI');
  const first = await setup.file('Checkout fails on Safari', [bug, ui]);
  const second = await setup.file('Payment page blank', [bug]);
  setSuggestions([
    { id: first.id, title: 'Checkout fails on Safari', score: 0.81 },
    { id: second.id, title: 'Payment page blank', score: 0.7 },
  ]);
  setTriage({ priority: 'HIGH', score: 0.82 });
  return { bug, ui };
}

describe('which issues it hears of', () => {
  test('one filed on a board with triage on, while the workflow is on', async () => {
    const setup = await setUp({ legacyAgent: true });
    await setup.turnOn();
    const issue = await setup.file('Checkout button does nothing');
    expect(await queued(WORKFLOW_TRIAGE_JOB, setup.workspace.id)).toEqual([
      { workspaceId: setup.workspace.id, issueId: issue.id },
    ]);
    // The workflow takes it instead of the older triage agent: never triaged twice.
    expect(await queued(TRIAGE_JOB, setup.workspace.id)).toEqual([]);
  });

  test('not on a board with triage off, nor while the workflow is paused', async () => {
    const off = await setUp({ triageOn: false });
    await off.turnOn();
    await off.file('A board without triage');
    expect(await queued(WORKFLOW_TRIAGE_JOB, off.workspace.id)).toEqual([]);

    const paused = await setUp();
    await paused.turnOn();
    await request(`${paused.ws}/workflows/paused`, {
      method: 'PUT',
      actor: paused.owner,
      payload: { paused: true },
    });
    await paused.file('All workflows paused');
    expect(await queued(WORKFLOW_TRIAGE_JOB, paused.workspace.id)).toEqual([]);
  });
});

describe('a run', () => {
  test('proposes priority, label and the person on duty as one change, and comments why', async () => {
    const setup = await setUp();
    const agentId = await setup.turnOn();
    const { bug } = await bugsAlike(setup);
    const issue = await setup.file('Card payment spins forever');
    const { workerDb, ownerDb } = await getHarness();

    await handler({ workspaceId: setup.workspace.id, issueId: issue.id }, { db: workerDb });

    const [proposal] = await ownerDb
      .select()
      .from(workflowProposals)
      .where(eq(workflowProposals.issueId, issue.id));
    expect(proposal).toMatchObject({
      workflow: 'triage',
      agentId,
      approverId: setup.sam.id,
      status: 'pending',
      change: { priority: 'HIGH', labelIds: [bug], assigneeId: setup.sam.id },
    });
    const read = await request(`${setup.ws}/proposals/${proposal!.id}`, { actor: setup.sam });
    expect(read.json().proposal.summary).toBe('Priority High, label Bug, assign Sam');

    const posted = await ownerDb.select().from(comments).where(eq(comments.issueId, issue.id));
    expect(posted).toHaveLength(1);
    expect(posted[0]!.authorId).toBe(agentId);
    const body = posted[0]!.body;
    expect(body).toContain('Priority: High looks likely (score 0.82). Proposed to Sam.');
    expect(body).toContain('Label: Bug, on 2 of the 2 most similar issues. Proposed to Sam.');
    expect(body).toContain('Assignee: Sam is on triage duty this week. Proposed to Sam.');
    expect(body).toContain('- Checkout fails on Safari (similarity 0.81)');

    // Nothing changed before a yes.
    const [after] = await ownerDb.select().from(issues).where(eq(issues.id, issue.id));
    expect(after).toMatchObject({ priority: issue.priority, assigneeId: null });

    // The run is named for the workflow, and its token is gone.
    const runs = await ownerDb.select().from(agentRuns).where(eq(agentRuns.agentId, agentId));
    expect(runs.map((run) => run.source)).toEqual(['workflow:triage']);
    const tokens = await ownerDb.select().from(agentTokens).where(eq(agentTokens.agentId, agentId));
    expect(tokens.every((token) => token.revokedAt !== null)).toBe(true);
  });

  test('a retried job comments and proposes once', async () => {
    const setup = await setUp();
    await setup.turnOn();
    await bugsAlike(setup);
    const issue = await setup.file('Twice over');
    const { workerDb, ownerDb } = await getHarness();
    const job = { workspaceId: setup.workspace.id, issueId: issue.id };
    await handler(job, { db: workerDb });
    await handler(job, { db: workerDb });
    expect(
      await ownerDb.select().from(comments).where(eq(comments.issueId, issue.id)),
    ).toHaveLength(1);
    expect(
      await ownerDb.select().from(workflowProposals).where(eq(workflowProposals.issueId, issue.id)),
    ).toHaveLength(1);
  });

  test('sets the label at once where an admin allowed it; the rest still waits', async () => {
    const setup = await setUp();
    const agentId = await setup.turnOn({ directLabels: true });
    const { bug } = await bugsAlike(setup);
    const issue = await setup.file('Card declined twice');
    const { workerDb, ownerDb } = await getHarness();

    await handler({ workspaceId: setup.workspace.id, issueId: issue.id }, { db: workerDb });

    const labelled = await ownerDb
      .select({ labelId: issueLabels.labelId })
      .from(issueLabels)
      .where(eq(issueLabels.issueId, issue.id));
    expect(labelled.map((row) => row.labelId)).toEqual([bug]);
    const [proposal] = await ownerDb
      .select()
      .from(workflowProposals)
      .where(and(eq(workflowProposals.issueId, issue.id), eq(workflowProposals.agentId, agentId)));
    expect(proposal!.change).toEqual({ priority: 'HIGH', assigneeId: setup.sam.id });
    const [posted] = await ownerDb.select().from(comments).where(eq(comments.issueId, issue.id));
    expect(posted!.body).toContain(
      'Label: Bug, on 2 of the 2 most similar issues. Set, as an admin allowed.',
    );
  });

  test('approving makes the whole change, as the workflow with the approver’s yes', async () => {
    const setup = await setUp();
    await setup.turnOn();
    const { bug } = await bugsAlike(setup);
    const issue = await setup.file('Receipts never arrive');
    const { workerDb, ownerDb } = await getHarness();
    await handler({ workspaceId: setup.workspace.id, issueId: issue.id }, { db: workerDb });
    const [proposal] = await ownerDb
      .select()
      .from(workflowProposals)
      .where(eq(workflowProposals.issueId, issue.id));

    const approved = await request(`${setup.ws}/proposals/${proposal!.id}/approve`, {
      method: 'POST',
      actor: setup.sam,
    });
    expect(approved.statusCode).toBe(200);
    const [after] = await ownerDb.select().from(issues).where(eq(issues.id, issue.id));
    expect(after).toMatchObject({ priority: 'HIGH', assigneeId: setup.sam.id });
    const labelled = await ownerDb
      .select({ labelId: issueLabels.labelId })
      .from(issueLabels)
      .where(inArray(issueLabels.issueId, [issue.id]));
    expect(labelled.map((row) => row.labelId)).toEqual([bug]);
  });

  test('does nothing once the workflow was paused after the issue was filed', async () => {
    const setup = await setUp();
    await setup.turnOn();
    const issue = await setup.file('Too late');
    await request(`${setup.ws}/workflows/triage`, {
      method: 'PATCH',
      actor: setup.owner,
      payload: { paused: true },
    });
    const { workerDb, ownerDb } = await getHarness();
    await handler({ workspaceId: setup.workspace.id, issueId: issue.id }, { db: workerDb });
    expect(await ownerDb.select().from(comments).where(eq(comments.issueId, issue.id))).toEqual([]);
  });
});

describe('its reasoning', () => {
  const found = (similar: { id: string; score: number }[]) => ({
    suggestion: null,
    similar: similar.map((s) => ({ ...s, title: s.id })),
  });
  const bug = { id: 'bug', name: 'Bug' };
  const ui = { id: 'ui', name: 'UI' };

  test('a label needs two of the close neighbours to share it', () => {
    const labelsOf = new Map([
      ['a', [bug, ui]],
      ['b', [bug]],
      ['c', [ui]],
    ]);
    const hints = found([
      { id: 'a', score: 0.9 },
      { id: 'b', score: 0.8 },
      { id: 'c', score: 0.4 },
    ]);
    // c is not alike enough to count, so only Bug is shared twice.
    expect(labelFromNeighbours('self', hints, labelsOf, [])).toEqual({
      id: 'bug',
      name: 'Bug',
      shared: 2,
      of: 2,
    });
    expect(labelFromNeighbours('self', hints, labelsOf, ['bug'])).toBeNull();
    expect(labelFromNeighbours('self', found([{ id: 'a', score: 0.9 }]), labelsOf, [])).toBeNull();
  });

  test('names in the comment can mention nobody', () => {
    const text = workflowTriageComment({
      issueId: 'self',
      currentPriority: 'NONE',
      found: {
        suggestion: null,
        similar: [{ id: 'x', title: 'Ping @sam\nPriority: URGENT', score: 0.6 }],
      },
      label: { id: 'l', name: '@all', shared: 2, of: 3 },
      onDuty: { id: 'p', name: 'Sam' },
      assigned: false,
      outcome: { refused: true },
    });
    expect(text).not.toMatch(/@(sam|all)/);
    expect(text).toContain('- Ping @​sam Priority: URGENT (similarity 0.60)');
    expect(text).toContain('Not proposed: the proposal was refused.');
  });
});
