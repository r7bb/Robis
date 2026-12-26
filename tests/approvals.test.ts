import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, comments, issues, notifications } from '@robis/database';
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
 * Approval before done: on a board that asks for it, a move to Done (by
 * any path) waits in In review for an approver, who is told; an approver
 * approves it (to Done) or sends it back with a reason (to In progress,
 * the reason a comment). Whoever did the work may not approve it unless
 * they are the only approver. A board without the setting is unchanged,
 * and another workspace's issues and people are out of reach.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Approval = {
  status: string;
  awaiting: boolean;
  askedByName: string | null;
  approvers: { id: string; name: string }[];
  canApprove: boolean;
  canSendBack: boolean;
};

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Website');
  const ws = `/workspaces/${workspace.id}`;
  const maker = await createActor('Maker');
  await addMember(owner, workspace.id, maker, 'MEMBER');
  const checker = await createActor('Checker');
  await addMember(owner, workspace.id, checker, 'MEMBER');
  const file = async (actor: Actor, title = 'Invoice export') => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor,
      payload: { title },
    });
    expect(made.statusCode).toBe(201);
    return made.json<{ issue: { id: string; key: string } }>().issue;
  };
  const setting = (actor: Actor, payload: Record<string, unknown>) =>
    request(`${ws}/projects/${project.id}`, { method: 'PATCH', actor, payload });
  const move = (actor: Actor, issueId: string, status: string) =>
    request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload: { status } });
  const approval = (actor: Actor, issueId: string) =>
    request(`${ws}/issues/${issueId}/approval`, { actor });
  const approve = (actor: Actor, issueId: string) =>
    request(`${ws}/issues/${issueId}/approval/approve`, { method: 'POST', actor });
  const sendBack = (actor: Actor, issueId: string, reason: string) =>
    request(`${ws}/issues/${issueId}/approval/send-back`, {
      method: 'POST',
      actor,
      payload: { reason },
    });
  return {
    owner,
    maker,
    checker,
    workspace,
    project,
    ws,
    file,
    setting,
    move,
    approval,
    approve,
    sendBack,
  };
}

async function issueRow(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({
      status: issues.status,
      approvalAskedAt: issues.approvalAskedAt,
      approvalAskedBy: issues.approvalAskedBy,
    })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row!;
}

async function asksOf(userId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ entityId: notifications.entityId, payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'approval_asked')));
}

async function trailOf(issueId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ type: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.entityId, issueId))
    .orderBy(auditEvents.seq);
  return rows.map((row) => ({
    type: row.type,
    payload: JSON.parse(row.payload as string) as Record<string, unknown>,
  }));
}

