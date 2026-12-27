import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  agentHandoffs,
  auditEvents,
  comments,
  issuePullRequests,
  issues,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Handing an issue to a coding agent. Done when: a person hands an issue
 * to one of the workspace's agents, which becomes its delegate; the agent,
 * with its own token, lists it, picks it up for a brief, reports and
 * finishes, its pull request showing on the issue; a person can call it
 * off; an agent sees only hand-offs to itself in its own workspace and
 * never hands off; the asker's account going forgets who asked; and the
 * workspace export carries them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Agent = { id: string; secret: string };

async function createAgent(admin: Actor, workspaceId: string, name: string): Promise<Agent> {
  const response = await request(`/workspaces/${workspaceId}/agents`, {
    method: 'POST',
    actor: admin,
    payload: { name, role: 'MEMBER' },
  });
  if (response.statusCode !== 201) throw new Error(`agent: ${response.body}`);
  const { agent, token } = response.json();
  return { id: agent.id, secret: token.secret };
}

const as = (agent: Agent, extra: Record<string, string> = {}) => ({
  authorization: `Bearer ${agent.secret}`,
  ...extra,
});

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Web App');
  const filed = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
    method: 'POST',
    actor: owner,
    payload: {
      title: 'Fix the login redirect',
      description: 'It loops.\n\n## Acceptance criteria\n- Safari signs in',
    },
  });
  const issue = filed.json().issue as { id: string; key: string };
  const coder = await createAgent(owner, workspace.id, 'Coder');
  return { owner, workspace, project, issue, coder };
}

const handOff = (actor: Actor, workspaceId: string, issueId: string, payload: unknown) =>
  request(`/workspaces/${workspaceId}/issues/${issueId}/handoffs`, {
    method: 'POST',
    actor,
    payload,
  });

const agentPath = (workspaceId: string, rest = '') =>
  `/workspaces/${workspaceId}/agent/handoffs${rest}`;

