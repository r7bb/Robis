import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { automationRuns, comments, issues } from '@robis/database';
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
 * Trying a rule before saving it: which issues it would have acted on in
 * the last two weeks, judged by the conditions a saved rule uses, with
 * nothing changed. Only those who manage rules may try one.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  return { owner, workspace, project };
}

async function file(owner: Actor, workspaceId: string, projectId: string, fields = {}) {
  const made = await request(`/workspaces/${workspaceId}/projects/${projectId}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Login is broken', ...fields },
  });
  return made.json().issue as { id: string; key: string };
}

const tryRule = (actor: Actor, workspaceId: string, payload: Record<string, unknown>) =>
  request(`/workspaces/${workspaceId}/automations/preview`, {
    method: 'POST',
    actor,
    payload,
  });

describe('trying a rule', () => {
  test('names the issues a new-issue rule would have acted on, newest first', async () => {
    const { owner, workspace, project } = await setUp();
    const first = await file(owner, workspace.id, project.id, { priority: 'URGENT' });
    await file(owner, workspace.id, project.id, { priority: 'LOW' });
    const third = await file(owner, workspace.id, project.id, {
      priority: 'URGENT',
      title: 'Payments fail',
    });
    const res = await tryRule(owner, workspace.id, {
      trigger: 'issue.created',
      conditions: [{ field: 'priority', op: 'is', value: 'URGENT' }],
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.days).toBe(14);
    expect(body.seen).toBe(3);
    expect(body.matched).toBe(2);
    expect(body.partial).toBe(false);
    expect(body.issues.map((i: { id: string }) => i.id)).toEqual([third.id, first.id]);
    expect(body.issues[0].title).toBe('Payments fail');
    expect(body.issues[0].key).toMatch(/^[A-Z]+-\d+$/);
  });

  test('a status change is judged at the status it moved to', async () => {
    const { owner, workspace, project } = await setUp();
    const issue = await file(owner, workspace.id, project.id);
    const move = (status: string) =>
      request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
        method: 'PATCH',
        actor: owner,
        payload: { status },
      });
    await move('IN_REVIEW');
    await move('DONE');
    const res = await tryRule(owner, workspace.id, {
      trigger: 'issue.status_changed',
      conditions: [{ field: 'status', op: 'is', value: 'IN_REVIEW' }],
    });
    const body = res.json();
    expect(body.seen).toBe(2);
    // Once, at the move to review, though the issue is done now.
    expect(body.matched).toBe(1);
    expect(body.issues).toHaveLength(1);
  });

  test('a label rule sees only the labels added', async () => {
    const { owner, workspace, project } = await setUp();
    const make = async (name: string) =>
      (
        await request(`/workspaces/${workspace.id}/labels`, {
          method: 'POST',
          actor: owner,
          payload: { name, colour: 'rose' },
        })
      ).json().label.id as string;
    const bug = await make('bug');
    const ui = await make('ui');
    const issue = await file(owner, workspace.id, project.id);
    const put = (labelIds: string[]) =>
      request(`/workspaces/${workspace.id}/issues/${issue.id}/labels`, {
        method: 'PUT',
        actor: owner,
        payload: { labelIds },
      });
    await put([bug]);
    await put([bug, ui]);
    const res = await tryRule(owner, workspace.id, {
      trigger: 'issue.label_added',
      conditions: [{ field: 'label', op: 'is', value: 'bug' }],
    });
    // Two additions, but bug was added only in the first.
    expect(res.json().seen).toBe(2);
    expect(res.json().matched).toBe(1);
  });

  test('changes nothing and records no runs', async () => {
    const { owner, workspace, project } = await setUp();
    const issue = await file(owner, workspace.id, project.id);
    const res = await tryRule(owner, workspace.id, { trigger: 'issue.created', conditions: [] });
    expect(res.json().matched).toBe(1);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(automationRuns)).toHaveLength(0);
    expect(
      await ownerDb.select().from(comments).where(eq(comments.issueId, issue.id)),
    ).toHaveLength(0);
    const [row] = await ownerDb
      .select({ status: issues.status })
      .from(issues)
      .where(eq(issues.id, issue.id));
    expect(row?.status).toBe('TODO');
  });

  test("another workspace's changes are not counted", async () => {
    const { owner, workspace, project } = await setUp();
    await file(owner, workspace.id, project.id);
    const other = await createWorkspace(owner);
    const res = await tryRule(owner, other.id, { trigger: 'issue.created', conditions: [] });
    expect(res.json().seen).toBe(0);
    expect(res.json().issues).toEqual([]);
  });

  test('members get 403, strangers 404, and a bad trigger 400', async () => {
    const { owner, workspace } = await setUp();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const stranger = await createActor('Stranger');
    const body = { trigger: 'issue.created', conditions: [] };
    expect((await tryRule(member, workspace.id, body)).statusCode).toBe(403);
    expect((await tryRule(stranger, workspace.id, body)).statusCode).toBe(404);
    expect((await tryRule(owner, workspace.id, { trigger: 'issue.deleted' })).statusCode).toBe(400);
  });
});
