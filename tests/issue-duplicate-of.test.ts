import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, customerRequests, issues, issueWatchers } from '@robis/database';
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
 * Marking any issue a duplicate of another, from its own page: it closes
 * as Cancelled, its customer requests and watchers go to the original (on
 * any board of the workspace), and both pages say so. Never itself, never
 * in a loop, never an issue of another workspace, never by a guest; undone,
 * it goes back to where it stood.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Issue = { id: string; key: string };

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, projectId = project.id) =>
    (
      await request(`${ws}/projects/${projectId}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as Issue;
  return { owner, workspace, project, ws, file };
}

const mark = (actor: Actor, ws: string, issueId: string, duplicateOfId: string) =>
  request(`${ws}/issues/${issueId}/duplicate-of`, {
    method: 'POST',
    actor,
    payload: { duplicateOfId },
  });

const unmark = (actor: Actor, ws: string, issueId: string) =>
  request(`${ws}/issues/${issueId}/duplicate-of`, { method: 'DELETE', actor });

const asked = (actor: Actor, ws: string, issueId: string, name: string, note?: string) =>
  request(`${ws}/issues/${issueId}/customer-requests`, {
    method: 'POST',
    actor,
    payload: note ? { name, note } : { name },
  });

async function issueRow(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ status: issues.status, duplicateOfId: issues.duplicateOfId })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row;
}

describe('mark as duplicate', () => {
  test('marks it, closes it as Cancelled, and both pages say so', async () => {
    const { owner, workspace, ws, file } = await board();
    const original = await file('Export to CSV');
    const copy = await file('CSV export please');
    await request(`${ws}/issues/${copy.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'IN_PROGRESS' },
    });

    const answer = await mark(owner, ws, copy.id, original.id);

    expect(answer.statusCode).toBe(200);
    expect(answer.json().issue).toMatchObject({
      id: copy.id,
      status: 'CANCELED',
      duplicateOf: { id: original.id, key: original.key, title: 'Export to CSV' },
    });
    expect(await issueRow(copy.id)).toEqual({ status: 'CANCELED', duplicateOfId: original.id });

    const page = (await request(`${ws}/issues/${copy.id}`, { actor: owner })).json().issue;
    expect(page.duplicateOf).toMatchObject({ id: original.id, key: original.key });
    const theirs = (await request(`${ws}/issues/${original.id}`, { actor: owner })).json().issue;
    expect(theirs.copies.map((c: Issue) => c.id)).toEqual([copy.id]);
    expect(theirs.duplicateOf).toBeNull();

    // The move to Cancelled is a status change like any other, and the mark is on both trails.
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ entityId: auditEvents.entityId, eventType: auditEvents.eventType })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    expect(trail).toContainEqual({ entityId: copy.id, eventType: 'issue.status_changed' });
    expect(trail).toContainEqual({ entityId: copy.id, eventType: 'issue.marked_duplicate' });
    expect(trail).toContainEqual({ entityId: original.id, eventType: 'issue.duplicate_added' });
  });

  test('moves its customer requests and watchers to an original on another board', async () => {
    const { owner, workspace, ws, file } = await board();
    const other = await createProject(owner, workspace.id, 'App');
    const original = await file('Dark mode', other.id);
    const copy = await file('Night theme');
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');

    expect((await asked(owner, ws, copy.id, 'Acme', 'Wants it by March')).statusCode).toBe(201);
    expect((await asked(owner, ws, copy.id, 'Globex', 'Theirs')).statusCode).toBe(201);
    expect((await asked(owner, ws, original.id, 'Globex', 'Ours')).statusCode).toBe(201);
    expect(
      (await request(`${ws}/issues/${copy.id}/watch`, { method: 'PUT', actor: member })).statusCode,
    ).toBe(200);

    const answer = await mark(owner, ws, copy.id, original.id);

    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toMatchObject({ requestsMoved: 1, watchersAdded: 1 });
    const { ownerDb } = await getHarness();
    const onOriginal = await ownerDb
      .select({ note: customerRequests.note })
      .from(customerRequests)
      .where(eq(customerRequests.issueId, original.id));
    // Acme's moved, note and all; Globex was there already and keeps its own note.
    expect(onOriginal.map((row) => row.note).sort()).toEqual(['Ours', 'Wants it by March']);
    const left = await ownerDb
      .select({ note: customerRequests.note })
      .from(customerRequests)
      .where(eq(customerRequests.issueId, copy.id));
    expect(left).toEqual([{ note: 'Theirs' }]);
    const [watching] = await ownerDb
      .select({ userId: issueWatchers.userId })
      .from(issueWatchers)
      .where(and(eq(issueWatchers.issueId, original.id), eq(issueWatchers.userId, member.id)));
    expect(watching).toBeDefined();

    // Marked again, nobody watches twice.
    expect((await unmark(owner, ws, copy.id)).statusCode).toBe(200);
    expect((await mark(owner, ws, copy.id, original.id)).json()).toMatchObject({
      watchersAdded: 0,
    });
  });

  test('refuses itself, and a loop through any chain', async () => {
    const { owner, ws, file } = await board();
    const a = await file('A');
    const b = await file('B');
    const c = await file('C');

    expect((await mark(owner, ws, a.id, a.id)).statusCode).toBe(400);
    expect((await mark(owner, ws, a.id, b.id)).statusCode).toBe(200);
    expect((await mark(owner, ws, b.id, c.id)).statusCode).toBe(200);

    // C to A would close the loop A to B to C.
    const loop = await mark(owner, ws, c.id, a.id);
    expect(loop.statusCode).toBe(409);
    expect(loop.json().error).toBe('duplicate_loop');
    expect((await mark(owner, ws, b.id, a.id)).statusCode).toBe(409);
    expect(await issueRow(c.id)).toEqual({ status: 'TODO', duplicateOfId: null });
  });

  test('another workspace’s issue is not found, either way round', async () => {
    const { owner, ws, file } = await board();
    const ours = await file('Ours');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const theirBoard = await createProject(stranger, theirs.id, 'Theirs');
    const tws = `/workspaces/${theirs.id}`;
    const foreign = (
      await request(`${tws}/projects/${theirBoard.id}/issues`, {
        method: 'POST',
        actor: stranger,
        payload: { title: 'Foreign' },
      })
    ).json().issue as Issue;

    expect((await mark(owner, ws, ours.id, foreign.id)).statusCode).toBe(404);
    expect((await mark(stranger, tws, foreign.id, ours.id)).statusCode).toBe(404);
    expect((await mark(stranger, tws, ours.id, foreign.id)).statusCode).toBe(404);
    expect((await unmark(stranger, tws, ours.id)).statusCode).toBe(404);
    expect(await issueRow(ours.id)).toEqual({ status: 'TODO', duplicateOfId: null });
    expect(await issueRow(foreign.id)).toEqual({ status: 'TODO', duplicateOfId: null });
  });

  test('a guest may not mark or undo', async () => {
    const { owner, workspace, ws, file } = await board();
    const original = await file('Original');
    const copy = await file('Copy');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');

    expect((await mark(guest, ws, copy.id, original.id)).statusCode).toBe(403);
    expect((await mark(owner, ws, copy.id, original.id)).statusCode).toBe(200);
    expect((await unmark(guest, ws, copy.id)).statusCode).toBe(403);
    expect((await issueRow(copy.id))?.duplicateOfId).toBe(original.id);
  });

  test('undo clears the mark and puts it back where it stood', async () => {
    const { owner, ws, file } = await board();
    const original = await file('Original');
    const copy = await file('Copy');
    await request(`${ws}/issues/${copy.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'IN_REVIEW' },
    });
    expect((await mark(owner, ws, copy.id, original.id)).statusCode).toBe(200);
    // Marked again, to another: refused, so Undo still knows it was In review.
    const other = await file('Other');
    const again = await mark(owner, ws, copy.id, other.id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('already_duplicate');

    const undone = await unmark(owner, ws, copy.id);

    expect(undone.statusCode).toBe(200);
    expect(undone.json().issue).toEqual({ id: copy.id, status: 'IN_REVIEW' });
    expect(await issueRow(copy.id)).toEqual({ status: 'IN_REVIEW', duplicateOfId: null });
    const theirs = (await request(`${ws}/issues/${original.id}`, { actor: owner })).json().issue;
    expect(theirs.copies).toEqual([]);

    // Undone again, nothing changes.
    expect((await unmark(owner, ws, copy.id)).json().issue).toEqual({
      id: copy.id,
      status: 'IN_REVIEW',
    });
  });

  test('one cancelled before it was marked stays cancelled when undone', async () => {
    const { owner, ws, file } = await board();
    const original = await file('Original');
    const copy = await file('Copy');
    await request(`${ws}/issues/${copy.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'CANCELED' },
    });
    expect((await mark(owner, ws, copy.id, original.id)).statusCode).toBe(200);
    expect((await unmark(owner, ws, copy.id)).json().issue.status).toBe('CANCELED');
  });
});
