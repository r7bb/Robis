import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issues } from '@robis/database';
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

/**
 * A board's "close the parent when every sub-issue is done": off by
 * default; on, finishing the last open sub-issue moves the parent to done
 * in the same change, recorded as Robis's own with the reason, and climbs
 * to the grandparent; every sub-issue cancelled leaves it open; reopening
 * a sub-issue never reopens it; and only those who may change the board
 * switch it, recorded in the board's trail.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, parentId?: string) => {
    const answer = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...(parentId ? { parentId } : {}) },
    });
    expect(answer.statusCode).toBe(201);
    return answer.json().issue as { id: string };
  };
  const setting = (actor: Actor, closeParentWhenDone: boolean) =>
    request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor,
      payload: { closeParentWhenDone },
    });
  const move = async (issueId: string, status: string) => {
    const answer = await request(`${ws}/issues/${issueId}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status },
    });
    expect(answer.statusCode).toBe(200);
  };
  return { owner, workspace, project, ws, file, setting, move };
}

async function statusOf(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ status: issues.status })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row?.status;
}

describe('close the parent when every sub-issue is done', () => {
  test('off by default: the parent stays open when its last sub-issue is done', async () => {
    const { owner, ws, project, file, move } = await board();
    const shown = (await request(`${ws}/projects/${project.id}`, { actor: owner })).json();
    expect(shown.project.closeParentWhenDone).toBe(false);

    const parent = await file('Launch');
    const a = await file('Write the post', parent.id);
    const b = await file('Ship it', parent.id);
    await move(a.id, 'DONE');
    await move(b.id, 'DONE');
    expect(await statusOf(parent.id)).toBe('TODO');
  });

  test('on: the last sub-issue done closes the parent, recorded as Robis’s own', async () => {
    const { owner, workspace, ws, project, file, setting, move } = await board();
    const set = await setting(owner, true);
    expect(set.statusCode).toBe(200);
    expect(set.json().project.closeParentWhenDone).toBe(true);
    const listed = (await request(`${ws}/projects`, { actor: owner })).json().projects as {
      id: string;
      closeParentWhenDone: boolean;
    }[];
    expect(listed.find((p) => p.id === project.id)?.closeParentWhenDone).toBe(true);

    const parent = await file('Launch');
    await move(parent.id, 'IN_PROGRESS');
    const a = await file('Write the post', parent.id);
    const b = await file('Ship it', parent.id);
    await move(a.id, 'DONE');
    expect(await statusOf(parent.id)).toBe('IN_PROGRESS');
    await move(b.id, 'DONE');
    expect(await statusOf(parent.id)).toBe('DONE');

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({
        type: auditEvents.eventType,
        actorKind: auditEvents.actorKind,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, parent.id)));
    const closed = trail.find(
      (row) => row.type === 'issue.status_changed' && JSON.parse(row.payload).to === 'DONE',
    );
    expect(closed?.actorKind).toBe('system');
    expect(closed?.actorId).toBeNull();
    expect(JSON.parse(closed!.payload)).toMatchObject({
      from: 'IN_PROGRESS',
      to: 'DONE',
      reason: 'sub_issues_done',
    });

    // The board's own trail records the switch.
    const switched = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'project.updated'),
        ),
      );
    expect(JSON.parse(switched[0]!.payload).fields).toEqual(['closeParentWhenDone']);

    // A sub-issue reopened leaves the parent done.
    await move(b.id, 'IN_PROGRESS');
    expect(await statusOf(parent.id)).toBe('DONE');
  });

  test('one cancelled and the rest done closes the parent', async () => {
    const { owner, file, setting, move } = await board();
    await setting(owner, true);
    const parent = await file('Launch');
    const a = await file('Write the post', parent.id);
    const b = await file('Translate it', parent.id);
    const c = await file('Ship it', parent.id);
    await move(a.id, 'DONE');
    await move(b.id, 'CANCELED');
    expect(await statusOf(parent.id)).toBe('TODO');
    await move(c.id, 'DONE');
    expect(await statusOf(parent.id)).toBe('DONE');
  });

  test('every sub-issue cancelled leaves the parent open', async () => {
    const { owner, file, setting, move } = await board();
    await setting(owner, true);
    const parent = await file('Launch');
    const a = await file('Write the post', parent.id);
    const b = await file('Ship it', parent.id);
    await move(a.id, 'CANCELED');
    await move(b.id, 'CANCELED');
    expect(await statusOf(parent.id)).toBe('TODO');
  });

  test('closing a parent closes the grandparent when its sub-issues are all done too', async () => {
    const { owner, file, setting, move } = await board();
    await setting(owner, true);
    const top = await file('Release');
    const done = await file('Already done', top.id);
    await move(done.id, 'DONE');
    expect(await statusOf(top.id)).toBe('DONE');
    // Reopened by hand, then given more work: it stays open until that is done.
    await move(top.id, 'IN_PROGRESS');
    const middle = await file('Launch', top.id);
    const leaf = await file('Ship it', middle.id);
    await move(leaf.id, 'DONE');
    expect(await statusOf(middle.id)).toBe('DONE');
    expect(await statusOf(top.id)).toBe('DONE');
  });

  test('a bulk change closes the parent as one change does', async () => {
    const { owner, ws, file, setting } = await board();
    await setting(owner, true);
    const parent = await file('Launch');
    const a = await file('Write the post', parent.id);
    const b = await file('Ship it', parent.id);
    const answer = await request(`${ws}/issues/bulk`, {
      method: 'POST',
      actor: owner,
      payload: { issueIds: [a.id, b.id], change: { kind: 'status', status: 'DONE' } },
    });
    expect(answer.statusCode).toBe(200);
    expect(await statusOf(parent.id)).toBe('DONE');
  });

  test('a guest cannot change the setting', async () => {
    const { owner, workspace, setting } = await board();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await setting(guest, true)).statusCode).toBe(403);
  });
});
