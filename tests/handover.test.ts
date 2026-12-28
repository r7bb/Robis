import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, decisions, issues, meetingAttendees, meetings, posts } from '@robis/database';
import { and, eq, inArray } from 'drizzle-orm';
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
 * Leaving mid-term: what someone holds (only theirs, only here, only what
 * the asker may read), handed on in bulk through the real write paths, and
 * a handover note posted on the team's feed in the writer's name, seen by
 * the workspace and nobody else. Leaving still works without any of it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

type Holdings = {
  issues: { id: string; key: string; title: string }[];
  decisions: { id: string; key: string; revisitOn: string }[];
  meetings: { id: string; title: string }[];
  mayWriteNote: boolean;
};

type Outcome = {
  changed: { issues: number; decisions: number; meetings: number };
  skipped: { kind: string; id: string; reason: string }[];
  noteId: string | null;
};

const ws = (workspaceId: string) => `/workspaces/${workspaceId}`;

async function made<T>(actor: Actor, url: string, payload: object, key: string): Promise<T> {
  const response = await request(url, { method: 'POST', actor, payload });
  expect(response.statusCode).toBe(201);
  return response.json()[key] as T;
}

async function fileFor(actor: Actor, base: string, projectId: string, title: string, to: string) {
  const issue = await made<{ id: string }>(
    actor,
    `${base}/projects/${projectId}/issues`,
    { title },
    'issue',
  );
  const set = await request(`${base}/issues/${issue.id}`, {
    method: 'PATCH',
    actor,
    payload: { assigneeId: to },
  });
  expect(set.statusCode).toBe(200);
  return issue;
}

const holdingsOf = (actor: Actor, workspaceId: string, userId: string) =>
  request(`${ws(workspaceId)}/members/${userId}/holdings`, { actor });

const handOver = (actor: Actor, workspaceId: string, userId: string, payload: object) =>
  request(`${ws(workspaceId)}/members/${userId}/handover`, { method: 'POST', actor, payload });

/** A team where Leo is about to leave, holding work of every kind, and Ana stays. */
async function team() {
  const owner = await createActor('Owner');
  const leo = await createActor('Leo');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, leo, 'MEMBER');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const base = ws(workspace.id);
  const project = await createProject(owner, workspace.id);

  const first = await fileFor(owner, base, project.id, 'Leo’s first', leo.id);
  const second = await fileFor(owner, base, project.id, 'Leo’s second', leo.id);
  const anas = await fileFor(owner, base, project.id, 'Ana’s own', ana.id);
  const revisitOn = new Date(Date.now() + 30 * DAY_MS).toISOString().slice(0, 10);
  const decision = await made<{ id: string }>(
    leo,
    `${base}/decisions`,
    { title: 'Ship on Fridays', statement: 'We ship on Fridays', ownerId: leo.id, revisitOn },
    'decision',
  );
  // Owned but with no day to look again: not something to hand on.
  await made(
    leo,
    `${base}/decisions`,
    { title: 'No day', statement: 'Words', ownerId: leo.id },
    'decision',
  );
  const meeting = await made<{ id: string }>(
    leo,
    `${base}/meetings`,
    { title: 'Leo’s planning', startsAt: new Date(Date.now() + 2 * DAY_MS).toISOString() },
    'meeting',
  );

  // Leo's work in another workspace, which must never show here.
  const elsewhere = await createWorkspace(leo, 'Elsewhere');
  const theirBoard = await createProject(leo, elsewhere.id, 'Their Board');
  const outside = await fileFor(leo, ws(elsewhere.id), theirBoard.id, 'Elsewhere work', leo.id);

  return {
    owner,
    leo,
    ana,
    guest,
    workspace,
    base,
    project,
    first,
    second,
    anas,
    decision,
    meeting,
    elsewhere,
    outside,
  };
}

describe('what someone holds', () => {
  test('their own open issues, decisions to revisit and meetings ahead, here only', async () => {
    const { leo, workspace, first, second, decision, meeting } = await team();
    const response = await holdingsOf(leo, workspace.id, leo.id);
    expect(response.statusCode).toBe(200);
    const held = response.json() as Holdings;
    expect(held.issues.map((i) => i.id)).toEqual([first.id, second.id]);
    expect(held.decisions.map((d) => d.id)).toEqual([decision.id]);
    expect(held.meetings.map((m) => m.id)).toEqual([meeting.id]);
    expect(held.mayWriteNote).toBe(true);
    expect(JSON.stringify(held)).not.toContain('Elsewhere work');
    expect(JSON.stringify(held)).not.toContain('Ana’s own');
  });

  test('an admin who may remove them reads them; a teammate and a stranger do not', async () => {
    const { owner, leo, ana, workspace } = await team();
    expect((await holdingsOf(owner, workspace.id, leo.id)).statusCode).toBe(200);
    expect((await holdingsOf(ana, workspace.id, leo.id)).statusCode).toBe(403);
    const stranger = await createActor('Stranger');
    expect((await holdingsOf(stranger, workspace.id, leo.id)).statusCode).toBe(404);
    expect((await holdingsOf(owner, workspace.id, stranger.id)).statusCode).toBe(404);
  });

  test('an admin sees none of their issues on a private board the admin is not on', async () => {
    const { owner, leo, workspace, base } = await team();
    const hidden = await made<{ id: string }>(
      leo,
      `${base}/projects`,
      { name: 'Leo Private', private: true },
      'project',
    );
    await fileFor(leo, base, hidden.id, 'Behind the door', leo.id);
    const admin = await createActor('Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');
    const held = (await holdingsOf(admin, workspace.id, leo.id)).json() as Holdings;
    expect(held.issues.map((i) => i.title)).not.toContain('Behind the door');
    const own = (await holdingsOf(leo, workspace.id, leo.id)).json() as Holdings;
    expect(own.issues.map((i) => i.title)).toContain('Behind the door');
  });

  test('a guest leaving may not leave a note on the feed', async () => {
    const { guest, workspace } = await team();
    const held = (await holdingsOf(guest, workspace.id, guest.id)).json() as Holdings;
    expect(held.mayWriteNote).toBe(false);
    const refused = await handOver(guest, workspace.id, guest.id, { note: 'Bye all' });
    expect(refused.statusCode).toBe(403);
  });
});

