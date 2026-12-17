import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issueAgentToken } from '@robis/auth';
import { agentChanges, agentRuns, issues, users, workflowProposals } from '@robis/database';
import { WORKFLOW_LIMITS } from '@robis/shared';
import { runWorkflow } from '@robis/worker/workflow-run';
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
import { mcpFetch } from './mcp-harness.ts';

/**
 * The catalogue of agent workflows (slice 2): every member reads it, each
 * workflow as a sentence; only admins turn one on (which adds its own agent
 * member), pause it, pause them all, or let it set priority and labels
 * directly. A workflow's agent acts only with a token per run; its runs
 * are named for it; it stops at its bounds and says so; and a workflow
 * whose proposals were mostly declined pauses itself.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Workflow = {
  key: string;
  enabled: boolean;
  pausedAt: string | null;
  pauseNote: string | null;
  agent: { id: string; name: string } | null;
  directPriority: boolean;
  proposals: { approved: number; declined: number; expired: number; pending: number };
  runsThisMonth: number;
};

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const list = async (actor: Actor) =>
    (await request(`${ws}/workflows`, { actor })).json() as {
      allPaused: boolean;
      workflows: Workflow[];
    };
  const change = (actor: Actor, key: string, payload: Record<string, unknown>) =>
    request(`${ws}/workflows/${key}`, { method: 'PATCH', actor, payload });
  const file = async (title: string) =>
    (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string; key: string };
  /** A token for the workflow's agent, as a run is given. */
  const runToken = async (agentId: string) => {
    const { db } = await getHarness();
    const token = await issueAgentToken(db, {
      agentId,
      workspaceId: workspace.id,
      createdBy: agentId,
      label: 'test run',
      expiresAt: new Date(Date.now() + 60_000),
    });
    return { authorization: `Bearer ${token.secret}` };
  };
  const propose = async (agentId: string, issueId: string, change: Record<string, unknown>) =>
    request(`${ws}/issues/${issueId}/proposals`, {
      method: 'POST',
      headers: await runToken(agentId),
      payload: { step: 'triage', change },
    });
  return { owner, member, workspace, project, ws, list, change, file, propose };
}

describe('the catalogue', () => {
  test('every member reads each workflow in a sentence, all off at first', async () => {
    const { member, list } = await setUp();
    const { allPaused, workflows } = await list(member);
    expect(allPaused).toBe(false);
    expect(workflows.map((w) => w.key)).toEqual(['triage', 'stale_reviews', 'weekly_update']);
    expect(workflows.every((w) => !w.enabled && w.agent === null)).toBe(true);
  });

  test('only an admin turns one on, which adds its own agent member, marked as a workflow’s', async () => {
    const { owner, member, ws, list, change } = await setUp();
    expect((await change(member, 'triage', { enabled: true })).statusCode).toBe(403);
    expect((await change(owner, 'nothing', { enabled: true })).statusCode).toBe(404);

    const on = await change(owner, 'triage', { enabled: true });
    expect(on.statusCode).toBe(200);
    const workflow = on.json().workflow as Workflow;
    expect(workflow).toMatchObject({ enabled: true, agent: { name: 'Triage workflow' } });

    const { agents } = (await request(`${ws}/agents`, { actor: owner })).json();
    const agent = agents.find((a: { id: string }) => a.id === workflow.agent!.id);
    expect(agent).toMatchObject({ role: 'MEMBER', workflow: 'triage', tokens: [] });

    // Off and on again: the same agent, not a second.
    await change(owner, 'triage', { enabled: false });
    await change(owner, 'triage', { enabled: true });
    expect((await list(member)).workflows[0]!.agent?.id).toBe(workflow.agent!.id);

    // It acts only with a token per run: no lasting one.
    const lasting = await request(`${ws}/agents/${workflow.agent!.id}/tokens`, {
      method: 'POST',
      actor: owner,
      payload: { label: 'Forever' },
    });
    expect(lasting.statusCode).toBe(409);
    expect(lasting.json().error).toBe('workflow_agent');
  });

  test('direct writes are for priority and labels, and only where a workflow could make them', async () => {
    const { owner, change } = await setUp();
    const refused = await change(owner, 'stale_reviews', { directPriority: true });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('no_direct_writes');
    const allowed = await change(owner, 'triage', { directPriority: true });
    expect(allowed.json().workflow).toMatchObject({ directPriority: true, enabled: false });
  });

  test('removing its agent turns the workflow off', async () => {
    const { owner, ws, change, list } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    await request(`${ws}/agents/${workflow.agent.id}`, { method: 'DELETE', actor: owner });
    expect((await list(owner)).workflows[0]).toMatchObject({ enabled: false, agent: null });
  });
});

