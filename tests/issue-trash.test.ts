import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runTrashPurge } from '@robis/api/issue-trash';
import { auditEvents, issues, trashedIssues } from '@robis/database';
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
 * The Trash: deleting an issue keeps it, with what went with it, for 30
 * days; whoever may delete issues lists it, brings it back to its board
 * (never onto an archived or deleted one), or deletes it for good; the
 * hourly look removes what is past its days; and another workspace, or a
 * guest, can do none of it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, extra: Record<string, unknown> = {}) => {
    const answer = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...extra },
    });
    expect(answer.statusCode).toBe(201);
    return answer.json().issue as { id: string; key: string };
  };
  const remove = async (issueId: string, actor: Actor = owner) => {
    const answer = await request(`${ws}/issues/${issueId}`, { method: 'DELETE', actor });
    expect(answer.statusCode).toBe(204);
  };
  const trash = (actor: Actor = owner, workspaceId = workspace.id) =>
    request(`/workspaces/${workspaceId}/trash`, { actor });
  const restore = (issueId: string, actor: Actor = owner, workspaceId = workspace.id) =>
    request(`/workspaces/${workspaceId}/trash/${issueId}/restore`, { method: 'POST', actor });
  const purge = (issueId: string, actor: Actor = owner, workspaceId = workspace.id) =>
    request(`/workspaces/${workspaceId}/trash/${issueId}`, { method: 'DELETE', actor });
  return { owner, workspace, project, ws, file, remove, trash, restore, purge };
}

/** An issue with a comment, a label and a sub-issue, to see them come back. */
async function furnished(t: Awaited<ReturnType<typeof team>>) {
  const issue = await t.file('Checkout fails on Safari');
  const child = await t.file('Reproduce on iOS', { parentId: issue.id });
  const comment = await request(`${t.ws}/issues/${issue.id}/comments`, {
    method: 'POST',
    actor: t.owner,
    payload: { body: 'Seen it twice today' },
  });
  expect(comment.statusCode).toBe(201);
  const label = (
    await request(`${t.ws}/labels`, {
      method: 'POST',
      actor: t.owner,
      payload: { name: 'Bug', colour: 'sky' },
    })
  ).json().label as { id: string };
  const labelled = await request(`${t.ws}/issues/${issue.id}/labels`, {
    method: 'PUT',
    actor: t.owner,
    payload: { labelIds: [label.id] },
  });
  expect(labelled.statusCode).toBe(200);
  return { issue, child, label };
}

async function parentOf(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ parentId: issues.parentId })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row?.parentId ?? null;
}

async function trailOf(workspaceId: string, eventType: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload, entityId: auditEvents.entityId })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.eventType, eventType)));
  // Payloads are stored as text.
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
}

describe('deleting an issue', () => {
  test('puts it in the Trash with what went with it, for 30 days', async () => {
    const t = await team();
    const { issue, child } = await furnished(t);
    await t.remove(issue.id);

    expect((await request(`${t.ws}/issues/${issue.id}`, { actor: t.owner })).statusCode).toBe(404);
    expect(await parentOf(child.id)).toBeNull();

    const listed = await t.trash();
    expect(listed.statusCode).toBe(200);
    const body = listed.json();
    expect(body.total).toBe(1);
    expect(body.items[0]).toMatchObject({
      issueId: issue.id,
      key: issue.key,
      title: 'Checkout fails on Safari',
      projectId: t.project.id,
      boardArchived: false,
      deletedBy: { id: t.owner.id },
      daysLeft: 30,
    });

    const { ownerDb } = await getHarness();
    const [kept] = await ownerDb
      .select({ snapshot: trashedIssues.snapshot })
      .from(trashedIssues)
      .where(eq(trashedIssues.issueId, issue.id));
    expect(kept?.snapshot.comments.map((c) => c.body)).toEqual(['Seen it twice today']);
    expect(kept?.snapshot.labels).toHaveLength(1);
    expect(kept?.snapshot.subIssueIds).toEqual([child.id]);
    expect((await trailOf(t.workspace.id, 'issue.deleted'))[0]?.payload.key).toBe(issue.key);
  });
});

