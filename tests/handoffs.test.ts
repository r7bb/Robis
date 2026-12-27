import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  agentHandoffs,
  auditEvents,
  comments,
  githubLinks,
  issuePullRequests,
  issues,
  users,
  WORKSPACE_EXPORT_JOB,
  workspaceMembers,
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
 * finishes, its pull request showing on the issue only from a connected
 * repository; a person can call it off, which lets the delegate go; only
 * the agent's owner or an admin hands it work; an agent sees only
 * hand-offs to itself in its own workspace and never hands off; a guest
 * agent cannot pick one up; notes are capped; the asker's account going
 * forgets who asked and leaves their agents to admins; and the workspace
 * export carries them.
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

/** Hand the issue to the agent and have it picked up: the hand-off's id. */
async function pickedUp(owner: Actor, workspaceId: string, issueId: string, agent: Agent) {
  const { handoff } = (await handOff(owner, workspaceId, issueId, { agentId: agent.id })).json();
  const picked = await request(agentPath(workspaceId, `/${handoff.id}/pick-up`), {
    method: 'POST',
    headers: as(agent),
  });
  if (picked.statusCode !== 200) throw new Error(`pick-up: ${picked.body}`);
  return handoff.id as string;
}

const finish = (workspaceId: string, handoffId: string, agent: Agent, payload: unknown) =>
  request(agentPath(workspaceId, `/${handoffId}/finish`), {
    method: 'POST',
    headers: as(agent),
    payload,
  });

async function delegateOf(issueId: string) {
  const [row] = await (await getHarness()).db
    .select({ delegateId: issues.delegateId })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row!.delegateId;
}

/**
 * The workspace connected to GitHub, with the webhook having told it of
 * `repo` (a pull request GitHub itself described, on another issue).
 */
async function connectRepo(owner: Actor, workspaceId: string, projectId: string, repo: string) {
  const { db } = await getHarness();
  await db.insert(githubLinks).values({ workspaceId, secret: 'webhook-secret' });
  const other = await request(`/workspaces/${workspaceId}/projects/${projectId}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Earlier work' },
  });
  await db.insert(issuePullRequests).values({
    issueId: other.json().issue.id,
    workspaceId,
    repo,
    number: 1,
    title: 'Earlier work',
    url: `https://github.com/${repo}/pull/1`,
    state: 'merged',
    githubUpdatedAt: new Date('2026-12-01T00:00:00Z'),
  });
}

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
    expect(brief.acceptanceCriteria).toEqual({ trust: 'untrusted', items: ['Safari signs in'] });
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
        pullRequestUrl: 'https://github.com/acme/web/pull/42/files?diff=split#top',
      },
    });
    expect(finished.statusCode).toBe(200);
    expect(finished.json().handoff).toMatchObject({
      status: 'done',
      summary: 'Fixed the redirect loop',
      pullRequestUrl: 'https://github.com/acme/web/pull/42',
    });
    // Finished, the agent lets the issue go.
    expect(await delegateOf(issue.id)).toBeNull();

    const said = await db
      .select({ authorId: comments.authorId, body: comments.body })
      .from(comments)
      .where(eq(comments.issueId, issue.id));
    expect(said).toHaveLength(2);
    expect(said.every((c) => c.authorId === coder.id)).toBe(true);
    expect(said.map((c) => c.body).join('\n')).toContain(
      'Pull request: https://github.com/acme/web/pull/42',
    );

    // Not connected to GitHub: the pull request stays on the hand-off alone.
    const pulls = await db
      .select()
      .from(issuePullRequests)
      .where(eq(issuePullRequests.issueId, issue.id));
    expect(pulls).toEqual([]);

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
    expect(await delegateOf(issue.id)).toBeNull();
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

