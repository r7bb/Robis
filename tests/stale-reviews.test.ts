import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  agentRuns,
  auditEvents,
  comments,
  issuePullRequests,
  issues,
  notifications,
  reviewChases,
  workflows,
} from '@robis/database';
import {
  type Candidate,
  type ChaseRecord,
  chaseText,
  planChases,
  scanStaleReviews,
  workingDaysSince,
} from '@robis/worker/workflow-stale-reviews';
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
} from './harness.ts';
import { mcpFetch } from './mcp-harness.ts';

/**
 * The stale review chaser (agent workflows, slice 4): once a day, for an
 * issue waiting in review (or with an open pull request) unchanged for
 * three working days, a nudge to the assignee; on day 5 a comment naming
 * them; on day 7 an inbox entry for the board's approver. Each once in a
 * spell, one chase per issue in three days, five a person a day, and it
 * starts again when the issue moves.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const options = { mcpUrl: 'http://mcp.internal', fetcher: mcpFetch };
const utc = (text: string) => new Date(`${text}T10:00:00Z`);

/** A moment today within the look's hours, never in the past (a run's token must still be good). */
function lookTime() {
  const now = new Date();
  if (now.getUTCHours() >= 9) return now;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 9, 30));
}

describe('working days', () => {
  test('count Monday to Friday after the change, up to today', () => {
    // Monday 2026-12-07 to Thursday the 10th: Tuesday, Wednesday, Thursday.
    expect(workingDaysSince(utc('2026-12-07'), utc('2026-12-10'))).toBe(3);
    // Friday to Monday: the weekend does not count.
    expect(workingDaysSince(utc('2026-12-11'), utc('2026-12-14'))).toBe(1);
    expect(workingDaysSince(utc('2026-12-11'), utc('2026-12-16'))).toBe(3);
    expect(workingDaysSince(utc('2026-12-11'), utc('2026-12-11'))).toBe(0);
  });
});

