import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';
import { board, type Trust } from './resolutions-setup.ts';

/**
 * Closed session agenda items (organization mode): an agenda editor marks
 * an item closed; members and up read it in full; a guest or an agent
 * reading the meeting gets it with no title, notes, presenter or
 * document, on the agenda, in the pack (which reads the same agenda) and
 * while it runs, and never finds its words in search or interest hints.
 * A closed item is never a consent item, and only organization mode marks
 * one. Copy the last agenda keeps the flag. A guest never copies or sets
 * an agenda.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** Words unusual enough that finding them in a response means they leaked. */
const SECRET = { title: 'Quillfeather severance', notes: 'Advice from Marrowby counsel' };

type Item = {
  id: string;
  title: string | null;
  notes: string | null;
  presenter: { id: string; name: string } | null;
  document: { id: string; title: string } | null;
  purpose: string;
  minutes: number | null;
  startsAt: string;
  consent: boolean;
  closed: boolean;
  ownPaper: boolean;
};
type Agenda = { items: Item[]; running: { itemId: string } | null };
type Who = Actor | { authorization: string };

const as = (who: Who) => ('authorization' in who ? { headers: who } : { actor: who });

async function meeting(s: { ws: string; owner: Actor }, title: string, hoursAhead: number) {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: { title, startsAt: new Date(Date.now() + hoursAhead * 3_600_000) },
  });
  expect(made.statusCode).toBe(201);
  return `${s.ws}/meetings/${made.json().meeting.id as string}`;
}

const put = (mtg: string, who: Actor, items: object[]) =>
  request(`${mtg}/agenda`, { method: 'PUT', actor: who, payload: { items } });

async function agendaAs(mtg: string, who: Who): Promise<Agenda> {
  const got = await request(`${mtg}/agenda`, as(who));
  expect(got.statusCode).toBe(200);
  return got.json() as Agenda;
}

/** A board's meeting whose admin sets an agenda with one closed item between two open ones. */
async function closedAgenda(s: Trust) {
  const mtg = await meeting(s, 'Board, 14 January', 24);
  const doc = await request(`${s.ws}/documents`, {
    method: 'POST',
    actor: s.owner,
    payload: { title: 'Pay review' },
  });
  expect(doc.statusCode).toBe(201);
  const set = await put(mtg, s.adm, [
    { title: 'Welcome', purpose: 'information', minutes: 5 },
    {
      title: SECRET.title,
      purpose: 'decision',
      minutes: 20,
      presenterId: s.ana.id,
      documentId: doc.json().document.id as string,
      notes: SECRET.notes,
      closed: true,
    },
    { title: 'Budget', purpose: 'decision', minutes: 15 },
  ]);
  expect(set.statusCode).toBe(200);
  return { mtg, items: (set.json() as Agenda).items };
}

describe('marking an item closed', () => {
  test('an admin marks it; a member reads it in full', async () => {
    const s = await board();
    const { mtg, items } = await closedAgenda(s);
    expect(items.map((item) => item.closed)).toEqual([false, true, false]);
    const read = (await agendaAs(mtg, s.eve)).items[1]!;
    expect(read).toMatchObject({
      title: SECRET.title,
      notes: SECRET.notes,
      presenter: { id: s.ana.id },
      document: { title: 'Pay review' },
      closed: true,
    });
  });

  test('a guest and an agent get the item with no title, notes, presenter or document', async () => {
    const s = await board();
    const { mtg } = await closedAgenda(s);
    const full = (await agendaAs(mtg, s.ana)).items[1]!;
    for (const who of [s.guest, s.agent] as Who[]) {
      const got = await request(`${mtg}/agenda`, as(who));
      expect(got.statusCode).toBe(200);
      expect(got.body).not.toContain('Quillfeather');
      expect(got.body).not.toContain('Marrowby');
      expect(got.body).not.toContain('Pay review');
      const { items } = got.json() as Agenda;
      expect(items[1]).toEqual({
        ...full,
        title: null,
        notes: null,
        presenter: null,
        document: null,
        // Ana presents it, so she may add its paper; they may not.
        ownPaper: false,
      });
      expect(items.map((item) => item.title)).toEqual(['Welcome', null, 'Budget']);
    }
  });

  test('while it runs, a guest sees which item is running and still no title', async () => {
    const s = await board();
    const { mtg, items } = await closedAgenda(s);
    for (const action of ['start', 'next']) {
      const step = await request(`${mtg}/agenda/step`, {
        method: 'POST',
        actor: s.owner,
        payload: { action },
      });
      expect(step.statusCode).toBe(200);
    }
    for (const who of [s.guest, s.agent] as Who[]) {
      const read = await agendaAs(mtg, who);
      expect(read.running?.itemId).toBe(items[1]!.id);
      expect(read.items[1]).toMatchObject({ title: null, closed: true });
    }
    expect((await agendaAs(mtg, s.ben)).items[1]!.title).toBe(SECRET.title);
  });

  test('search never finds its words, for a guest or a member', async () => {
    const s = await board();
    await closedAgenda(s);
    for (const who of [s.guest, s.eve, s.owner]) {
      const found = await request(`${s.ws}/search?q=Quillfeather`, { actor: who });
      expect(found.statusCode).toBe(200);
      expect(JSON.stringify(found.json().results)).not.toContain('Quillfeather');
    }
  });

  test('interest hints name it only to its member, never to a guest or an agent', async () => {
    const s = await board();
    const { mtg, items } = await closedAgenda(s);
    const made = await request(`${s.ws}/interests`, {
      method: 'POST',
      actor: s.ana,
      payload: {
        kind: 'directorship',
        description: 'Director, Quillfeather',
        watchFor: 'Quillfeather',
      },
    });
    expect(made.statusCode).toBe(201);
    const hints = await request(`${mtg}/interest-hints`, { actor: s.ana });
    expect(hints.statusCode).toBe(200);
    expect(hints.json().hints).toMatchObject([
      { kind: 'agenda_item', id: items[1]!.id, title: SECRET.title },
    ]);
    for (const who of [s.guest, s.agent] as Who[]) {
      const theirs = await request(`${mtg}/interest-hints`, as(who));
      expect(theirs.statusCode).toBe(200);
      expect(theirs.json().hints).toEqual([]);
    }
  });
});