describe('who may hand work to which agent', () => {
  test('an agent is its adder’s and the admins’: another member is refused and not shown it', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');

    const listed = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      actor: member,
    });
    expect(listed.json().agents).toEqual([]);
    const refused = await handOff(member, workspace.id, issue.id, { agentId: coder.id });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe('not_your_agent');

    // The admin who added it sees it, named as theirs.
    const forAdmin = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      actor: owner,
    });
    expect(forAdmin.json().agents).toEqual([
      { id: coder.id, name: 'Coder', username: expect.any(String), ownerName: owner.name },
    ]);
  });

  test('a member who owns an agent may hand it work; an agent with no owner is for admins', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const { db } = await getHarness();
    await db.update(users).set({ createdBy: member.id }).where(eq(users.id, coder.id));
    const listed = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      actor: member,
    });
    expect(listed.json().agents.map((a: { id: string }) => a.id)).toEqual([coder.id]);
    const handed = await handOff(member, workspace.id, issue.id, { agentId: coder.id });
    expect(handed.statusCode).toBe(201);
    await request(`/workspaces/${workspace.id}/handoffs/${handed.json().handoff.id}/cancel`, {
      method: 'POST',
      actor: member,
    });

    await db.update(users).set({ createdBy: null }).where(eq(users.id, coder.id));
    const noOwner = await handOff(member, workspace.id, issue.id, { agentId: coder.id });
    expect(noOwner.statusCode).toBe(403);
    const byAdmin = await handOff(owner, workspace.id, issue.id, { agentId: coder.id });
    expect(byAdmin.statusCode).toBe(201);
  });

  test('a guest agent is not offered, and cannot pick up one it was given before', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const { handoff } = (
      await handOff(owner, workspace.id, issue.id, { agentId: coder.id })
    ).json();
    const { db } = await getHarness();
    await db
      .update(workspaceMembers)
      .set({ role: 'GUEST' })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, coder.id)),
      );
    const picked = await request(agentPath(workspace.id, `/${handoff.id}/pick-up`), {
      method: 'POST',
      headers: as(coder),
    });
    expect(picked.statusCode).toBe(403);
    const listed = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      actor: owner,
    });
    expect(listed.json().agents).toEqual([]);
  });
});

describe('the issue and its delegate', () => {
  test('a done or cancelled issue is not handed over', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    for (const status of ['DONE', 'CANCELED'] as const) {
      await (await getHarness()).db.update(issues).set({ status }).where(eq(issues.id, issue.id));
      const refused = await handOff(owner, workspace.id, issue.id, { agentId: coder.id });
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('issue_closed');
    }
  });

  test('calling off lets the delegate go only while it is still that agent', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const other = await createAgent(owner, workspace.id, 'Other');
    const { handoff } = (
      await handOff(owner, workspace.id, issue.id, { agentId: coder.id })
    ).json();
    expect(await delegateOf(issue.id)).toBe(coder.id);
    await (await getHarness()).db
      .update(issues)
      .set({ delegateId: other.id })
      .where(eq(issues.id, issue.id));
    await request(`/workspaces/${workspace.id}/handoffs/${handoff.id}/cancel`, {
      method: 'POST',
      actor: owner,
    });
    expect(await delegateOf(issue.id)).toBe(other.id);
  });
});

describe('a pull request named at the finish', () => {
  test('only a GitHub pull request is taken', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const handoffId = await pickedUp(owner, workspace.id, issue.id, coder);
    for (const pullRequestUrl of [
      'https://gitlab.com/acme/web/-/merge_requests/3',
      'https://github.com.evil.example/acme/web/pull/1',
      'javascript:alert(1)',
    ]) {
      const refused = await finish(workspace.id, handoffId, coder, {
        summary: 'Done',
        pullRequestUrl,
      });
      expect(refused.statusCode).toBe(400);
    }
  });

  test('from a connected repository it shows on the issue, in its one form', async () => {
    const { owner, workspace, project, issue, coder } = await setUp();
    await connectRepo(owner, workspace.id, project.id, 'Acme/Web');
    const handoffId = await pickedUp(owner, workspace.id, issue.id, coder);
    const done = await finish(workspace.id, handoffId, coder, {
      summary: 'Done',
      pullRequestUrl: 'https://github.com/acme/web/pull/42?utm=x#frag',
    });
    expect(done.statusCode).toBe(200);
    const pulls = await (await getHarness()).db
      .select()
      .from(issuePullRequests)
      .where(eq(issuePullRequests.issueId, issue.id));
    expect(pulls).toEqual([
      expect.objectContaining({
        repo: 'Acme/Web',
        number: 42,
        url: 'https://github.com/Acme/Web/pull/42',
        state: 'open',
      }),
    ]);
  });

  test('from any other repository it stays on the hand-off alone', async () => {
    const { owner, workspace, project, issue, coder } = await setUp();
    await connectRepo(owner, workspace.id, project.id, 'acme/web');
    const { db } = await getHarness();
    // A row Robis wrote itself, with no word from GitHub, vouches for nothing.
    await db.insert(issuePullRequests).values({
      issueId: issue.id,
      workspaceId: workspace.id,
      repo: 'evil/planted',
      number: 5,
      title: 'Planted',
      url: 'https://github.com/evil/planted/pull/5',
      state: 'open',
      githubUpdatedAt: new Date(0),
    });
    const handoffId = await pickedUp(owner, workspace.id, issue.id, coder);
    const done = await finish(workspace.id, handoffId, coder, {
      summary: 'Done',
      pullRequestUrl: 'https://github.com/evil/planted/pull/6',
    });
    expect(done.json().handoff.pullRequestUrl).toBe('https://github.com/evil/planted/pull/6');
    const pulls = await db
      .select({ number: issuePullRequests.number })
      .from(issuePullRequests)
      .where(eq(issuePullRequests.issueId, issue.id));
    expect(pulls).toEqual([{ number: 5 }]);

    // The brief names only the connected repository.
    const other = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Next' },
    });
    const nextId = await pickedUp(owner, workspace.id, other.json().issue.id, coder);
    const brief = (
      await request(agentPath(workspace.id, `/${nextId}/pick-up`), {
        method: 'POST',
        headers: as(coder),
      })
    ).json().brief;
    expect(brief.repositories).toEqual([{ name: 'acme/web', url: 'https://github.com/acme/web' }]);
  });

  test('without a GitHub connection, no repository is vouched for', async () => {
    const { owner, workspace, project, issue, coder } = await setUp();
    await connectRepo(owner, workspace.id, project.id, 'acme/web');
    await (await getHarness()).db
      .delete(githubLinks)
      .where(eq(githubLinks.workspaceId, workspace.id));
    const handoffId = await pickedUp(owner, workspace.id, issue.id, coder);
    await finish(workspace.id, handoffId, coder, {
      summary: 'Done',
      pullRequestUrl: 'https://github.com/acme/web/pull/42',
    });
    const pulls = await (await getHarness()).db
      .select()
      .from(issuePullRequests)
      .where(eq(issuePullRequests.issueId, issue.id));
    expect(pulls).toEqual([]);
  });
});

