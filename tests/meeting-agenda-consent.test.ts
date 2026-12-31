import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, users } from '@robis/database';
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
import { board, type Trust } from './resolutions-setup.ts';

/**
 * A meeting's consent agenda: routine items adopted by one motion unless a
 * member takes one out to discuss it. Any member who takes part in motions
 * takes an item out, until the motion stands; in organization mode a
 * voting seat's holder moves it, in words Robis writes, and it goes on
 * like any motion.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = {
  id: string;
  title: string;
  consent: boolean;
  pulled: { by: { id: string; name: string } | null; at: string } | null;
};
type Agenda = {
  items: Item[];
  consent: {
    items: number;
    pulled: number;
    motionId: string | null;
    motionState: string | null;
    mayPull: boolean;
    mayMove: boolean;
  };
};
type Motion = { id: string; text: string; state: string; consentAgenda: boolean };
type Who = Actor | { authorization: string };

const as = (who: Who) => ('authorization' in who ? { headers: who } : { actor: who });

/** A board in organization mode with a meeting, its agenda set by the owner. */
async function meetingWith(s: Trust, items: { title: string; consent?: boolean }[]) {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: {
      title: 'Board, 14 January',
      startsAt: new Date(Date.UTC(2030, 0, 14, 10)),
      durationMinutes: 60,
    },
  });
  expect(made.statusCode).toBe(201);
  const meeting = `${s.ws}/meetings/${made.json().meeting.id as string}`;
  const set = await request(`${meeting}/agenda`, {
    method: 'PUT',
    actor: s.owner,
    payload: { items: items.map((item) => ({ purpose: 'decision', ...item })) },
  });
  expect(set.statusCode).toBe(200);
  return { meeting, items: (set.json() as Agenda).items };
}

const pull = (meeting: string, itemId: string, who: Who) =>
  request(`${meeting}/agenda/${itemId}/pull`, { method: 'POST', ...as(who) });

const move = (meeting: string, who: Who) =>
  request(`${meeting}/agenda/consent-motion`, { method: 'POST', ...as(who), payload: {} });

async function agendaAs(meeting: string, who: Who): Promise<Agenda> {
  const got = await request(`${meeting}/agenda`, as(who));
  expect(got.statusCode).toBe(200);
  return got.json() as Agenda;
}

async function motionsOf(meeting: string, who: Actor): Promise<Motion[]> {
  const got = await request(`${meeting}/motions`, { actor: who });
  expect(got.statusCode).toBe(200);
  return got.json().motions as Motion[];
}

const ROUTINE = [
  { title: 'Minutes of December', consent: true },
  { title: 'Treasurer’s report', consent: true },
  { title: 'Budget for 2030' },
  { title: 'Appoint the auditor', consent: true },
];