describe('handing an issue to a coding agent', () => {
  test('runs from queued to done, with the agent as delegate and its work on the issue', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const created = await handOff(owner, workspace.id, issue.id, {
      agentId: coder.id,
      instructions: 'Start in auth/redirect.ts',
    });
    expect(created.statusCode).toBe(201);
    const handoff = created.json().handoff;
    expect(handoff).toMatchObject({
      agentId: coder.id,
      agentName: 'Coder',
      askedByName: owner.name,
      status: 'queued',
      branch: `robis/${issue.key}-fix-the-login-redirect`,
      instructions: 'Start in auth/redirect.ts',
    });

    const { db } = await getHarness();
    const [row] = await db.select().from(issues).where(eq(issues.id, issue.id));
    expect(row!.delegateId).toBe(coder.id);

    // One open hand-off per issue.
    const again = await handOff(owner, workspace.id, issue.id, { agentId: coder.id });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('handoff_open');

    const listed = await request(agentPath(workspace.id), { headers: as(coder) });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().handoffs).toEqual([
      expect.objectContaining({ id: handoff.id, issueKey: issue.key, status: 'queued' }),
    ]);

    // Not yet picked up: no report.
    const early = await request(agentPath(workspace.id, `/${handoff.id}/report`), {
      method: 'POST',
      headers: as(coder),
      payload: { note: 'Starting' },
    });
    expect(early.statusCode).toBe(409);

    const picked = await request(agentPath(workspace.id, `/${handoff.id}/pick-up`), {
      method: 'POST',
      headers: as(coder),
    });
    expect(picked.statusCode).toBe(200);
    const { brief } = picked.json();
    expect(brief.handoff.status).toBe('picked_up');
    expect(brief.issue.key).toBe(issue.key);
    expect(brief.acceptanceCriteria).toEqual(['Safari signs in']);
    expect(brief.text).toContain('Start in auth/redirect.ts');

    // Picking up again gives the brief again.
    const twice = await request(agentPath(workspace.id, `/${handoff.id}/pick-up`), {
      method: 'POST',
      headers: as(coder),
    });
    expect(twice.statusCode).toBe(200);

    const report = await request(agentPath(workspace.id, `/${handoff.id}/report`), {
      method: 'POST',
      headers: as(coder, { 'idempotency-key': 'report-key-1' }),
      payload: { note: 'Found the loop in the cookie check' },
    });
    expect(report.statusCode).toBe(201);
    const replay = await request(agentPath(workspace.id, `/${handoff.id}/report`), {
      method: 'POST',
      headers: as(coder, { 'idempotency-key': 'report-key-1' }),
      payload: { note: 'Found the loop in the cookie check' },
    });
    expect(replay.json().commentId).toBe(report.json().commentId);

    const finished = await request(agentPath(workspace.id, `/${handoff.id}/finish`), {
      method: 'POST',
      headers: as(coder),
      payload: {
        summary: 'Fixed the redirect loop',
        pullRequestUrl: 'https://github.com/acme/web/pull/42',
      },
    });
    expect(finished.statusCode).toBe(200);
    expect(finished.json().handoff).toMatchObject({
      status: 'done',
      summary: 'Fixed the redirect loop',
      pullRequestUrl: 'https://github.com/acme/web/pull/42',
    });

    const said = await db
      .select({ authorId: comments.authorId, body: comments.body })
      .from(comments)
      .where(eq(comments.issueId, issue.id));
    expect(said).toHaveLength(2);
    expect(said.every((c) => c.authorId === coder.id)).toBe(true);
    expect(said.map((c) => c.body).join('\n')).toContain('Fixed the redirect loop');

    const pulls = await db
      .select()
      .from(issuePullRequests)
      .where(eq(issuePullRequests.issueId, issue.id));
    expect(pulls).toEqual([
      expect.objectContaining({ repo: 'acme/web', number: 42, state: 'open' }),
    ]);

    // Finished is finished, and it no longer waits for the agent.
    const late = await request(agentPath(workspace.id, `/${handoff.id}/finish`), {
      method: 'POST',
      headers: as(coder),
      payload: { summary: 'Again' },
    });
    expect(late.statusCode).toBe(409);
    expect(
      (await request(agentPath(workspace.id), { headers: as(coder) })).json().handoffs,
    ).toEqual([]);

    const trail = await db
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, issue.id)));
    const types = trail.map((e) => e.eventType);
    for (const type of ['handoff.created', 'handoff.picked_up', 'handoff.finished']) {
      expect(types).toContain(type);
    }
    const made = trail.find((e) => e.eventType === 'handoff.created')!;
    expect(JSON.parse(made.payload as unknown as string)).toMatchObject({
      key: issue.key,
      agentId: coder.id,
    });

    // People see it on the issue.
    const seen = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      actor: owner,
    });
    expect(seen.json().handoffs[0]).toMatchObject({ id: handoff.id, status: 'done' });
  });

  test('a person calls it off; the agent can then neither pick it up nor report', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const { handoff } = (
      await handOff(owner, workspace.id, issue.id, { agentId: coder.id })
    ).json();
    const cancelled = await request(`/workspaces/${workspace.id}/handoffs/${handoff.id}/cancel`, {
      method: 'POST',
      actor: owner,
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().handoff.status).toBe('cancelled');
    const pick = await request(agentPath(workspace.id, `/${handoff.id}/pick-up`), {
      method: 'POST',
      headers: as(coder),
    });
    expect(pick.statusCode).toBe(409);
    const twice = await request(`/workspaces/${workspace.id}/handoffs/${handoff.id}/cancel`, {
      method: 'POST',
      actor: owner,
    });
    expect(twice.statusCode).toBe(409);
    // Called off, the issue may be handed over again.
    expect((await handOff(owner, workspace.id, issue.id, { agentId: coder.id })).statusCode).toBe(
      201,
    );
  });

  test('only a workspace agent may be chosen, and a guest may not hand off', async () => {
    const { owner, workspace, issue } = await setUp();
    const person = await createActor('Person');
    await addMember(owner, workspace.id, person, 'MEMBER');
    const toPerson = await handOff(owner, workspace.id, issue.id, { agentId: person.id });
    expect(toPerson.statusCode).toBe(400);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const coder2 = await createAgent(owner, workspace.id, 'Second coder');
    const asGuest = await handOff(guest, workspace.id, issue.id, { agentId: coder2.id });
    expect(asGuest.statusCode).toBe(403);
  });
});