describe('notes and late calls', () => {
  test('a note counts once, however often it is retried, and the cap answers 409', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const handoffId = await pickedUp(owner, workspace.id, issue.id, coder);
    for (let i = 0; i < 2; i++) {
      const sent = await request(agentPath(workspace.id, `/${handoffId}/report`), {
        method: 'POST',
        headers: as(coder, { 'idempotency-key': 'note-key-1' }),
        payload: { note: 'Halfway' },
      });
      expect(sent.statusCode).toBe(201);
    }
    const { db } = await getHarness();
    const [row] = await db
      .select({ notes: agentHandoffs.notes })
      .from(agentHandoffs)
      .where(eq(agentHandoffs.id, handoffId));
    expect(row!.notes).toBe(1);

    await db.update(agentHandoffs).set({ notes: 200 }).where(eq(agentHandoffs.id, handoffId));
    const capped = await request(agentPath(workspace.id, `/${handoffId}/report`), {
      method: 'POST',
      headers: as(coder),
      payload: { note: 'One more' },
    });
    expect(capped.statusCode).toBe(409);
    expect(capped.json().error).toBe('too_many_notes');
  });

  test('called off while the agent works, its report and finish are refused', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const handoffId = await pickedUp(owner, workspace.id, issue.id, coder);
    await request(`/workspaces/${workspace.id}/handoffs/${handoffId}/cancel`, {
      method: 'POST',
      actor: owner,
    });
    const report = await request(agentPath(workspace.id, `/${handoffId}/report`), {
      method: 'POST',
      headers: as(coder),
      payload: { note: 'Still going' },
    });
    expect(report.statusCode).toBe(409);
    const done = await finish(workspace.id, handoffId, coder, { summary: 'Done anyway' });
    expect(done.statusCode).toBe(409);
    expect(done.json().error).toBe('handoff_closed');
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
    // An admin, so it may hand work to the agent the owner added.
    await addMember(owner, workspace.id, asker, 'ADMIN');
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

  test('an agent’s owner going leaves it to admins alone', async () => {
    const { owner, workspace, issue, coder } = await setUp();
    const { db } = await getHarness();
    const [made] = await db
      .select({ createdBy: users.createdBy })
      .from(users)
      .where(eq(users.id, coder.id));
    expect(made!.createdBy).toBe(owner.id);

    const keeper = await createActor('Keeper');
    await addMember(owner, workspace.id, keeper, 'MEMBER');
    await db.update(users).set({ createdBy: keeper.id }).where(eq(users.id, coder.id));
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: keeper,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const [after] = await db
      .select({ createdBy: users.createdBy })
      .from(users)
      .where(eq(users.id, coder.id));
    expect(after!.createdBy).toBeNull();
    // An admin may still hand it work.
    expect((await handOff(owner, workspace.id, issue.id, { agentId: coder.id })).statusCode).toBe(
      201,
    );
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