describe('taking an item off the consent agenda', () => {
  test('the agenda says how many items are on it, and who may do what', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    expect(items.map((item) => item.consent)).toEqual([true, true, false, true]);
    expect((await agendaAs(meeting, s.ana)).consent).toEqual({
      items: 3,
      pulled: 0,
      motionId: null,
      motionState: null,
      mayPull: true,
      mayMove: true,
    });
    expect((await agendaAs(meeting, s.eve)).consent).toMatchObject({
      mayPull: true,
      mayMove: false,
    });
    expect((await agendaAs(meeting, s.guest)).consent).toMatchObject({ mayPull: false });
    expect((await agendaAs(meeting, s.agent)).consent).toMatchObject({ mayPull: false });
  });

  test('a member takes one out, once; a guest, an agent and an item not on it are refused', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    const report = items[1]!.id;
    const pulled = await pull(meeting, report, s.eve);
    expect(pulled.statusCode).toBe(200);
    const after = pulled.json() as Agenda;
    expect(after.items[1]!.pulled).toMatchObject({ by: { id: s.eve.id, name: 'Eve' } });
    expect(after.consent).toMatchObject({ items: 3, pulled: 1 });
    expect((await pull(meeting, report, s.ana)).statusCode).toBe(200);
    expect((await agendaAs(meeting, s.ana)).items[1]!.pulled?.by?.id).toBe(s.eve.id);

    const { db } = await getHarness();
    const trail = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, s.workspaceId),
          eq(auditEvents.eventType, 'meeting.agenda_pulled'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(JSON.parse(String(trail[0]!.payload))).toMatchObject({
      title: 'Board, 14 January',
      item: 'Treasurer’s report',
    });

    expect((await pull(meeting, items[0]!.id, s.guest)).statusCode).toBe(403);
    expect((await pull(meeting, items[0]!.id, s.agent)).statusCode).toBe(403);
    const budget = await pull(meeting, items[2]!.id, s.eve);
    expect(budget.statusCode).toBe(409);
    expect(budget.json().error).toBe('not_consent');
    expect((await pull(meeting, crypto.randomUUID(), s.eve)).statusCode).toBe(404);
  });

  test('outside organization mode items come out, but nobody moves the consent agenda', async () => {
    const owner = await createActor('Owner');
    const ana = await createActor('Ana');
    const workspace = await createWorkspace(owner, 'Book club');
    await addMember(owner, workspace.id, ana, 'MEMBER');
    const s = { ws: `/workspaces/${workspace.id}`, owner } as Trust;
    const { meeting, items } = await meetingWith(s, ROUTINE);
    expect((await agendaAs(meeting, ana)).consent).toMatchObject({ mayPull: true, mayMove: false });
    expect((await pull(meeting, items[0]!.id, ana)).statusCode).toBe(200);
    expect((await move(meeting, ana)).statusCode).toBe(404);
  });

  test('another workspace finds neither the item nor the meeting', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    const stranger = await createActor('Stranger');
    await createWorkspace(stranger, 'Elsewhere');
    expect((await pull(meeting, items[0]!.id, stranger)).statusCode).toBe(404);
    expect((await move(meeting, stranger)).statusCode).toBe(404);
  });
});

describe('a deleted account', () => {
  test('leaves the item it took out taken out, no longer saying by whom', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    await pull(meeting, items[0]!.id, s.eve);
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.eve,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBeLessThan(300);
    const after = await agendaAs(meeting, s.ana);
    expect(after.items[0]!.pulled).toMatchObject({ by: null });
    expect(after.consent.pulled).toBe(1);
  });
});

describe('saving the agenda', () => {
  test('keeps an item taken out while it stays a consent item; unticking it clears that', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    await pull(meeting, items[0]!.id, s.eve);
    const back = items.map(({ id, title, consent }) => ({ id, title, consent }));
    const kept = await request(`${meeting}/agenda`, {
      method: 'PUT',
      actor: s.owner,
      payload: { items: back },
    });
    expect((kept.json() as Agenda).items[0]!.pulled?.by?.id).toBe(s.eve.id);
    const off = await request(`${meeting}/agenda`, {
      method: 'PUT',
      actor: s.owner,
      payload: { items: back.map((item, i) => (i === 0 ? { ...item, consent: false } : item)) },
    });
    expect((off.json() as Agenda).items[0]).toMatchObject({ consent: false, pulled: null });
    const on = await request(`${meeting}/agenda`, {
      method: 'PUT',
      actor: s.owner,
      payload: { items: back },
    });
    expect((on.json() as Agenda).items[0]).toMatchObject({ consent: true, pulled: null });
  });
});

