import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, documents, meetings } from '@robis/database';
import { MEETING_AGENDA_MAX } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * A meeting's agenda: its items in order, each with a purpose, minutes, a
 * presenter and a document. Its organiser or an admin sets it, never an
 * agent; everyone who reads the meeting reads it, each document only where
 * they may open it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = {
  id: string;
  position: number;
  title: string;
  purpose: string;
  minutes: number | null;
  presenter: { id: string; name: string } | null;
  document: { id: string; title: string } | null;
  notes: string | null;
  startsAt: string;
};
type Agenda = { items: Item[]; canEdit: boolean; totalMinutes: number; meetingMinutes: number };

const STARTS_AT = new Date(Date.UTC(2030, 0, 14, 10, 0));

async function makeDocument(ws: string, actor: Actor, title: string, extra: object = {}) {
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

/** A board: its owner, the meeting's organiser, Ana and a guest, an agent, and two documents. */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  for (const member of [organiser, ana]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser,
    payload: { title: 'Board, 14 January', startsAt: STARTS_AT, durationMinutes: 60 },
  });
  expect(made.statusCode).toBe(201);
  const meetingId = made.json().meeting.id as string;
  const bot = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minute bot', role: 'MEMBER' },
  });
  expect(bot.statusCode).toBe(201);
  const agent = {
    id: bot.json().agent.id as string,
    headers: { authorization: `Bearer ${bot.json().token.secret}` },
  };
  const docs = {
    accounts: await makeDocument(ws, owner, 'Accounts'),
    plan: await makeDocument(ws, owner, 'Plan for the year'),
  };
  return {
    workspaceId: workspace.id,
    ws,
    agenda: `${ws}/meetings/${meetingId}/agenda`,
    meetingId,
    owner,
    organiser,
    ana,
    guest,
    agent,
    docs,
  };
}

type Board = Awaited<ReturnType<typeof board>>;

const setAgenda = (s: Board, actor: Actor, items: object[]) =>
  request(s.agenda, { method: 'PUT', actor, payload: { items } });

async function read(s: Board, actor: Actor): Promise<Agenda> {
  const got = await request(s.agenda, { actor });
  expect(got.statusCode).toBe(200);
  return got.json() as Agenda;
}