describe('handing it on', () => {
  test('issues, a decision and a meeting move to a teammate in one step, recorded as usual', async () => {
    const { leo, ana, workspace, first, second, decision, meeting } = await team();
    const response = await handOver(leo, workspace.id, leo.id, {
      issues: [
        { id: first.id, to: ana.id },
        { id: second.id, to: null },
      ],
      decisions: [{ id: decision.id, to: ana.id }],
      meetings: [{ id: meeting.id, to: ana.id }],
    });
    expect(response.statusCode).toBe(200);
    const outcome = response.json() as Outcome;
    expect(outcome.changed).toEqual({ issues: 2, decisions: 1, meetings: 1 });
    expect(outcome.skipped).toEqual([]);
    expect(outcome.noteId).toBeNull();

    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ id: issues.id, assigneeId: issues.assigneeId })
      .from(issues)
      .where(inArray(issues.id, [first.id, second.id]));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.assigneeId]))).toEqual({
      [first.id]: ana.id,
      [second.id]: null,
    });
    const [owned] = await ownerDb
      .select({ ownerId: decisions.ownerId })
      .from(decisions)
      .where(eq(decisions.id, decision.id));
    expect(owned?.ownerId).toBe(ana.id);
    const [organised] = await ownerDb
      .select({ organizerId: meetings.organizerId })
      .from(meetings)
      .where(eq(meetings.id, meeting.id));
    expect(organised?.organizerId).toBe(ana.id);
    const asked = await ownerDb
      .select({ userId: meetingAttendees.userId })
      .from(meetingAttendees)
      .where(eq(meetingAttendees.meetingId, meeting.id));
    expect(asked.map((a) => a.userId)).toContain(ana.id);

    // Each change is in the trail, by the person who made it, as any edit is.
    const trail = await ownerDb
      .select({ entityId: auditEvents.entityId, eventType: auditEvents.eventType })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.actorId, leo.id),
          inArray(auditEvents.entityId, [first.id, second.id, decision.id, meeting.id]),
        ),
      );
    expect(trail).toEqual(
      expect.arrayContaining([
        { entityId: first.id, eventType: 'issue.updated' },
        { entityId: second.id, eventType: 'issue.updated' },
        { entityId: decision.id, eventType: 'decision.edited' },
        { entityId: meeting.id, eventType: 'meeting.updated' },
      ]),
    );
  });

  test('an admin removing someone hands their work on, then removes them', async () => {
    const { owner, leo, ana, workspace, first } = await team();
    const response = await handOver(owner, workspace.id, leo.id, {
      issues: [{ id: first.id, to: ana.id }],
    });
    expect((response.json() as Outcome).changed.issues).toBe(1);
    const removed = await request(`${ws(workspace.id)}/members/${leo.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBe(204);
  });

  test('what is no longer theirs, or not here, is skipped and said so; the rest moves', async () => {
    const { leo, ana, workspace, first, anas, outside } = await team();
    const outcome = (
      await handOver(leo, workspace.id, leo.id, {
        issues: [
          { id: first.id, to: ana.id },
          { id: anas.id, to: ana.id },
          { id: outside.id, to: ana.id },
          { id: 'not-an-id', to: ana.id },
        ],
      })
    ).json() as Outcome;
    expect(outcome.changed.issues).toBe(1);
    expect(outcome.skipped).toEqual([
      { kind: 'issue', id: anas.id, reason: 'not_theirs' },
      { kind: 'issue', id: outside.id, reason: 'not_found' },
      { kind: 'issue', id: 'not-an-id', reason: 'not_found' },
    ]);
  });

  test('a piece on a private board the asker is not on answers as missing, whoever holds it', async () => {
    const { owner, leo, ana, workspace, base } = await team();
    const hidden = await made<{ id: string }>(
      leo,
      `${base}/projects`,
      { name: 'Leo Private', private: true },
      'project',
    );
    const theirs = await fileFor(leo, base, hidden.id, 'Leo’s hidden', leo.id);
    const notTheirs = await fileFor(leo, base, hidden.id, 'Nobody’s hidden', owner.id);
    const revisitOn = new Date(Date.now() + 30 * DAY_MS).toISOString().slice(0, 10);
    const decision = await made<{ id: string }>(
      leo,
      `${base}/decisions`,
      {
        title: 'Hidden call',
        statement: 'Words',
        ownerId: owner.id,
        projectId: hidden.id,
        revisitOn,
      },
      'decision',
    );
    const admin = await createActor('Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');
    const outcome = (
      await handOver(admin, workspace.id, leo.id, {
        issues: [
          { id: theirs.id, to: ana.id },
          { id: notTheirs.id, to: ana.id },
        ],
        decisions: [{ id: decision.id, to: ana.id }],
      })
    ).json() as Outcome;
    expect(outcome.changed).toEqual({ issues: 0, decisions: 0, meetings: 0 });
    expect(outcome.skipped).toEqual([
      { kind: 'issue', id: theirs.id, reason: 'not_found' },
      { kind: 'issue', id: notTheirs.id, reason: 'not_found' },
      { kind: 'decision', id: decision.id, reason: 'not_found' },
    ]);
  });

  test('handing to someone outside the workspace, or back to themselves, moves nothing', async () => {
    const { leo, workspace, first } = await team();
    const stranger = await createActor('Stranger');
    for (const to of [stranger.id, leo.id]) {
      const refused = await handOver(leo, workspace.id, leo.id, { issues: [{ id: first.id, to }] });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('bad_teammate');
    }
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ assigneeId: issues.assigneeId })
      .from(issues)
      .where(eq(issues.id, first.id));
    expect(row?.assigneeId).toBe(leo.id);
  });

  test('a teammate cannot hand on someone else’s work', async () => {
    const { leo, ana, workspace, first } = await team();
    const refused = await handOver(ana, workspace.id, leo.id, {
      issues: [{ id: first.id, to: ana.id }],
    });
    expect(refused.statusCode).toBe(403);
  });

  test('a note over 2000 characters is refused', async () => {
    const { leo, workspace } = await team();
    const refused = await handOver(leo, workspace.id, leo.id, { note: 'x'.repeat(2001) });
    expect(refused.statusCode).toBe(400);
  });
});

describe('the handover note', () => {
  test('sent again with the same key, the handover is answered once and the note posted once', async () => {
    const { leo, workspace } = await team();
    const send = () =>
      request(`${ws(workspace.id)}/members/${leo.id}/handover`, {
        method: 'POST',
        actor: leo,
        payload: { note: 'Only once, please.' },
        headers: { 'idempotency-key': 'handover-retry-1' },
      });
    const first = (await send()).json() as Outcome;
    const again = (await send()).json() as Outcome;
    expect(again.noteId).toBe(first.noteId);
    const { ownerDb } = await getHarness();
    const notes = await ownerDb
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.workspaceId, workspace.id), eq(posts.kind, 'handover')));
    expect(notes).toHaveLength(1);
  });

  test('is a post on the team’s feed, named as from its writer after they have left', async () => {
    const { leo, ana, guest, workspace, elsewhere } = await team();
    const outcome = (
      await handOver(leo, workspace.id, leo.id, { note: 'The release notes live in Docs.' })
    ).json() as Outcome;
    expect(outcome.noteId).not.toBeNull();
    const left = await request(`${ws(workspace.id)}/members/me`, { method: 'DELETE', actor: leo });
    expect(left.statusCode).toBe(204);

    for (const reader of [ana, guest]) {
      const feed = (await request(`${ws(workspace.id)}/feed`, { actor: reader })).json();
      const note = feed.items.find(
        (item: { kind: string; post?: { id: string } }) => item.post?.id === outcome.noteId,
      );
      expect(note?.post).toMatchObject({
        kind: 'handover',
        authorId: leo.id,
        authorName: 'Leo',
        body: 'The release notes live in Docs.',
      });
    }
    // Leo's other workspace never hears of it.
    const theirs = (await request(`${ws(elsewhere.id)}/feed`, { actor: leo })).json();
    expect(JSON.stringify(theirs)).not.toContain('release notes');
  });

  test('an ordinary post names nobody beyond its author id', async () => {
    const { ana, workspace } = await team();
    await made(ana, `${ws(workspace.id)}/posts`, { body: 'Hello' }, 'post');
    const feed = (await request(`${ws(workspace.id)}/feed`, { actor: ana })).json();
    expect(feed.items[0].post.authorName).toBeNull();
  });
});

describe('leaving needs none of it', () => {
  test('a member leaves with everything still held, and it stays where it was', async () => {
    const { leo, workspace, first } = await team();
    const left = await request(`${ws(workspace.id)}/members/me`, { method: 'DELETE', actor: leo });
    expect(left.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ assigneeId: issues.assigneeId })
      .from(issues)
      .where(eq(issues.id, first.id));
    expect(row?.assigneeId).toBe(leo.id);
    expect(await ownerDb.select().from(posts).where(eq(posts.kind, 'handover'))).toEqual([]);
  });
});
