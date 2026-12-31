import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications, notify, workspaceMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import { turnOnDirect } from './direct-harness.ts';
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
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Courses are gone, but a seat may still be marked as a course's observer.
 * The team agreed only to an observer who saw counts, so that seat opens
 * nothing: the workspace is not listed for them and its routes answer not
 * found, as for a stranger. An admin can remove the seat, which needs no
 * course to exist. Nothing is deleted on its own.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** Mark someone's seat as a course's observer, as a course once did. */
async function mark(workspaceId: string, userId: string) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(workspaceMembers)
    .set({ observerSince: new Date() })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
}

async function markedObserver() {
  const owner = await createActor('Owner');
  const observer = await createActor('Observer');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await addMember(owner, workspace.id, observer, 'GUEST');
  await mark(workspace.id, observer.id);
  return { owner, observer, workspace };
}

/** An owner, an ordinary guest and an observer, both guests until `mark` is called. */
async function team() {
  const owner = await createActor('Owner');
  const observer = await createActor('Observer');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await addMember(owner, workspace.id, observer, 'GUEST');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  return {
    owner,
    observer,
    guest,
    workspace,
    ws,
    markObserver: () => mark(workspace.id, observer.id),
  };
}

const ids = (rows: { userId: string }[]) => rows.map((row) => row.userId);

const HOUR_MS = 60 * 60_000;

function myMeetings(actor: Actor) {
  const query = new URLSearchParams({
    from: new Date().toISOString(),
    to: new Date(Date.now() + 12 * HOUR_MS).toISOString(),
  });
  return request(`/me/meetings?${query}`, { actor });
}

