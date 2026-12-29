import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, eraseSubject, verifyAuditTrail } from '@robis/database';
import { and, desc, eq } from 'drizzle-orm';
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
 * Issue changes record their new values (Rewind, R1): every enumerated
 * field, read back from the trail. Never a description's words. The person
 * an issue is given to is kept beside the event, in its personal fields,
 * so erasing them leaves the chain verifying and the issue given to "a
 * former member".
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Payload = { values?: Record<string, unknown>; personal?: string[]; [key: string]: unknown };

async function made<T>(actor: Actor, url: string, payload: object, key: string): Promise<T> {
  const response = await request(url, { method: 'POST', actor, payload });
  expect(response.statusCode).toBe(201);
  return response.json()[key] as T;
}

/** The newest trail event about one issue, as stored. */
async function lastEventOf(workspaceId: string, issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.entityId, issueId)))
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  return { ...row!, body: JSON.parse(row!.payload) as Payload };
}

async function world() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const cycle = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/cycles`,
    { name: 'Cycle 1', startsOn: day(-1), endsOn: day(10), timeZone: 'UTC' },
    'cycle',
  );
  const milestone = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/milestones`,
    { name: 'Beta', targetOn: day(20) },
    'milestone',
  );
  const release = await made<{ id: string }>(owner, `${ws}/releases`, { name: '1.0' }, 'release');
  const state = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/states`,
    { category: 'IN_PROGRESS', name: 'Waiting', colour: 'sky' },
    'state',
  );
  const label = await made<{ id: string }>(
    owner,
    `${ws}/labels`,
    { name: 'Bug', colour: 'sky' },
    'label',
  );
  const parent = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/issues`,
    { title: 'Parent' },
    'issue',
  );
  return { owner, ana, workspace, ws, project, cycle, milestone, release, state, label, parent };
}

const patch = async (actor: Actor, ws: string, issueId: string, payload: object) => {
  const response = await request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });
  expect(response.statusCode).toBe(200);
};

describe('a new issue', () => {
  test('records what it was filed with, the person given it beside the event', async () => {
    const { owner, ana, workspace, ws, project } = await world();
    const issue = await made<{ id: string }>(
      owner,
      `${ws}/projects/${project.id}/issues`,
      {
        title: 'Pricing page',
        description: 'Secret plans for the launch',
        priority: 'HIGH',
        assigneeId: ana.id,
        dueOn: '2030-01-10',
        estimateMinutes: 90,
      },
      'issue',
    );
    const event = await lastEventOf(workspace.id, issue.id);
    expect(event.eventType).toBe('issue.created');
    expect(event.body.projectId).toBe(project.id);
    expect(event.body.values).toMatchObject({
      status: 'TODO',
      stateId: null,
      priority: 'HIGH',
      dueOn: '2030-01-10',
      estimateMinutes: 90,
      cycleId: null,
      milestoneId: null,
      releaseId: null,
      parentId: null,
    });
    expect(event.body.personal).toEqual(['assigneeId']);
    // Who, only beside the event, about them, and never the description.
    expect(event.payload).not.toContain(ana.id);
    expect(event.payload).not.toContain('Secret plans');
    expect(JSON.parse(event.personal!)).toEqual({ assigneeId: ana.id });
    expect(event.personalSubjectId).toBe(ana.id);
  });
});