describe('what an agent may do', () => {
  test('an agent cannot hand off, nor call a hand-off off', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const other = await createAgent(owner, workspace.id, 'Other');
    const byAgent = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      method: 'POST',
      headers: as(coder),
      payload: { agentId: other.id },
    });
    expect(byAgent.statusCode).toBe(403);

    const { handoff } = (
      await handOff(owner, workspace.id, issue.id, { agentId: other.id })
    ).json();
    const cancel = await request(`/workspaces/${workspace.id}/handoffs/${handoff.id}/cancel`, {
      method: 'POST',
      headers: as(coder),
    });
    expect(cancel.statusCode).toBe(403);
  });

  test('an agent sees only hand-offs to itself: another’s is not found', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const other = await createAgent(owner, workspace.id, 'Other');
    const { handoff } = (
      await handOff(owner, workspace.id, issue.id, { agentId: other.id })
    ).json();

    expect(
      (await request(agentPath(workspace.id), { headers: as(coder) })).json().handoffs,
    ).toEqual([]);
    for (const step of ['pick-up', 'report', 'finish']) {
      const tried = await request(agentPath(workspace.id, `/${handoff.id}/${step}`), {
        method: 'POST',
        headers: as(coder),
        payload:
          step === 'report' ? { note: 'x' } : step === 'finish' ? { summary: 'x' } : undefined,
      });
      expect(tried.statusCode).toBe(404);
    }
    const [row] = await (await getHarness()).db
      .select({ status: agentHandoffs.status })
      .from(agentHandoffs)
      .where(eq(agentHandoffs.id, handoff.id));
    expect(row!.status).toBe('queued');
  });

  test('another workspace’s hand-offs are out of reach, through either path', async () => {
    const a = await setUp();
    const b = await setUp();
    const { handoff } = (
      await handOff(b.owner, b.workspace.id, b.issue.id, {
        agentId: b.coder.id,
      })
    ).json();

    // Agent A's token in workspace B is no one there.
    const elsewhere = await request(agentPath(b.workspace.id), { headers: as(a.coder) });
    expect(elsewhere.statusCode).toBe(404);
    // Workspace B's hand-off, asked for through workspace A, is not found.
    const through = await request(agentPath(a.workspace.id, `/${handoff.id}/pick-up`), {
      method: 'POST',
      headers: as(a.coder),
    });
    expect(through.statusCode).toBe(404);
    const cancel = await request(`/workspaces/${a.workspace.id}/handoffs/${handoff.id}/cancel`, {
      method: 'POST',
      actor: a.owner,
    });
    expect(cancel.statusCode).toBe(404);
  });

  test('a person may not use the agent’s routes', async () => {
    const { owner, workspace } = await setUp();
    expect((await request(agentPath(workspace.id), { actor: owner })).statusCode).toBe(403);
  });
});

describe('personal data', () => {
  test('the asker’s account going forgets who asked, and keeps the hand-off', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const asker = await createActor('Asker');
    await addMember(owner, workspace.id, asker, 'MEMBER');
    const { handoff } = (
      await handOff(asker, workspace.id, issue.id, { agentId: coder.id })
    ).json();
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: asker,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const [row] = await (await getHarness()).db
      .select({ askedBy: agentHandoffs.askedBy, status: agentHandoffs.status })
      .from(agentHandoffs)
      .where(eq(agentHandoffs.id, handoff.id));
    expect(row).toEqual({ askedBy: null, status: 'queued' });
    const seen = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      actor: owner,
    });
    expect(seen.json().handoffs[0].askedByName).toBeNull();
  });

  test('the workspace export carries its hand-offs', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    await handOff(owner, workspace.id, issue.id, {
      agentId: coder.id,
      instructions: 'Exported words',
    });
    const asked = await request(`/workspaces/${workspace.id}/exports`, {
      method: 'POST',
      actor: owner,
    });
    expect(asked.statusCode).toBe(202);
    const exportId = asked.json().export.id as string;
    const { db } = await getHarness();
    const storage = localDiskStorage(MEDIA_ROOT);
    await runApiJobs(
      db,
      'test-runner',
      { error() {} },
      {
        [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, storage, payload),
      },
    );
    const link = await request(`/workspaces/${workspace.id}/exports/${exportId}/link`, {
      method: 'POST',
      actor: owner,
    });
    const got = await request((link.json().url as string).replace(/^\/api/, ''), { actor: owner });
    const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
    const handoffs = entries.find((e) => e.name === 'agent-handoffs.jsonl');
    expect(new TextDecoder().decode(handoffs!.data)).toContain('Exported words');
  });
});
