import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { memberInterests, workspaceMembers } from '@robis/database';
import { INTEREST_WATCH_FOR_MAX } from '@robis/shared';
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
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Interest hints (organization mode): a member may give an entry in their
 * register of interests a name to watch for, and Robis tells them, and
 * only them, where a motion, an agenda item or a paper of a meeting
 * mentions it. Never anyone else: not another member, not an admin or the
 * owner, not a guest, an observer or an agent. Never across workspaces.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Hint = { entryId: string; watchFor: string };
type Motion = { id: string; text: string; yourInterestHints: Hint[] };
type PackHint = { kind: string; id: string; title: string; entries: Hint[] };

async function addSeat(ws: string, owner: Actor, name: string, holder: Actor) {
  const made = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name, voting: true },
  });
  expect(made.statusCode).toBe(201);
  const seat = made.json().seat as { id: string };
  const term = await request(`${ws}/seats/${seat.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: holder.id },
  });
  expect(term.statusCode).toBe(201);
}

async function makeDocument(ws: string, actor: Actor, title: string) {
  const made = await request(`${ws}/documents`, { method: 'POST', actor, payload: { title } });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}

async function entry(ws: string, actor: Actor, watchFor: string | null, kind = 'directorship') {
  const made = await request(`${ws}/interests`, {
    method: 'POST',
    actor,
    payload: { kind, description: `Director, ${watchFor ?? 'a charity'}`, watchFor },
  });
  expect(made.statusCode).toBe(201);
  return made.json().entry as { id: string; watchFor: string | null };
}

/**
 * A board: Ana and Ben hold voting seats, with an admin, a guest and an
 * agent. A meeting with a motion, two agenda items and two papers, some
 * naming Harbour Boats and some Kestrel. Ana watches for Harbour Boats.
 */
async function board() {
  const owner = await createActor('Owner');
  const admin = await createActor('Admin');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await turnOnOrganizationMode(owner, workspace.id);
  await addMember(owner, workspace.id, admin, 'ADMIN');
  for (const member of [ana, ben]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  await addSeat(ws, owner, 'President', ana);
  await addSeat(ws, owner, 'Treasurer', ben);
  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  const meetingMade = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Board, 14 January', startsAt: new Date(Date.now() + 3_600_000) },
  });
  expect(meetingMade.statusCode).toBe(201);
  const meetingId = meetingMade.json().meeting.id as string;
  const mtg = `${ws}/meetings/${meetingId}`;
  const moved = await request(`${mtg}/motions`, {
    method: 'POST',
    actor: ben,
    payload: { text: 'Award the moorings contract to harbour boats Ltd.' },
  });
  expect(moved.statusCode).toBe(201);
  const motionId = (moved.json().motions as Motion[]).at(-1)!.id;
  const agenda = await request(`${mtg}/agenda`, {
    method: 'PUT',
    actor: owner,
    payload: {
      items: [
        { title: 'Moorings', notes: 'Quotes from Harbour Boats and Kestrel' },
        { title: 'Repairs to the Harbour Boatshed' },
      ],
    },
  });
  expect(agenda.statusCode).toBe(200);
  const itemIds = (agenda.json().items as { id: string }[]).map((item) => item.id);
  const docs = {
    accounts: await makeDocument(ws, owner, 'Harbour Boats accounts'),
    plan: await makeDocument(ws, owner, 'Kestrel plan'),
  };
  const papers = await request(`${mtg}/papers`, {
    method: 'PUT',
    actor: owner,
    payload: { documentIds: [docs.accounts, docs.plan] },
  });
  expect(papers.statusCode).toBe(200);
  const watched = await entry(ws, ana, 'Harbour Boats');
  return {
    ws,
    mtg,
    workspace,
    owner,
    admin,
    ana,
    ben,
    guest,
    agent,
    motionId,
    itemIds,
    docs,
    watched,
  };
}

type Board = Awaited<ReturnType<typeof board>>;

/** A person by their session, or an agent by its token. */
type Reader = Actor | { authorization: string };
const as = (reader: Reader) =>
  'authorization' in reader ? { headers: reader } : { actor: reader };

async function motionHints(s: Board, reader: Reader): Promise<Hint[]> {
  const read = await request(`${s.mtg}/motions`, as(reader));
  expect(read.statusCode).toBe(200);
  return (read.json().motions as Motion[]).find((m) => m.id === s.motionId)!.yourInterestHints;
}

async function packHints(s: Board, reader: Reader): Promise<PackHint[]> {
  const read = await request(`${s.mtg}/interest-hints`, as(reader));
  expect(read.statusCode).toBe(200);
  return read.json().hints as PackHint[];
}

describe('hints on a meeting', () => {
  test('tell the entry’s owner which motion, agenda items and papers name it', async () => {
    const s = await board();
    const hint = { entryId: s.watched.id, watchFor: 'Harbour Boats' };
    expect(await motionHints(s, s.ana)).toEqual([hint]);
    expect(await packHints(s, s.ana)).toEqual([
      { kind: 'agenda_item', id: s.itemIds[0]!, title: 'Moorings', entries: [hint] },
      { kind: 'paper', id: s.docs.accounts, title: 'Harbour Boats accounts', entries: [hint] },
    ]);
  });

  test('are never shown to another member, an admin, the owner, a guest or an agent', async () => {
    const s = await board();
    const kestrel = await entry(s.ws, s.ben, 'Kestrel');
    const theirs = [{ entryId: kestrel.id, watchFor: 'Kestrel' }];
    expect(await motionHints(s, s.ben)).toEqual([]);
    expect((await packHints(s, s.ben)).map((h) => [h.title, h.entries])).toEqual([
      ['Moorings', theirs],
      ['Kestrel plan', theirs],
    ]);
    for (const actor of [s.admin, s.owner, s.guest, s.agent]) {
      expect(await motionHints(s, actor)).toEqual([]);
      expect(await packHints(s, actor)).toEqual([]);
    }
  });

  test('stop for a member made a guest, and an observer reads no meeting', async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    const ana = and(
      eq(workspaceMembers.workspaceId, s.workspace.id),
      eq(workspaceMembers.userId, s.ana.id),
    );
    await ownerDb.update(workspaceMembers).set({ role: 'GUEST' }).where(ana);
    expect(await motionHints(s, s.ana)).toEqual([]);
    expect(await packHints(s, s.ana)).toEqual([]);
    await ownerDb.update(workspaceMembers).set({ observerSince: new Date() }).where(ana);
    for (const url of [`${s.mtg}/motions`, `${s.mtg}/interest-hints`]) {
      const read = await request(url, { actor: s.ana });
      expect([url, read.statusCode]).toEqual([url, 404]);
    }
  });

  test('use only this workspace’s entries', async () => {
    const s = await board();
    const other = await createWorkspace(s.ana, 'Sailing Club');
    await turnOnOrganizationMode(s.ana, other.id);
    await entry(`/workspaces/${other.id}`, s.ana, 'Kestrel');
    expect((await packHints(s, s.ana)).map((h) => h.entries.map((e) => e.watchFor))).toEqual([
      ['Harbour Boats'],
      ['Harbour Boats'],
    ]);
  });

  test('are none with organization mode off, and the pack’s still answers', async () => {
    const s = await board();
    const off = await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect(await packHints(s, s.ana)).toEqual([]);
    expect((await request(`${s.mtg}/motions`, { actor: s.ana })).statusCode).toBe(404);
  });

  test('are not found for another workspace’s meeting or a stranger', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    expect((await request(`${s.mtg}/interest-hints`, { actor: stranger })).statusCode).toBe(404);
    const elsewhere = await createWorkspace(s.ana, 'Sailing Club');
    const meetingId = s.mtg.split('/').at(-1);
    const wrong = `/workspaces/${elsewhere.id}/meetings/${meetingId}/interest-hints`;
    expect((await request(wrong, { actor: s.ana })).statusCode).toBe(404);
  });
});

describe('a name to watch for', () => {
  test('is kept, changed and cleared, and shown to its owner alone in the register', async () => {
    const s = await board();
    const url = `${s.ws}/interests/${s.watched.id}`;
    const changed = await request(url, {
      method: 'PATCH',
      actor: s.ana,
      payload: { watchFor: '  Kestrel  ' },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().entry.watchFor).toBe('Kestrel');
    const entriesOf = async (reader: Actor) =>
      (
        (await request(`${s.ws}/interests`, { actor: reader })).json().people as {
          userId: string;
          entries: { watchFor: string | null }[];
        }[]
      ).find((p) => p.userId === s.ana.id)!.entries;
    expect((await entriesOf(s.ana)).map((e) => e.watchFor)).toEqual(['Kestrel']);
    for (const reader of [s.ben, s.admin, s.owner]) {
      expect((await entriesOf(reader)).map((e) => e.watchFor)).toEqual([null]);
    }
    const cleared = await request(url, {
      method: 'PATCH',
      actor: s.ana,
      payload: { watchFor: null },
    });
    expect(cleared.json().entry.watchFor).toBeNull();
    expect(await motionHints(s, s.ana)).toEqual([]);
  });

  test('is refused too short, too long or with control characters', async () => {
    const s = await board();
    for (const watchFor of [
      'H',
      'x'.repeat(INTEREST_WATCH_FOR_MAX + 1),
      'Harbour\u0000Boats',
      'A\tB',
    ]) {
      const made = await request(`${s.ws}/interests`, {
        method: 'POST',
        actor: s.ana,
        payload: { kind: 'other', description: 'Something', watchFor },
      });
      expect([watchFor, made.statusCode]).toEqual([watchFor, 400]);
      const changed = await request(`${s.ws}/interests/${s.watched.id}`, {
        method: 'PATCH',
        actor: s.ana,
        payload: { watchFor },
      });
      expect([watchFor, changed.statusCode]).toEqual([watchFor, 400]);
    }
  });

  test('goes with the account when it is deleted', async () => {
    const s = await board();
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ id: memberInterests.id })
      .from(memberInterests)
      .where(eq(memberInterests.userId, s.ana.id));
    expect(left).toEqual([]);
  });
});