describe('setting a meeting’s agenda', () => {
  test('the organiser sets it in order, with times, and everyone in the workspace reads it', async () => {
    const s = await board();
    const set = await setAgenda(s, s.organiser, [
      { title: 'Apologies', purpose: 'information', minutes: 5 },
      {
        title: 'Accounts',
        purpose: 'decision',
        minutes: 20,
        presenterId: s.ana.id,
        documentId: s.docs.accounts,
        notes: '  Approve the year’s accounts.  ',
      },
      { title: 'Any other business', notes: '' },
      { title: 'Plan', minutes: 45 },
    ]);
    expect(set.statusCode).toBe(200);
    const answer = set.json() as Agenda;
    expect(answer).toMatchObject({ canEdit: true, totalMinutes: 70, meetingMinutes: 60 });
    expect(answer.items).toMatchObject([
      { position: 0, title: 'Apologies', purpose: 'information', minutes: 5, presenter: null },
      {
        position: 1,
        purpose: 'decision',
        presenter: { id: s.ana.id, name: 'Ana' },
        document: { id: s.docs.accounts, title: 'Accounts' },
        notes: 'Approve the year’s accounts.',
      },
      { position: 2, purpose: 'discussion', minutes: null, document: null, notes: null },
      { position: 3, title: 'Plan', minutes: 45 },
    ]);
    // Each starts when the items before it end; one without minutes moves the clock by nothing.
    expect(
      answer.items.map((item) => new Date(item.startsAt).getTime() - STARTS_AT.getTime()),
    ).toEqual([0, 5, 25, 25].map((minutes) => minutes * 60_000));

    for (const reader of [s.ana, s.guest]) {
      const seen = await read(s, reader);
      expect(seen.canEdit).toBe(false);
      expect(seen.items.map((item) => item.title)).toEqual([
        'Apologies',
        'Accounts',
        'Any other business',
        'Plan',
      ]);
    }

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, s.meetingId), eq(auditEvents.eventType, 'meeting.agenda_set')),
      );
    expect(trail.map((row) => JSON.parse(String(row.payload)))).toEqual([
      { title: 'Board, 14 January', count: 4 },
    ]);
  });

  test('an admin may set it; a member or guest who does not organise it may not', async () => {
    const s = await board();
    expect((await setAgenda(s, s.owner, [{ title: 'Welcome' }])).statusCode).toBe(200);
    for (const outsider of [s.ana, s.guest]) {
      expect((await setAgenda(s, outsider, [{ title: 'Mine' }])).statusCode).toBe(403);
    }
    expect((await read(s, s.ana)).items.map((item) => item.title)).toEqual(['Welcome']);
  });

  test('an agent may not set it, even one that organises the meeting', async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ organizerId: s.agent.id })
      .where(eq(meetings.id, s.meetingId));
    const refused = await request(s.agenda, {
      method: 'PUT',
      headers: s.agent.headers,
      payload: { items: [{ title: 'Bot business' }] },
    });
    expect(refused.statusCode).toBe(403);
    const seen = await request(s.agenda, { headers: s.agent.headers });
    expect(seen.statusCode).toBe(200);
    expect(seen.json()).toMatchObject({ canEdit: false, items: [] });
  });

  test(`more than ${MEETING_AGENDA_MAX} items, an empty title or too many minutes are refused`, async () => {
    const s = await board();
    const many = Array.from({ length: MEETING_AGENDA_MAX + 1 }, (_, n) => ({ title: `Item ${n}` }));
    const tooMany = await setAgenda(s, s.organiser, many);
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('validation_failed');
    const full = await setAgenda(s, s.organiser, many.slice(0, MEETING_AGENDA_MAX));
    expect(full.statusCode).toBe(200);
    for (const bad of [
      { title: '   ' },
      { title: 'Long', minutes: 241 },
      { title: 'No', minutes: 0 },
    ]) {
      const refused = await setAgenda(s, s.organiser, [bad]);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('validation_failed');
    }
    expect((await read(s, s.ana)).items).toHaveLength(MEETING_AGENDA_MAX);
  });

  test('a presenter outside the workspace, or who has left it, is refused', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    for (const presenterId of [stranger.id, s.ana.id, crypto.randomUUID()]) {
      const refused = await setAgenda(s, s.organiser, [{ title: 'Report', presenterId }]);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('presenter_not_member');
    }
    expect((await read(s, s.organiser)).items).toEqual([]);
  });

  test('an item whose presenter has since left still saves as it was', async () => {
    const s = await board();
    const set = await setAgenda(s, s.organiser, [{ title: 'Report', presenterId: s.ana.id }]);
    const item = (set.json() as Agenda).items[0]!;
    await request(`${s.ws}/members/${s.ana.id}`, { method: 'DELETE', actor: s.owner });
    const again = await setAgenda(s, s.organiser, [
      { id: item.id, title: 'Report, revised', presenterId: s.ana.id },
    ]);
    expect(again.statusCode).toBe(200);
    expect((again.json() as Agenda).items[0]).toMatchObject({
      id: item.id,
      presenter: { id: s.ana.id },
    });
  });

  test('an item’s presenter who deletes their account presents it no more; the item stays', async () => {
    const s = await board();
    await setAgenda(s, s.organiser, [{ title: 'Report', presenterId: s.ana.id }]);
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBeLessThan(300);
    expect((await read(s, s.organiser)).items).toMatchObject([
      { title: 'Report', presenter: null },
    ]);
  });

  test('a draft, or a document of another workspace, is refused', async () => {
    const s = await board();
    const mine = await makeDocument(s.ws, s.organiser, 'My notes', { draft: true });
    const theirs = await makeDocument(s.ws, s.ana, 'Ana’s notes', { draft: true });
    const elsewhere = await createWorkspace(s.organiser, 'Elsewhere');
    const stray = await makeDocument(`/workspaces/${elsewhere.id}`, s.organiser, 'Stray');
    const own = await setAgenda(s, s.organiser, [{ title: 'Notes', documentId: mine }]);
    expect(own.statusCode).toBe(400);
    expect(own.json().error).toBe('agenda_document_is_draft');
    for (const documentId of [theirs, stray]) {
      const refused = await setAgenda(s, s.organiser, [{ title: 'Notes', documentId }]);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('agenda_document_not_found');
    }
    expect((await read(s, s.organiser)).items).toEqual([]);
  });

  test('a save replaces the list: items sent back keep their ids, those left off go', async () => {
    const s = await board();
    const first = (
      await setAgenda(s, s.organiser, [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }])
    ).json() as Agenda;
    const [one, , three] = first.items;
    const second = await setAgenda(s, s.organiser, [
      { id: three!.id, title: 'Three', minutes: 10 },
      { title: 'Four' },
      { id: one!.id, title: 'One, renamed' },
      // An id that is not on this agenda is a new item.
      { id: crypto.randomUUID(), title: 'Five' },
    ]);
    expect(second.statusCode).toBe(200);
    const items = (second.json() as Agenda).items;
    expect(items.map((item) => [item.position, item.title])).toEqual([
      [0, 'Three'],
      [1, 'Four'],
      [2, 'One, renamed'],
      [3, 'Five'],
    ]);
    expect(items[0]!.id).toBe(three!.id);
    expect(items[2]!.id).toBe(one!.id);
    expect((await setAgenda(s, s.organiser, [])).json().items).toEqual([]);
  });

  test('a meeting of another workspace, or none, is not found', async () => {
    const s = await board();
    const elsewhere = await createWorkspace(s.organiser, 'Elsewhere');
    const wrong = `/workspaces/${elsewhere.id}/meetings/${s.meetingId}/agenda`;
    expect((await request(wrong, { actor: s.organiser })).statusCode).toBe(404);
    const put = await request(wrong, {
      method: 'PUT',
      actor: s.organiser,
      payload: { items: [] },
    });
    expect(put.statusCode).toBe(404);
    expect((await request(`${s.ws}/meetings/nope/agenda`, { actor: s.ana })).statusCode).toBe(404);
  });
});

