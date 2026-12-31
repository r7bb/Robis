import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { meetings, workspaceMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Copy the last agenda: the items of the latest earlier meeting with any,
 * one of the same title first, without documents and without a presenter
 * who has left. For whoever may set the agenda, never an agent; never a
 * meeting of another workspace.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Previous = {
  from: { meetingId: string; title: string; startsAt: string } | null;
  items: {
    title: string;
    purpose: string;
    minutes: number | null;
    presenter: { id: string; name: string } | null;
    notes: string | null;
    consent: boolean;
    closed: boolean;
  }[];
};

const DAY_MS = 86_400_000;
const BASE = Date.UTC(2030, 0, 14, 10, 0);

async function meeting(ws: string, actor: Actor, title: string, day: number) {
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor,
    payload: { title, startsAt: new Date(BASE + day * DAY_MS), durationMinutes: 60 },
  });
  expect(made.statusCode).toBe(201);
  return made.json().meeting.id as string;
}

async function setAgenda(ws: string, actor: Actor, meetingId: string, items: object[]) {
  const set = await request(`${ws}/meetings/${meetingId}/agenda`, {
    method: 'PUT',
    actor,
    payload: { items },
  });
  expect(set.statusCode).toBe(200);
}

const previousOf = (ws: string, meetingId: string, actor: Actor) =>
  request(`${ws}/meetings/${meetingId}/agenda/previous`, { actor });

async function previous(ws: string, meetingId: string, actor: Actor): Promise<Previous> {
  const got = await previousOf(ws, meetingId, actor);
  expect(got.statusCode).toBe(200);
  return got.json() as Previous;
}

/** A workspace: its owner, an organiser, Ana and a guest. */
async function trust() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  for (const member of [organiser, ana]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { workspaceId: workspace.id, ws, owner, organiser, ana, guest };
}

describe('the agenda of the meeting before', () => {
  test('comes from the latest earlier meeting of the same title, without documents', async () => {
    const s = await trust();
    const doc = await request(`${s.ws}/documents`, {
      method: 'POST',
      actor: s.organiser,
      payload: { title: 'Accounts' },
    });
    expect(doc.statusCode).toBe(201);
    const older = await meeting(s.ws, s.organiser, 'Board', -14);
    const last = await meeting(s.ws, s.organiser, 'board', -7);
    const other = await meeting(s.ws, s.organiser, 'Fundraising', -2);
    const later = await meeting(s.ws, s.organiser, 'Board', 7);
    const now = await meeting(s.ws, s.organiser, 'Board', 0);
    await setAgenda(s.ws, s.organiser, older, [{ title: 'Old item' }]);
    await setAgenda(s.ws, s.organiser, last, [
      { title: 'Apologies', purpose: 'information', minutes: 5, consent: true },
      {
        title: 'Accounts',
        purpose: 'decision',
        minutes: 20,
        presenterId: s.ana.id,
        documentId: doc.json().document.id,
        notes: 'Approve them.',
      },
    ]);
    await setAgenda(s.ws, s.organiser, other, [{ title: 'Raffle' }]);
    await setAgenda(s.ws, s.organiser, later, [{ title: 'Not yet' }]);

    const got = await previous(s.ws, now, s.organiser);
    expect(got.from).toEqual({
      meetingId: last,
      title: 'board',
      startsAt: new Date(BASE - 7 * DAY_MS).toISOString(),
    });
    expect(got.items).toEqual([
      {
        title: 'Apologies',
        purpose: 'information',
        minutes: 5,
        presenter: null,
        notes: null,
        consent: true,
        closed: false,
      },
      {
        title: 'Accounts',
        purpose: 'decision',
        minutes: 20,
        presenter: { id: s.ana.id, name: 'Ana' },
        notes: 'Approve them.',
        consent: false,
        closed: false,
      },
    ]);
    expect(JSON.stringify(got)).not.toContain('document');
  });

  test('else from the latest earlier meeting with items; none gives no source', async () => {
    const s = await trust();
    const first = await meeting(s.ws, s.organiser, 'Committee', -10);
    const empty = await meeting(s.ws, s.organiser, 'Quiz night', -3);
    const now = await meeting(s.ws, s.organiser, 'Board', 0);
    expect(await previous(s.ws, now, s.organiser)).toEqual({ from: null, items: [] });

    await setAgenda(s.ws, s.organiser, first, [{ title: 'Terms of reference' }]);
    const got = await previous(s.ws, now, s.organiser);
    expect(got.from?.meetingId).toBe(first);
    expect(got.items.map((item) => item.title)).toEqual(['Terms of reference']);
    // The empty meeting in between is passed over.
    expect(got.from?.meetingId).not.toBe(empty);
    // The earliest meeting has nothing before it.
    expect(await previous(s.ws, first, s.organiser)).toEqual({ from: null, items: [] });
  });

  test('drops a presenter who has left the workspace', async () => {
    const s = await trust();
    const before = await meeting(s.ws, s.organiser, 'Board', -7);
    const now = await meeting(s.ws, s.organiser, 'Board', 0);
    await setAgenda(s.ws, s.organiser, before, [{ title: 'Report', presenterId: s.ana.id }]);
    const { ownerDb } = await getHarness();
    await ownerDb
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, s.workspaceId), eq(workspaceMembers.userId, s.ana.id)),
      );
    const got = await previous(s.ws, now, s.organiser);
    expect(got.items).toEqual([
      {
        title: 'Report',
        purpose: 'discussion',
        minutes: null,
        presenter: null,
        notes: null,
        consent: false,
        closed: false,
      },
    ]);
  });

  test('never comes from a meeting of another workspace', async () => {
    const s = await trust();
    const elsewhere = await createWorkspace(s.owner, 'Other Trust');
    const otherWs = `/workspaces/${elsewhere.id}`;
    const theirs = await meeting(otherWs, s.owner, 'Board', -7);
    await setAgenda(otherWs, s.owner, theirs, [{ title: 'Their item' }]);
    const now = await meeting(s.ws, s.organiser, 'Board', 0);
    expect(await previous(s.ws, now, s.organiser)).toEqual({ from: null, items: [] });
    // Nor is a meeting of another workspace found through this one.
    expect((await previousOf(s.ws, theirs, s.owner)).statusCode).toBe(404);
  });

  test('an admin may read it; a member or guest who does not organise the meeting may not', async () => {
    const s = await trust();
    const now = await meeting(s.ws, s.organiser, 'Board', 0);
    expect((await previousOf(s.ws, now, s.owner)).statusCode).toBe(200);
    expect((await previousOf(s.ws, now, s.ana)).statusCode).toBe(403);
    expect((await previousOf(s.ws, now, s.guest)).statusCode).toBe(403);
  });

  test('an agent may not read it, even one that organises the meeting', async () => {
    const s = await trust();
    const bot = await request(`${s.ws}/agents`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Minute bot', role: 'MEMBER' },
    });
    expect(bot.statusCode).toBe(201);
    const headers = { authorization: `Bearer ${bot.json().token.secret}` };
    const meetingId = await meeting(s.ws, s.organiser, 'Board', 0);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ organizerId: bot.json().agent.id as string })
      .where(eq(meetings.id, meetingId));
    const got = await request(`${s.ws}/meetings/${meetingId}/agenda/previous`, { headers });
    expect(got.statusCode).toBe(403);
  });
});