describe('what a save refuses', () => {
  test('a closed item on the consent agenda', async () => {
    const s = await board();
    const mtg = await meeting(s, 'Board', 24);
    const refused = await put(mtg, s.owner, [{ title: 'Pay', closed: true, consent: true }]);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('closed_not_consent');
    expect((await agendaAs(mtg, s.owner)).items).toEqual([]);
  });

  test('marking an item closed with organization mode off; one already closed may stay', async () => {
    const s = await board();
    const mtg = await meeting(s, 'Board', 24);
    const set = await put(mtg, s.owner, [{ title: 'Pay', closed: true }]);
    expect(set.statusCode).toBe(200);
    const kept = (set.json() as Agenda).items[0]!;
    const off = await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);

    const fresh = await put(mtg, s.owner, [
      { id: kept.id, title: 'Pay', closed: true },
      { title: 'Lease', closed: true },
    ]);
    expect(fresh.statusCode).toBe(400);
    expect(fresh.json().error).toBe('closed_needs_organization');
    const again = await put(mtg, s.owner, [{ id: kept.id, title: 'Pay review', closed: true }]);
    expect(again.statusCode).toBe(200);
    expect((await agendaAs(mtg, s.guest)).items[0]).toMatchObject({ title: null, closed: true });
  });

  test('in a workspace that never had organization mode', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Book Club');
    const mtg = await meeting({ ws: `/workspaces/${workspace.id}`, owner }, 'Monthly', 24);
    const refused = await put(mtg, owner, [{ title: 'Pay', closed: true }]);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('closed_needs_organization');
  });
});

describe('copy the last agenda', () => {
  test('keeps the flag while organization mode is on, and drops it once off', async () => {
    const s = await board();
    await closedAgenda(s);
    const next = await meeting(s, 'Board, 14 January', 24 * 7);
    const copied = await request(`${next}/agenda/previous`, { actor: s.owner });
    expect(copied.statusCode).toBe(200);
    expect(copied.json().items).toMatchObject([
      { title: 'Welcome', closed: false },
      { title: SECRET.title, notes: SECRET.notes, closed: true, consent: false },
      { title: 'Budget', closed: false },
    ]);

    await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    const later = await request(`${next}/agenda/previous`, { actor: s.owner });
    expect((later.json().items as { closed: boolean }[]).map((item) => item.closed)).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe('a guest', () => {
  test('never copies or sets an agenda, even of a meeting they organised as a member', async () => {
    const s = await board();
    await closedAgenda(s);
    const own = await meeting({ ws: s.ws, owner: s.eve }, 'Board, 14 January', 24 * 7);
    const demoted = await request(`${s.ws}/members/${s.eve.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { role: 'GUEST' },
    });
    expect(demoted.statusCode).toBe(200);
    for (const who of [s.eve, s.guest]) {
      const copied = await request(`${own}/agenda/previous`, { actor: who });
      expect(copied.statusCode).toBe(403);
      expect(copied.body).not.toContain('Quillfeather');
      expect((await put(own, who, [{ title: 'Pay', closed: false }])).statusCode).toBe(403);
    }
  });
});

describe('another workspace', () => {
  test('is unaffected: its guest reads its own open items in full', async () => {
    const s = await board();
    await closedAgenda(s);
    const owner = await createActor('Other owner');
    const guest = await createActor('Other guest');
    const other = await createWorkspace(owner, 'Lighthouse Trust');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, guest, 'GUEST');
    const mtg = await meeting({ ws: `/workspaces/${other.id}`, owner }, 'Board', 24);
    expect((await put(mtg, owner, [{ title: SECRET.title }])).statusCode).toBe(200);
    expect((await agendaAs(mtg, guest)).items).toMatchObject([
      { title: SECRET.title, closed: false },
    ]);
    // Nor does the first workspace's guest reach it.
    expect((await request(`${mtg}/agenda`, { actor: s.guest })).statusCode).toBe(404);
  });
});