describe('bringing an issue back', () => {
  test('restores it with its key, comments, label and sub-issue, and records it', async () => {
    const t = await team();
    const { issue, child, label } = await furnished(t);
    await t.remove(issue.id);

    const back = await t.restore(issue.id);
    expect(back.statusCode).toBe(200);
    expect(back.json().issue).toMatchObject({ id: issue.id, key: issue.key });

    const got = await request(`${t.ws}/issues/${issue.id}`, { actor: t.owner });
    expect(got.statusCode).toBe(200);
    expect(got.json().issue.key).toBe(issue.key);
    const said = (await request(`${t.ws}/issues/${issue.id}/comments`, { actor: t.owner })).json()
      .comments as { body: string }[];
    expect(said.map((c) => c.body)).toEqual(['Seen it twice today']);
    const onBoard = (
      await request(`${t.ws}/projects/${t.project.id}/issues`, { actor: t.owner })
    ).json().issues as { id: string; labelIds: string[] }[];
    expect(onBoard.find((i) => i.id === issue.id)?.labelIds).toEqual([label.id]);
    expect(await parentOf(child.id)).toBe(issue.id);

    expect((await t.trash()).json().total).toBe(0);
    const restored = await trailOf(t.workspace.id, 'issue.restored');
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ entityId: issue.id, payload: { key: issue.key } });
    // Once only: it is no longer in the Trash.
    expect((await t.restore(issue.id)).statusCode).toBe(404);
  });

  test('a label deleted meanwhile stays off; the issue still comes back', async () => {
    const t = await team();
    const { issue, label } = await furnished(t);
    await t.remove(issue.id);
    const gone = await request(`${t.ws}/labels/${label.id}`, { method: 'DELETE', actor: t.owner });
    expect(gone.statusCode).toBeLessThan(300);

    expect((await t.restore(issue.id)).statusCode).toBe(200);
    const onBoard = (
      await request(`${t.ws}/projects/${t.project.id}/issues`, { actor: t.owner })
    ).json().issues as { id: string; labelIds: string[] }[];
    expect(onBoard.find((i) => i.id === issue.id)?.labelIds).toEqual([]);
  });

  test('is refused onto an archived board, and onto a deleted one', async () => {
    const t = await team();
    const issue = await t.file('On a board put away');
    await t.remove(issue.id);

    const archived = await request(`${t.ws}/projects/${t.project.id}`, {
      method: 'PATCH',
      actor: t.owner,
      payload: { archived: true },
    });
    expect(archived.statusCode).toBe(200);
    expect((await t.trash()).json().items[0].boardArchived).toBe(true);
    const onArchived = await t.restore(issue.id);
    expect(onArchived.statusCode).toBe(409);
    expect(onArchived.json().error).toBe('board_archived');

    const deleted = await request(`${t.ws}/projects/${t.project.id}`, {
      method: 'DELETE',
      actor: t.owner,
    });
    expect(deleted.statusCode).toBe(204);
    const listed = (await t.trash()).json();
    expect(listed.items[0]).toMatchObject({ issueId: issue.id, projectId: null, boardName: null });
    const onDeleted = await t.restore(issue.id);
    expect(onDeleted.statusCode).toBe(409);
    expect(onDeleted.json().error).toBe('board_gone');

    // Nothing came back, and nothing was lost from the Trash.
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(issues).where(eq(issues.id, issue.id))).toEqual([]);
    expect((await t.trash()).json().total).toBe(1);
  });
});