describe('an edit', () => {
  test('records the new value of each enumerated field it touches', async () => {
    const { owner, ana, workspace, ws, project, cycle, milestone, release, state, parent } =
      await world();
    const issue = await made<{ id: string }>(
      owner,
      `${ws}/projects/${project.id}/issues`,
      { title: 'Edit me' },
      'issue',
    );
    const cases: [object, Record<string, unknown>][] = [
      [{ priority: 'URGENT' }, { priority: 'URGENT' }],
      [{ status: 'IN_PROGRESS' }, { status: 'IN_PROGRESS' }],
      [{ stateId: state.id }, { stateId: state.id, status: 'IN_PROGRESS' }],
      [{ dueOn: '2030-02-01' }, { dueOn: '2030-02-01' }],
      [{ estimateMinutes: 45 }, { estimateMinutes: 45 }],
      [{ cycleId: cycle.id }, { cycleId: cycle.id }],
      [{ milestoneId: milestone.id }, { milestoneId: milestone.id }],
      [{ releaseId: release.id }, { releaseId: release.id }],
      [{ parentId: parent.id }, { parentId: parent.id }],
      [{ position: 'a5' }, { position: 'a5' }],
      [{ title: 'Edited' }, { title: 'Edited' }],
      [
        { dueOn: null, cycleId: null },
        { dueOn: null, cycleId: null },
      ],
    ];
    for (const [change, values] of cases) {
      await patch(owner, ws, issue.id, change);
      const event = await lastEventOf(workspace.id, issue.id);
      expect(event.body.values).toEqual(values);
      expect(event.body.personal).toBeUndefined();
      expect(event.personal).toBeNull();
    }

    await patch(owner, ws, issue.id, { assigneeId: ana.id });
    const given = await lastEventOf(workspace.id, issue.id);
    expect(given.body.values).toEqual({});
    expect(given.body.personal).toEqual(['assigneeId']);
    expect(JSON.parse(given.personal!)).toEqual({ assigneeId: ana.id });
    expect(given.payload).not.toContain(ana.id);

    await patch(owner, ws, issue.id, { assigneeId: null });
    const taken = await lastEventOf(workspace.id, issue.id);
    expect(taken.body.values).toEqual({ assigneeId: null });
    expect(taken.personal).toBeNull();
  });

  test('a description is never copied, only named as changed', async () => {
    const { owner, workspace, ws, project } = await world();
    const issue = await made<{ id: string }>(
      owner,
      `${ws}/projects/${project.id}/issues`,
      { title: 'Words' },
      'issue',
    );
    await patch(owner, ws, issue.id, { description: 'Private words about a customer' });
    const event = await lastEventOf(workspace.id, issue.id);
    expect(event.body.fields).toEqual(['description']);
    expect(event.body.values).toEqual({});
    expect(event.payload).not.toContain('Private words');
  });

  test('labels are recorded by name and by id', async () => {
    const { owner, workspace, ws, label, parent } = await world();
    const response = await request(`${ws}/issues/${parent.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [label.id] },
    });
    expect(response.statusCode).toBe(200);
    const event = await lastEventOf(workspace.id, parent.id);
    expect(event.eventType).toBe('issue.labels_changed');
    expect(event.body).toMatchObject({ labels: ['Bug'], labelIds: [label.id] });
  });

  test('an agent’s edit records it as the delegate', async () => {
    const { owner, workspace, ws, parent } = await world();
    const created = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Change bot', role: 'MEMBER' },
    });
    const { agent, token } = created.json();
    const response = await request(`${ws}/issues/${parent.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token.secret}` },
      payload: { priority: 'LOW' },
    });
    expect(response.statusCode).toBe(200);
    const event = await lastEventOf(workspace.id, parent.id);
    expect(event.body.values).toEqual({ priority: 'LOW', delegateId: agent.id });
  });
});

describe('erasing the person given an issue', () => {
  test('leaves the chain verifying and the issue given to a former member', async () => {
    const { owner, ana, workspace, ws, project } = await world();
    const issue = await made<{ id: string }>(
      owner,
      `${ws}/projects/${project.id}/issues`,
      { title: 'Theirs', assigneeId: ana.id },
      'issue',
    );
    await patch(owner, ws, issue.id, { priority: 'HIGH' });
    const { db, eraserDb } = await getHarness();

    const before = await request(
      `${ws}/projects/${project.id}/rewind?at=${encodeURIComponent(new Date().toISOString())}`,
      { actor: owner },
    );
    expect(before.statusCode).toBe(200);
    const named = before.json().issues.find((card: { id: string }) => card.id === issue.id);
    expect(named.assignee).toEqual({ kind: 'person', id: ana.id });

    const erased = await eraseSubject(eraserDb, ana.id);
    expect(erased.auditEventsErased).toBeGreaterThan(0);
    expect((await verifyAuditTrail(db, workspace.id, { full: true })).ok).toBe(true);

    const after = await request(
      `${ws}/projects/${project.id}/rewind?at=${encodeURIComponent(new Date().toISOString())}`,
      { actor: owner },
    );
    const body = after.json();
    expect(body.verify.ok).toBe(true);
    const card = body.issues.find((each: { id: string }) => each.id === issue.id);
    expect(card.assignee).toEqual({ kind: 'former' });
    expect(card.priority).toBe('HIGH');
    expect(after.body).not.toContain(ana.id);
  });
});