describe('moving the consent agenda', () => {
  test('only the holder of a voting seat moves it, and only with items on it', async () => {
    const s = await board();
    const { meeting } = await meetingWith(s, ROUTINE);
    for (const who of [s.eve, s.dee, s.agent])
      expect((await move(meeting, who)).statusCode).toBe(403);
    expect((await move(meeting, s.guest)).statusCode).toBe(403);
    const empty = await meetingWith(s, [{ title: 'Budget for 2030' }]);
    const refused = await move(empty.meeting, s.ana);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('consent_empty');
  });

  test('moves one motion listing the items not taken out; then nothing more comes out', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    await pull(meeting, items[1]!.id, s.eve);
    const moved = await move(meeting, s.ana);
    expect(moved.statusCode).toBe(201);
    const agenda = moved.json() as Agenda;
    expect(agenda.consent).toMatchObject({ motionState: 'moved', items: 3, pulled: 1 });
    const [motion] = await motionsOf(meeting, s.ana);
    expect(motion).toMatchObject({
      id: agenda.consent.motionId,
      consentAgenda: true,
      text: 'That the consent agenda be adopted: 1. Minutes of December; 2. Appoint the auditor.',
    });

    const again = await move(meeting, s.ben);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('consent_moved');
    const late = await pull(meeting, items[3]!.id, s.eve);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('consent_moved');
  });

  test('while it stands, a save keeps the consent items as the motion lists them', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    await pull(meeting, items[1]!.id, s.eve);
    expect((await move(meeting, s.ana)).statusCode).toBe(201);
    const sent = items.map(({ id, title, consent }) => ({ id, title, consent }));
    const save = (list: typeof sent) =>
      request(`${meeting}/agenda`, { method: 'PUT', actor: s.owner, payload: { items: list } });
    // Anything but the consent items may change.
    const kept = await save(sent.map((item, i) => (i === 2 ? { ...item, title: 'Budget' } : item)));
    expect(kept.statusCode).toBe(200);
    const retitled = await save(sent.map((item, i) => (i === 0 ? { ...item, title: 'X' } : item)));
    expect(retitled.json().error).toBe('consent_moved');
    const unticked = await save(
      sent.map((item, i) => (i === 3 ? { ...item, consent: false } : item)),
    );
    expect(unticked.json().error).toBe('consent_moved');
    const pulledBack = await save(
      sent.map((item, i) => (i === 1 ? { ...item, consent: false } : item)),
    );
    expect(pulledBack.json().error).toBe('consent_moved');
    expect((await agendaAs(meeting, s.ana)).items[0]!.title).toBe('Minutes of December');
  });

  test('withdrawn, items come out again and another is moved, in its mover’s language', async () => {
    const s = await board();
    const { meeting, items } = await meetingWith(s, ROUTINE);
    const first = (await move(meeting, s.ana)).json() as Agenda;
    const withdrawn = await request(`${s.ws}/motions/${first.consent.motionId}/withdraw`, {
      method: 'POST',
      actor: s.owner,
    });
    expect(withdrawn.statusCode).toBe(200);
    expect((await agendaAs(meeting, s.ana)).consent.motionId).toBeNull();
    expect((await pull(meeting, items[0]!.id, s.eve)).statusCode).toBe(200);
    const { db } = await getHarness();
    await db.update(users).set({ locale: 'es' }).where(eq(users.id, s.ben.id));
    expect((await move(meeting, s.ben)).statusCode).toBe(201);
    const texts = (await motionsOf(meeting, s.ana)).map((motion) => motion.text);
    expect(texts[1]).toBe(
      'Que se aprueben los asuntos de trámite: 1. Treasurer’s report; 2. Appoint the auditor.',
    );
  });

  test('is never amended, and adopted becomes a decision like any motion', async () => {
    const s = await board();
    const { meeting } = await meetingWith(s, ROUTINE);
    const id = ((await move(meeting, s.ana)).json() as Agenda).consent.motionId!;
    const step = (path: string, actor: Actor, payload: object = {}) =>
      request(`${s.ws}/motions/${id}/${path}`, { method: 'POST', actor, payload });
    expect((await step('second', s.ben)).statusCode).toBe(200);
    expect((await step('debate', s.owner)).statusCode).toBe(200);
    const amend = await request(`${meeting}/motions`, {
      method: 'POST',
      actor: s.cy,
      payload: { text: 'Leave out the auditor', parentMotionId: id },
    });
    expect(amend.statusCode).toBe(409);
    expect(amend.json().error).toBe('consent_motion_not_amended');
    for (const person of [s.ana, s.ben]) {
      const marked = await request(`${meeting}/attendance`, {
        method: 'PUT',
        actor: s.owner,
        payload: { userId: person.id, present: true },
      });
      expect(marked.statusCode).toBe(200);
    }
    expect((await step('vote', s.owner, { method: 'voice' })).statusCode).toBe(200);
    const closed = await step('close', s.owner, { totals: { yes: 2, no: 0, abstain: 0 } });
    expect(closed.statusCode).toBe(200);
    const adopted = (closed.json().motions as (Motion & { decision: { id: string } | null })[])[0]!;
    expect(adopted.state).toBe('adopted');
    const decision = await request(`${s.ws}/decisions/${adopted.decision!.id}`, { actor: s.eve });
    expect(decision.json().decision).toMatchObject({
      status: 'decided',
      statement:
        'That the consent agenda be adopted: 1. Minutes of December; 2. Treasurer’s report; 3. Appoint the auditor.',
    });
    expect((await agendaAs(meeting, s.ana)).consent.motionState).toBe('adopted');
  });
});