describe('deleting for good', () => {
  test('one at a time, or the whole Trash, recorded on the trail', async () => {
    const t = await team();
    const first = await t.file('First');
    const second = await t.file('Second');
    const third = await t.file('Third');
    for (const issue of [first, second, third]) await t.remove(issue.id);

    expect((await t.purge(first.id)).statusCode).toBe(204);
    expect((await t.purge(first.id)).statusCode).toBe(404);
    expect((await t.restore(first.id)).statusCode).toBe(404);
    expect((await trailOf(t.workspace.id, 'issue.purged'))[0]?.payload.key).toBe(first.key);

    const emptied = await request(`${t.ws}/trash`, { method: 'DELETE', actor: t.owner });
    expect(emptied.statusCode).toBe(200);
    expect(emptied.json().purged).toBe(2);
    expect((await t.trash()).json().total).toBe(0);
    expect((await trailOf(t.workspace.id, 'trash.emptied'))[0]?.payload.count).toBe(2);
  });

  test('the hourly look removes only what is past its 30 days', async () => {
    const t = await team();
    const old = await t.file('Deleted long ago');
    const recent = await t.file('Deleted today');
    await t.remove(old.id);
    await t.remove(recent.id);
    const { db, ownerDb } = await getHarness();
    await ownerDb
      .update(trashedIssues)
      .set({ purgeAfter: new Date(Date.now() - DAY_MS) })
      .where(eq(trashedIssues.issueId, old.id));

    expect(await runTrashPurge(db)).toBe(1);
    const left = (await t.trash()).json().items as { issueId: string }[];
    expect(left.map((item) => item.issueId)).toEqual([recent.id]);
    // Running it again removes nothing more.
    expect(await runTrashPurge(db)).toBe(0);
    expect(
      await ownerDb.select().from(trashedIssues).where(eq(trashedIssues.issueId, old.id)),
    ).toEqual([]);
  });
});

describe('who may', () => {
  test('another workspace cannot list, restore or delete what is in this Trash', async () => {
    const t = await team();
    const issue = await t.file('Ours alone');
    await t.remove(issue.id);
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');

    // Through our workspace: not a member, so nothing is there.
    expect((await t.trash(stranger)).statusCode).toBe(404);
    expect((await t.restore(issue.id, stranger)).statusCode).toBe(404);
    expect((await t.purge(issue.id, stranger)).statusCode).toBe(404);
    // Through their own: our item is not in their Trash.
    expect((await t.trash(stranger, theirs.id)).json().total).toBe(0);
    expect((await t.restore(issue.id, stranger, theirs.id)).statusCode).toBe(404);
    expect((await t.purge(issue.id, stranger, theirs.id)).statusCode).toBe(404);
    const emptied = await request(`/workspaces/${theirs.id}/trash`, {
      method: 'DELETE',
      actor: stranger,
    });
    expect(emptied.json().purged).toBe(0);

    expect((await t.trash()).json().total).toBe(1);
  });

  test('a guest can neither see the Trash nor change it', async () => {
    const t = await team();
    const issue = await t.file('Not theirs to bring back');
    await t.remove(issue.id);
    const guest = await createActor('Guest');
    await addMember(t.owner, t.workspace.id, guest, 'GUEST');

    expect((await t.trash(guest)).statusCode).toBe(403);
    expect((await t.restore(issue.id, guest)).statusCode).toBe(403);
    expect((await t.purge(issue.id, guest)).statusCode).toBe(403);
    expect((await request(`${t.ws}/trash`, { method: 'DELETE', actor: guest })).statusCode).toBe(
      403,
    );
    expect((await t.trash()).json().total).toBe(1);
  });

  test('a member who may delete issues may bring one back', async () => {
    const t = await team();
    const member = await createActor('Member');
    await addMember(t.owner, t.workspace.id, member, 'MEMBER');
    const issue = await t.file('Deleted by mistake');
    await t.remove(issue.id, member);
    expect((await t.restore(issue.id, member)).statusCode).toBe(200);
  });

  test('a member may not delete for good or empty it: that is an admin’s', async () => {
    const t = await team();
    const member = await createActor('Member');
    await addMember(t.owner, t.workspace.id, member, 'MEMBER');
    const issue = await t.file('Still wanted, maybe');
    await t.remove(issue.id, member);
    expect((await t.purge(issue.id, member)).statusCode).toBe(403);
    const emptied = await request(`/workspaces/${t.workspace.id}/trash`, {
      method: 'DELETE',
      actor: member,
    });
    expect(emptied.statusCode).toBe(403);
    expect((await t.trash()).json().total).toBe(1);
  });
});