describe('a seat still marked as a course’s observer', () => {
  test('opens nothing: not listed, and the workspace answers not found', async () => {
    const { observer, workspace } = await markedObserver();
    const listed = await request('/workspaces', { actor: observer });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().workspaces).toEqual([]);
    const opened = await request(`/workspaces/${workspace.id}/members`, { actor: observer });
    expect(opened.statusCode).toBe(404);
  });

  test('an ordinary guest still gets in, and an admin can remove the marked seat', async () => {
    const { owner, observer, workspace } = await markedObserver();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect(
      (await request(`/workspaces/${workspace.id}/members`, { actor: guest })).statusCode,
    ).toBe(200);
    const removed = await request(`/workspaces/${workspace.id}/members/${observer.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
  });
});

describe('a marked seat counts as no member anywhere', () => {
  test('the member list leaves them out, for the owner and for a guest alike', async () => {
    const { owner, observer, guest, ws, markObserver } = await team();
    await markObserver();
    for (const actor of [owner, guest]) {
      const listed = await request(`${ws}/members`, { actor });
      expect(listed.statusCode).toBe(200);
      expect(ids(listed.json().members)).toEqual([owner.id, guest.id]);
    }
    expect(ids((await request(`${ws}/members`, { actor: owner })).json().members)).not.toContain(
      observer.id,
    );
  });

  test('their profile here answers not found; the guest’s still shows', async () => {
    const { owner, observer, guest, ws, markObserver } = await team();
    await markObserver();
    expect((await request(`${ws}/people/${observer.id}`, { actor: owner })).statusCode).toBe(404);
    expect((await request(`${ws}/people/${guest.id}`, { actor: owner })).statusCode).toBe(200);
  });

  test('Your day shows them no meeting from the workspace; the guest still sees it', async () => {
    const { owner, observer, guest, ws, markObserver } = await team();
    const made = await request(`${ws}/meetings`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: 'Board meeting',
        startsAt: new Date(Date.now() + HOUR_MS).toISOString(),
        durationMinutes: 30,
        attendeeIds: [observer.id, guest.id],
      },
    });
    expect(made.statusCode).toBe(201);
    await markObserver();

    const theirs = await myMeetings(observer);
    expect(theirs.statusCode).toBe(200);
    expect(theirs.json().meetings).toEqual([]);
    const guests = (await myMeetings(guest)).json().meetings as { title: string }[];
    expect(guests.map((meeting) => meeting.title)).toEqual(['Board meeting']);
  });

  test('a new meeting cannot invite them', async () => {
    const { owner, observer, guest, ws, markObserver } = await team();
    await markObserver();
    const made = await request(`${ws}/meetings`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: 'Planning',
        startsAt: new Date(Date.now() + HOUR_MS).toISOString(),
        durationMinutes: 30,
        attendeeIds: [observer.id, guest.id],
      },
    });
    expect(made.statusCode).toBe(201);
    expect((await myMeetings(observer)).json().meetings).toEqual([]);
    expect((await myMeetings(guest)).json().meetings).toHaveLength(1);
  });

  test('a date for everyone lands on the guest’s day, not theirs', async () => {
    const { owner, observer, guest, workspace, ws, markObserver } = await team();
    await turnOnOrganizationMode(owner, workspace.id);
    const added = await request(`${ws}/org-dates`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Reregistration', rule: { kind: 'fixed', month: 3, day: 15 } },
    });
    expect(added.statusCode).toBe(201);
    await markObserver();

    const dayOf = async (actor: Actor) => {
      const answer = await request('/me/org-dates?on=2027-03-15', { actor });
      expect(answer.statusCode).toBe(200);
      return answer.json().dates as { name: string }[];
    };
    expect(await dayOf(observer)).toEqual([]);
    expect((await dayOf(guest)).map((date) => date.name)).toEqual(['Reregistration']);
  });

  test('nobody can start a direct message with them; the guest can still be written to', async () => {
    const { owner, observer, guest, workspace, ws, markObserver } = await team();
    await turnOnDirect(owner, workspace.id);
    await markObserver();
    const start = (other: Actor) =>
      request(`${ws}/direct`, { method: 'POST', actor: owner, payload: { userIds: [other.id] } });
    expect((await start(observer)).statusCode).toBe(404);
    expect((await start(guest)).statusCode).toBe(200);
  });

  test('an @mention does not reach them; the guest’s does', async () => {
    const { owner, observer, guest, workspace, ws, markObserver } = await team();
    const project = await createProject(owner, workspace.id);
    const issue = (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'The lift is stuck' },
      })
    ).json().issue as { id: string };
    await markObserver();

    const commented = await request(`${ws}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: `@${observer.username} and @${guest.username}, can you look?` },
    });
    expect(commented.statusCode).toBe(201);
    const mentions = commented.json().comment.mentions as { userId: string }[];
    expect(ids(mentions)).toEqual([guest.id]);
  });

  test('no notice of the workspace is made for them, though the guest’s is', async () => {
    const { owner, observer, guest, workspace, markObserver } = await team();
    await markObserver();
    const { db } = await getHarness();
    const notice = (userId: string) => ({
      userId,
      workspaceId: workspace.id,
      actorId: owner.id,
      kind: 'mention',
      entityType: 'workspace',
      entityId: workspace.id,
      dedupeKey: `observer-test:${userId}`,
      payload: {},
    });
    const made = await notify(db, [notice(observer.id), notice(guest.id)]);
    expect(made.map((row) => row.userId)).toEqual([guest.id]);
    const theirs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, observer.id));
    expect(theirs).toEqual([]);
  });

  test('invited again, they join afresh and are a member like any other', async () => {
    const { owner, observer, workspace, ws, markObserver } = await team();
    await markObserver();
    await addMember(owner, workspace.id, observer, 'GUEST');
    const listed = await request('/workspaces', { actor: observer });
    expect(listed.json().workspaces.map((w: { id: string }) => w.id)).toEqual([workspace.id]);
    expect(ids((await request(`${ws}/members`, { actor: owner })).json().members)).toContain(
      observer.id,
    );
  });
});