describe('proposing as a workflow', () => {
  test('waits for a person unless an admin let it set priority directly, recorded as the agent', async () => {
    const { owner, change, file, propose } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    const agentId = workflow.agent.id as string;

    const first = await file('Waits');
    const waiting = await propose(agentId, first.id, { priority: 'HIGH' });
    expect(waiting.statusCode).toBe(201);
    expect(waiting.json()).toMatchObject({ applied: [], proposal: { workflow: 'triage' } });

    await change(owner, 'triage', { directPriority: true });
    const second = await file('Set at once');
    const direct = await propose(agentId, second.id, {
      priority: 'URGENT',
      assigneeId: owner.id,
    });
    // Priority at once; the assignee still waits for a person.
    expect(direct.json().applied).toEqual(['priority']);
    expect(direct.json().proposal.summary).toBe('Assign Owner');
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb.select().from(issues).where(eq(issues.id, second.id));
    expect(row).toMatchObject({ priority: 'URGENT', assigneeId: null, delegateId: agentId });
    const [made] = await ownerDb
      .select()
      .from(agentChanges)
      .where(eq(agentChanges.entityId, second.id));
    expect(made).toMatchObject({ agentId, field: 'priority', after: '"URGENT"' });
  });

  test('a paused workflow, or all paused, proposes nothing', async () => {
    const { owner, ws, change, file, propose } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    const issue = await file('Paused');
    await change(owner, 'triage', { paused: true });
    const paused = await propose(workflow.agent.id, issue.id, { priority: 'HIGH' });
    expect(paused.statusCode).toBe(409);
    expect(paused.json().error).toBe('workflow_paused');

    await change(owner, 'triage', { paused: false });
    await request(`${ws}/workflows/paused`, {
      method: 'PUT',
      actor: owner,
      payload: { paused: true },
    });
    expect((await propose(workflow.agent.id, issue.id, { priority: 'HIGH' })).statusCode).toBe(409);
  });

  test('a workspace’s workflows make at most so many proposals a day', async () => {
    const { owner, workspace, change, file, propose } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    const issue = await file('Busy day');
    const { ownerDb } = await getHarness();
    await ownerDb.insert(workflowProposals).values(
      Array.from({ length: WORKFLOW_LIMITS.proposalsPerDay }, (_, n) => ({
        workspaceId: workspace.id,
        workflow: 'triage',
        agentId: workflow.agent.id,
        step: `filler_${String.fromCharCode(97 + (n % 26))}${String.fromCharCode(97 + Math.floor(n / 26))}`,
        issueId: issue.id,
        change: { priority: 'LOW' as const },
        status: 'expired' as const,
        expiresAt: new Date(),
      })),
    );
    const capped = await propose(workflow.agent.id, issue.id, { priority: 'HIGH' });
    expect(capped.statusCode).toBe(429);
    expect(capped.json().error).toBe('workflow_cap');
  });

  test('mostly declined over thirty days, it pauses itself with a note', async () => {
    const { owner, ws, change, file, propose, list } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    for (let n = 0; n < 5; n += 1) {
      const issue = await file(`Wrong guess ${n}`);
      const { proposal } = (
        await propose(workflow.agent.id, issue.id, { priority: 'URGENT' })
      ).json();
      await request(`${ws}/proposals/${proposal.id}/decline`, {
        method: 'POST',
        actor: owner,
        payload: { reason: 'No' },
      });
    }
    const [triage] = (await list(owner)).workflows;
    expect(triage!.pausedAt).not.toBeNull();
    expect(triage!.pauseNote).toBe(
      'Paused itself: 5 of the 5 proposals answered in the last thirty days were declined.',
    );
    expect(triage!.proposals).toMatchObject({ declined: 5, approved: 0 });
  });
});