describe('approval before done', () => {
  test('a board without the setting moves to Done as it always has', async () => {
    const { maker, file, move } = await team();
    const issue = await file(maker);
    const moved = await move(maker, issue.id, 'DONE');
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ issue: { status: string } }>().issue.status).toBe('DONE');
    expect(await issueRow(issue.id)).toMatchObject({ status: 'DONE', approvalAskedAt: null });
  });

  test('moved to Done, it waits in review, any admin is told, and an admin approves it', async () => {
    const { owner, maker, file, setting, move, approval, approve } = await team();
    expect((await setting(owner, { requireApproval: true })).statusCode).toBe(200);
    const issue = await file(maker);

    const moved = await move(maker, issue.id, 'DONE');
    expect(moved.statusCode).toBe(200);
    expect(
      moved.json<{ issue: { status: string; approvalAskedAt: string | null } }>().issue,
    ).toMatchObject({ status: 'IN_REVIEW', approvalAskedAt: expect.any(String) });
    expect(await issueRow(issue.id)).toMatchObject({
      status: 'IN_REVIEW',
      approvalAskedBy: maker.id,
    });

    // With nobody named, the admins (here the owner) are told; the maker is not.
    const told = await asksOf(owner.id);
    expect(told).toHaveLength(1);
    expect(told[0]?.entityId).toBe(issue.id);
    expect(JSON.parse(told[0]!.payload)).toMatchObject({
      issueKey: issue.key,
      issueTitle: 'Invoice export',
    });
    expect(await asksOf(maker.id)).toHaveLength(0);

    // Moved to Done again while it waits: still waiting, and told once.
    expect((await move(maker, issue.id, 'DONE')).statusCode).toBe(200);
    expect((await issueRow(issue.id)).status).toBe('IN_REVIEW');
    expect(await asksOf(owner.id)).toHaveLength(1);

    const forMaker = (await approval(maker, issue.id)).json<Approval>();
    expect(forMaker).toMatchObject({
      awaiting: true,
      askedByName: 'Maker',
      canApprove: false,
      canSendBack: false,
    });
    expect(forMaker.approvers.map((p) => p.name)).toEqual(['Owner']);
    expect((await approve(maker, issue.id)).statusCode).toBe(403);

    const approved = await approve(owner, issue.id);
    expect(approved.statusCode).toBe(200);
    expect(approved.json<Approval>()).toMatchObject({ status: 'DONE', awaiting: false });
    expect(await issueRow(issue.id)).toMatchObject({
      status: 'DONE',
      approvalAskedAt: null,
      approvalAskedBy: null,
    });
    // Approved once: asked again, it is no longer waiting.
    const again = await approve(owner, issue.id);
    expect(again.statusCode).toBe(409);
    expect(again.json<{ error: string }>().error).toBe('not_awaiting');

    const trail = await trailOf(issue.id);
    const moves = trail.filter((row) => row.type === 'issue.status_changed');
    expect(moves.map((row) => [row.payload.from, row.payload.to])).toEqual([
      ['TODO', 'IN_REVIEW'],
      ['IN_REVIEW', 'DONE'],
    ]);
    expect(moves[0]?.payload.reason).toBe('awaiting_approval');
    expect(moves[1]?.payload.approved).toBe(true);
    const recorded = trail.find((row) => row.type === 'issue.approved');
    expect(recorded?.payload).toEqual({ key: issue.key, title: 'Invoice export' });
  });

  test('filed straight into Done, it waits in review and the approvers are told', async () => {
    const { owner, maker, ws, project, setting } = await team();
    expect((await setting(owner, { requireApproval: true })).statusCode).toBe(200);
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: maker,
      payload: { title: 'Already finished', status: 'DONE' },
    });
    expect(made.statusCode).toBe(201);
    const issue = made.json<{ issue: { id: string; status: string } }>().issue;
    expect(issue.status).toBe('IN_REVIEW');
    const row = await issueRow(issue.id);
    expect(row.approvalAskedAt).not.toBeNull();
    expect(row.approvalAskedBy).toBe(maker.id);
    expect((await asksOf(owner.id)).map((ask) => ask.entityId)).toEqual([issue.id]);
  });

  test('a parent on a board that asks for approval is not closed by its last sub-issue', async () => {
    const { owner, maker, ws, project, file, setting, approve } = await team();
    const set = await setting(owner, { requireApproval: true, closeParentWhenDone: true });
    expect(set.statusCode).toBe(200);
    const parent = await file(maker, 'Launch');
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: maker,
      payload: { title: 'Write the post', parentId: parent.id },
    });
    expect(made.statusCode).toBe(201);
    const child = made.json<{ issue: { id: string } }>().issue;
    const moved = await request(`${ws}/issues/${child.id}`, {
      method: 'PATCH',
      actor: maker,
      payload: { status: 'DONE' },
    });
    expect(moved.statusCode).toBe(200);
    expect((await approve(owner, child.id)).statusCode).toBe(200);
    expect((await issueRow(child.id)).status).toBe('DONE');
    expect((await issueRow(parent.id)).status).toBe('TODO');
  });

  test('every path is held: a bulk change to Done waits as well', async () => {
    const { owner, maker, ws, file, setting } = await team();
    await setting(owner, { requireApproval: true });
    const first = await file(maker, 'One');
    const second = await file(maker, 'Two');
    const bulk = await request(`${ws}/issues/bulk`, {
      method: 'POST',
      actor: maker,
      payload: { issueIds: [first.id, second.id], change: { kind: 'status', status: 'DONE' } },
    });
    expect(bulk.statusCode).toBe(200);
    expect((await issueRow(first.id)).status).toBe('IN_REVIEW');
    expect((await issueRow(second.id)).status).toBe('IN_REVIEW');
    expect(await asksOf(owner.id)).toHaveLength(2);
  });

  test('whoever did the work may not approve it, unless the only approver', async () => {
    const { owner, maker, checker, file, setting, move, approve, approval } = await team();
    await setting(owner, { requireApproval: true, approverIds: [maker.id, checker.id] });
    const issue = await file(maker);
    await move(maker, issue.id, 'DONE');

    // Named approvers only: the owner is not one now, and only the checker is told.
    expect(await asksOf(checker.id)).toHaveLength(1);
    expect(await asksOf(owner.id)).toHaveLength(0);
    expect((await approve(owner, issue.id)).statusCode).toBe(403);
    const self = await approve(maker, issue.id);
    expect(self.statusCode).toBe(403);
    expect(self.json<{ error: string }>().error).toBe('not_approver');
    expect((await approval(maker, issue.id)).json<Approval>()).toMatchObject({
      canApprove: false,
      canSendBack: true,
    });
    expect((await approve(checker, issue.id)).statusCode).toBe(200);
    expect((await issueRow(issue.id)).status).toBe('DONE');

    // The only approver: a one-person board is never stuck.
    await setting(owner, { approverIds: [maker.id] });
    const own = await file(maker, 'Solo work');
    await move(maker, own.id, 'DONE');
    expect((await approval(maker, own.id)).json<Approval>()).toMatchObject({ canApprove: true });
    expect((await approve(maker, own.id)).statusCode).toBe(200);
    expect((await issueRow(own.id)).status).toBe('DONE');
  });

  test('an approver sends it back with a reason, posted as a comment', async () => {
    const { owner, maker, checker, file, setting, move, sendBack } = await team();
    await setting(owner, { requireApproval: true, approverIds: [checker.id] });
    const issue = await file(maker);
    await move(maker, issue.id, 'DONE');

    expect((await sendBack(checker, issue.id, '   ')).statusCode).toBe(400);
    expect((await sendBack(maker, issue.id, 'Looks fine to me')).statusCode).toBe(403);
    const back = await sendBack(checker, issue.id, 'The totals are off by one');
    expect(back.statusCode).toBe(200);
    expect(back.json<Approval>()).toMatchObject({ status: 'IN_PROGRESS', awaiting: false });
    expect(await issueRow(issue.id)).toMatchObject({
      status: 'IN_PROGRESS',
      approvalAskedAt: null,
      approvalAskedBy: null,
    });
    const { ownerDb } = await getHarness();
    const said = await ownerDb
      .select({ body: comments.body, authorId: comments.authorId })
      .from(comments)
      .where(eq(comments.issueId, issue.id));
    expect(said).toEqual([{ body: 'The totals are off by one', authorId: checker.id }]);
    expect((await trailOf(issue.id)).map((row) => row.type)).toContain('issue.sent_back');

    // Moved to Done again, it is asked anew and the approver told again.
    await move(maker, issue.id, 'DONE');
    expect((await issueRow(issue.id)).status).toBe('IN_REVIEW');
    expect(await asksOf(checker.id)).toHaveLength(2);
  });

  test('a move out of review by hand clears the wait', async () => {
    const { owner, maker, file, setting, move, approve } = await team();
    await setting(owner, { requireApproval: true });
    const issue = await file(maker);
    await move(maker, issue.id, 'DONE');
    await move(maker, issue.id, 'IN_PROGRESS');
    expect(await issueRow(issue.id)).toMatchObject({
      status: 'IN_PROGRESS',
      approvalAskedAt: null,
    });
    expect((await approve(owner, issue.id)).statusCode).toBe(409);
  });

  test('a guest may neither approve nor be named an approver', async () => {
    const { owner, maker, workspace, file, setting, move, approve } = await team();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const named = await setting(owner, { requireApproval: true, approverIds: [guest.id] });
    expect(named.statusCode).toBe(400);
    expect(named.json<{ error: string }>().error).toBe('bad_approver');
    // A member may change the board's other rules, but not the check on their own work.
    const memberTry = await setting(maker, { requireApproval: true });
    expect(memberTry.statusCode).toBe(403);
    expect(memberTry.json<{ error: string }>().error).toBe('approval_admins_only');
    expect((await setting(maker, { approverIds: [maker.id] })).statusCode).toBe(403);

    await setting(owner, { requireApproval: true });
    const issue = await file(maker);
    await move(maker, issue.id, 'DONE');
    expect((await approve(guest, issue.id)).statusCode).toBe(403);
    expect((await issueRow(issue.id)).status).toBe('IN_REVIEW');
  });

  test('another workspace’s issues and people are out of reach', async () => {
    const { owner, maker, ws, file, setting, move } = await team();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirWs = `/workspaces/${theirs.id}`;

    // Someone from elsewhere is not an approver here.
    const outsider = await setting(owner, { requireApproval: true, approverIds: [stranger.id] });
    expect(outsider.statusCode).toBe(400);

    await setting(owner, { requireApproval: true });
    const issue = await file(maker);
    await move(maker, issue.id, 'DONE');
    // Our issue through their workspace, or ours without belonging: not found.
    for (const path of [
      `${theirWs}/issues/${issue.id}/approval`,
      `${ws}/issues/${issue.id}/approval`,
    ]) {
      expect((await request(path, { actor: stranger })).statusCode).toBe(404);
    }
    expect(
      (
        await request(`${theirWs}/issues/${issue.id}/approval/approve`, {
          method: 'POST',
          actor: stranger,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await request(`${theirWs}/issues/${issue.id}/approval/send-back`, {
          method: 'POST',
          actor: stranger,
          payload: { reason: 'No' },
        })
      ).statusCode,
    ).toBe(404);
    expect((await issueRow(issue.id)).status).toBe('IN_REVIEW');
    // Their own board without the setting is untouched by ours.
    const theirBoard = await createProject(stranger, theirs.id, 'Theirs');
    const made = await request(`${theirWs}/projects/${theirBoard.id}/issues`, {
      method: 'POST',
      actor: stranger,
      payload: { title: 'Their work' },
    });
    const theirIssue = made.json<{ issue: { id: string } }>().issue;
    await request(`${theirWs}/issues/${theirIssue.id}`, {
      method: 'PATCH',
      actor: stranger,
      payload: { status: 'DONE' },
    });
    expect((await issueRow(theirIssue.id)).status).toBe('DONE');
    expect(await asksOf(owner.id)).toHaveLength(1);
  });
});