describe('a linked document', () => {
  async function privateDocument(s: Board) {
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    return makeDocument(s.ws, s.owner, 'Legal advice', { projectId: made.json().project.id });
  }

  test('on a private board shows only to its people; the item stays for everyone', async () => {
    const s = await board();
    const hidden = await privateDocument(s);
    const set = await setAgenda(s, s.owner, [{ title: 'Legal', documentId: hidden }]);
    expect(set.statusCode).toBe(200);
    expect((await read(s, s.owner)).items[0]?.document).toEqual({
      id: hidden,
      title: 'Legal advice',
    });
    const asAna = await read(s, s.ana);
    expect(asAna.items).toMatchObject([{ title: 'Legal', document: null }]);
  });

  test('an editor who cannot open it keeps it on save; naming it is refused', async () => {
    const s = await board();
    const hidden = await privateDocument(s);
    const set = (await setAgenda(s, s.owner, [{ title: 'Legal', documentId: hidden }])).json();
    const item = (set as Agenda).items[0]!;

    const saved = await setAgenda(s, s.organiser, [
      { title: 'New first item' },
      { id: item.id, title: 'Legal, renamed', documentId: null },
    ]);
    expect(saved.statusCode).toBe(200);
    expect((saved.json() as Agenda).items[1]?.document).toBeNull();
    expect((await read(s, s.owner)).items[1]).toMatchObject({
      id: item.id,
      title: 'Legal, renamed',
      document: { id: hidden },
    });

    // A new item never takes it, and the editor cannot name it.
    const named = await setAgenda(s, s.organiser, [{ title: 'Legal', documentId: hidden }]);
    expect(named.json().error).toBe('agenda_document_not_found');
    // One the editor can open replaces it.
    await setAgenda(s, s.organiser, [{ id: item.id, title: 'Legal', documentId: s.docs.plan }]);
    expect((await read(s, s.owner)).items[0]?.document?.id).toBe(s.docs.plan);
  });

  test('an editor who can open it takes it off by sending none', async () => {
    const s = await board();
    const set = await setAgenda(s, s.organiser, [{ title: 'Plan', documentId: s.docs.plan }]);
    const item = (set.json() as Agenda).items[0]!;
    const cleared = await setAgenda(s, s.organiser, [{ id: item.id, title: 'Plan' }]);
    expect((cleared.json() as Agenda).items[0]?.document).toBeNull();
  });

  test('deleted, it leaves the item without a document', async () => {
    const s = await board();
    await setAgenda(s, s.organiser, [{ title: 'Accounts', documentId: s.docs.accounts }]);
    const { ownerDb } = await getHarness();
    await ownerDb.delete(documents).where(eq(documents.id, s.docs.accounts));
    expect((await read(s, s.ana)).items).toMatchObject([{ title: 'Accounts', document: null }]);
  });
});