describe('the plan', () => {
  const sam = { id: 'sam', name: 'Sam', username: 'sam' };
  const mia = { id: 'mia', name: 'Mia' };
  const now = utc('2026-12-17'); // A Thursday.
  const candidate = (id: string, changed: string, extra: Partial<Candidate> = {}): Candidate => ({
    issueId: id,
    issueKey: `WEB-${id}`,
    title: `Issue ${id}`,
    projectId: 'p',
    spellFrom: utc(changed),
    inReview: true,
    openPullRequest: false,
    assignee: sam,
    approver: mia,
    ...extra,
  });
  type Stage = 'nudge' | 'comment' | 'approver';
  const none: ChaseRecord = { done: new Map(), lastChasedAt: new Map(), sentToday: new Map() };

  test('nothing before three working days; a nudge first, whatever the day', () => {
    expect(planChases([candidate('a', '2026-12-15')], none, now)).toEqual([]);
    const [first] = planChases([candidate('a', '2026-12-01')], none, now);
    expect(first).toMatchObject({ stage: 'nudge', personId: 'sam' });
  });

  test('then the comment from day 5, and the approver from day 7, each once a spell', () => {
    const old = candidate('a', '2026-12-01');
    const after = (stages: Stage[]): ChaseRecord => ({
      ...none,
      done: new Map([['a', new Set(stages)]]),
    });
    expect(planChases([old], after(['nudge']), now)[0]).toMatchObject({ stage: 'comment' });
    expect(planChases([old], after(['nudge', 'comment']), now)[0]).toMatchObject({
      stage: 'approver',
      personId: 'mia',
    });
    expect(planChases([old], after(['nudge', 'comment', 'approver']), now)).toEqual([]);
    // Day 4: the comment is not due yet.
    expect(planChases([candidate('a', '2026-12-11')], after(['nudge']), now)).toEqual([]);
  });

  test('one chase per issue in three days', () => {
    const record = {
      ...none,
      lastChasedAt: new Map([['a', new Date(now.getTime() - 2 * DAY_MS)]]),
    };
    expect(planChases([candidate('a', '2026-12-01')], record, now)).toEqual([]);
  });

  test('five a person a day, counting what they were sent today', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => candidate(id, '2026-12-01'));
    expect(planChases(many, none, now)).toHaveLength(5);
    const busy = { ...none, sentToday: new Map([['sam', 4]]) };
    expect(planChases(many, busy, now)).toHaveLength(1);
  });

  test('with nobody assigned it goes to the approver on day 7; with no approver, it stops', () => {
    const lonely = candidate('a', '2026-12-01', { assignee: null });
    expect(planChases([lonely], none, now)[0]).toMatchObject({ stage: 'approver' });
    expect(planChases([candidate('a', '2026-12-11', { assignee: null })], none, now)).toEqual([]);
    expect(planChases([{ ...lonely, approver: null }], none, now)).toEqual([]);
  });

  test('the comment names the assignee by username, and says it stops when the issue moves', () => {
    const [item] = planChases(
      [candidate('a', '2026-12-01', { openPullRequest: true })],
      { ...none, done: new Map([['a', new Set<Stage>(['nudge'])]]) },
      now,
    );
    const text = chaseText(item!);
    expect(text).toStartWith(
      '@sam, this has been in review for 12 working days with no change, its pull request still open.',
    );
    expect(text).toContain('It stops once the issue moves.');
  });
});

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
  const turnOn = async () => {
    await request(`${ws}/workflows/stale_reviews`, {
      method: 'PATCH',
      actor: owner,
      payload: { enabled: true },
    });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ agentId: workflows.agentId })
      .from(workflows)
      .where(eq(workflows.workspaceId, workspace.id));
    return row!.agentId!;
  };
  /** An issue as it stood `daysAgo` days ago, and has not changed since. */
  const waiting = async (title: string, daysAgo: number, status = 'IN_REVIEW') => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, assigneeId: sam.id, status },
    });
    const issue = made.json().issue as { id: string };
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ updatedAt: new Date(Date.now() - daysAgo * DAY_MS) })
      .where(eq(issues.id, issue.id));
    return issue.id;
  };
  return { owner, sam, mia, guest, workspace, project, ws, turnOn, waiting };
}

/** Let the next look run as if it were tomorrow: today's run forgotten, the last chase days back. */
async function nextDay(workspaceId: string) {
  const { ownerDb } = await getHarness();
  await ownerDb.delete(agentRuns).where(eq(agentRuns.workspaceId, workspaceId));
  await ownerDb
    .update(reviewChases)
    .set({ createdAt: new Date(Date.now() - 4 * DAY_MS) })
    .where(eq(reviewChases.workspaceId, workspaceId));
}

const chasesFor = async (userId: string) => {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'review_chase')));
};

describe('who approves on each board', () => {
  test('members read it; only admins name someone, never a guest', async () => {
    const { owner, sam, mia, guest, project, ws } = await setUp();
    const set = (actor: typeof owner, userId: string | null) =>
      request(`${ws}/workflows/approvers/${project.id}`, {
        method: 'PUT',
        actor,
        payload: { userId },
      });
    expect((await set(sam, mia.id)).statusCode).toBe(403);
    expect((await set(owner, guest.id)).statusCode).toBe(400);
    const named = await set(owner, mia.id);
    expect(named.statusCode).toBe(200);
    expect(named.json().board.approver).toEqual({ id: mia.id, name: mia.name });

    const read = await request(`${ws}/workflows/approvers`, { actor: sam });
    expect(read.json().boards).toEqual([
      expect.objectContaining({ projectId: project.id, approver: { id: mia.id, name: mia.name } }),
    ]);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, project.id));
    expect(trail.map((row) => row.eventType)).toContain('project.workflow_approver_set');
  });
});