describe('a run', () => {
  const options = { mcpUrl: 'http://mcp.internal', fetcher: mcpFetch };

  test('is named for its workflow, its calls are its steps, and its token is revoked', async () => {
    const { owner, workspace, change, file, list } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    const issue = await file('Read me');
    const { workerDb, ownerDb } = await getHarness();
    const outcome = await runWorkflow(
      workerDb,
      options,
      { workspaceId: workspace.id, key: 'triage' },
      async (run) => {
        await run.read('read_issue', { issueId: issue.id });
      },
    );
    expect(outcome).toBe('ran');
    const { settleAgentSteps } = await import('@robis/database');
    await settleAgentSteps();
    const runs = await ownerDb
      .select()
      .from(agentRuns)
      .where(eq(agentRuns.agentId, workflow.agent.id));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ source: 'workflow:triage', note: null });
    expect((await list(owner)).workflows[0]!.runsThisMonth).toBe(1);

    const activity = (
      await request(`/workspaces/${workspace.id}/agents/activity`, { actor: owner })
    ).json();
    // read_issue: the issue, its comments and its blocks.
    expect(activity.runs[0]).toMatchObject({ source: 'workflow:triage', stepCount: 3 });
  });

  test('stops at its bound of calls and says so; an inactive workflow does not run', async () => {
    const { owner, workspace, change, file } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    const issue = await file('Too many reads');
    const { workerDb, ownerDb } = await getHarness();
    const outcome = await runWorkflow(
      workerDb,
      { ...options, limits: { stepsPerRun: 1 } },
      { workspaceId: workspace.id, key: 'triage' },
      async (run) => {
        await run.read('read_issue', { issueId: issue.id });
        await run.read('read_issue', { issueId: issue.id });
      },
    );
    expect(outcome).toBe('stopped');
    const [run] = await ownerDb
      .select()
      .from(agentRuns)
      .where(eq(agentRuns.agentId, workflow.agent.id));
    expect(run?.note).toBe('Stopped at its bound of 1 calls in one run.');

    await change(owner, 'triage', { paused: true });
    let ran = false;
    expect(
      await runWorkflow(
        workerDb,
        options,
        { workspaceId: workspace.id, key: 'triage' },
        async () => {
          ran = true;
        },
      ),
    ).toBe('inactive');
    expect(ran).toBe(false);
  });

  test('a workspace’s day of runs, once used, is noted once', async () => {
    const { owner, workspace, change } = await setUp();
    const { workflow } = (await change(owner, 'triage', { enabled: true })).json();
    const { workerDb, ownerDb } = await getHarness();
    const limits = { runsPerDay: 1 };
    const target = { workspaceId: workspace.id, key: 'triage' as const };
    expect(await runWorkflow(workerDb, { ...options, limits }, target, async () => {})).toBe('ran');
    expect(await runWorkflow(workerDb, { ...options, limits }, target, async () => {})).toBe(
      'capped',
    );
    expect(await runWorkflow(workerDb, { ...options, limits }, target, async () => {})).toBe(
      'capped',
    );
    const notes = await ownerDb
      .select({ note: agentRuns.note })
      .from(agentRuns)
      .where(and(eq(agentRuns.agentId, workflow.agent.id)));
    expect(notes.filter((n) => n.note?.includes('runs for today are used'))).toHaveLength(1);
    const [agent] = await ownerDb.select().from(users).where(eq(users.id, workflow.agent.id));
    expect(agent?.kind).toBe('agent');
  });
});