describe('a day’s look', () => {
  test('nudges, then comments, then tells the approver, once each, as the workflow', async () => {
    const setup = await setUp();
    const agentId = await setup.turnOn();
    await request(`${setup.ws}/workflows/approvers/${setup.project.id}`, {
      method: 'PUT',
      actor: setup.owner,
      payload: { userId: setup.mia.id },
    });
    const issueId = await setup.waiting('Review the login page', 12);
    const { workerDb, ownerDb } = await getHarness();

    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(1);
    const runs = await ownerDb.select().from(agentRuns).where(eq(agentRuns.agentId, agentId));
    expect(runs.map((run) => run.source)).toEqual(['workflow:stale_reviews']);
    const [nudge] = await chasesFor(setup.sam.id);
    expect(nudge).toMatchObject({ actorId: agentId, entityId: issueId });
    expect(JSON.parse(nudge!.payload as unknown as string).body).toContain('in review for');
    // Once a day: a second look today does nothing.
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(0);

    await nextDay(setup.workspace.id);
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(1);
    const [comment] = await ownerDb.select().from(comments).where(eq(comments.issueId, issueId));
    expect(comment).toMatchObject({ authorId: agentId });
    expect(comment!.body).toStartWith(`@${setup.sam.username}, this has been in review`);

    await nextDay(setup.workspace.id);
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(1);
    expect(await chasesFor(setup.mia.id)).toHaveLength(1);

    // Every step said: nothing more in this spell.
    await nextDay(setup.workspace.id);
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(0);
  });

  test('stops when the issue moves, and starts its spell again', async () => {
    const setup = await setUp();
    await setup.turnOn();
    const issueId = await setup.waiting('Moves along', 12);
    const { workerDb } = await getHarness();
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(1);

    await request(`${setup.ws}/issues/${issueId}`, {
      method: 'PATCH',
      actor: setup.sam,
      payload: { title: 'Moves along, retitled' },
    });
    await nextDay(setup.workspace.id);
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(0);
  });

  test('chases an open pull request on an issue in progress, not one done', async () => {
    const setup = await setUp();
    await setup.turnOn();
    const inProgress = await setup.waiting('Branch waiting', 12, 'IN_PROGRESS');
    const done = await setup.waiting('Shipped', 12, 'DONE');
    const quiet = await setup.waiting('No pull request', 12, 'IN_PROGRESS');
    const { workerDb, ownerDb } = await getHarness();
    for (const [n, issueId] of [inProgress, done].entries()) {
      await ownerDb.insert(issuePullRequests).values({
        issueId,
        workspaceId: setup.workspace.id,
        repo: 'robis/web',
        number: n + 1,
        title: 'A pull request',
        url: `https://github.com/robis/web/pull/${n + 1}`,
        state: 'open',
        githubUpdatedAt: new Date(),
      });
    }
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(1);
    const [nudge] = await chasesFor(setup.sam.id);
    expect(nudge!.entityId).toBe(inProgress);
    expect(JSON.parse(nudge!.payload as unknown as string).body).toContain(
      'with its pull request open',
    );
    expect([done, quiet]).not.toContain(nudge!.entityId);
  });

  test('five nudges a person a day, the oldest first', async () => {
    const setup = await setUp();
    await setup.turnOn();
    const ids: string[] = [];
    for (let n = 0; n < 6; n += 1) ids.push(await setup.waiting(`Waiting ${n}`, 12 - n));
    const { workerDb, ownerDb } = await getHarness();
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(5);
    const chased = await ownerDb
      .select({ issueId: reviewChases.issueId })
      .from(reviewChases)
      .where(inArray(reviewChases.issueId, ids));
    expect(chased.map((row) => row.issueId).sort()).toEqual(ids.slice(0, 5).sort());
  });

  test('nothing while the workflow is off or paused', async () => {
    const setup = await setUp();
    await setup.waiting('Nobody chases', 12);
    const { workerDb } = await getHarness();
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(0);
    await setup.turnOn();
    await request(`${setup.ws}/workflows/stale_reviews`, {
      method: 'PATCH',
      actor: setup.owner,
      payload: { paused: true },
    });
    expect(await scanStaleReviews(workerDb, options, lookTime())).toBe(0);
    expect(await chasesFor(setup.sam.id)).toEqual([]);
  });
});
