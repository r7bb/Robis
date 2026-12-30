import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, serviceHours } from '@robis/database';
import { SERVICE_PENDING_MAX, seatToday } from '@robis/shared';
import { and, eq, like } from 'drizzle-orm';
import {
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
 * The service hours record (organization mode): each member logs their own
 * volunteer hours and an owner or admin approves or declines them; an
 * owner's or admin's own hours count at once. Every other member reads
 * only their own; guests, agents, strangers and other workspaces find
 * nothing. Only approved hours count, and a leaver's entries go with them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Entry = {
  id: string;
  member: { id: string; name: string; username: string };
  servedOn: string;
  hours: number;
  what: string;
  note: string | null;
  status: 'pending' | 'approved' | 'declined';
  decidedBy: { id: string | null; name: string | null } | null;
  decidedAt: string | null;
  declineReason: string | null;
  loggedByKeeper: boolean;
};
type Record = {
  mayKeep: boolean;
  mine: { approvedHours: number; pendingHours: number; entries: Entry[] };
  people: { id: string; name: string; username: string; approvedHours: number }[];
  pending: Entry[];
  decided: Entry[];
};

const FROM = '2026-09-01';
const TO = '2026-12-20';
const RANGE = `from=${FROM}&to=${TO}`;
const SHIFT = { servedOn: '2026-10-03', hours: 2.5, what: 'Food bank shift' };

/** A service club: an owner, an admin, two members, a guest and a stranger. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const people: Actor[] = [];
  // One at a time: sign-ups at once would meet the sign-up rate limit.
  for (const name of ['Ada', 'Eli', 'Sam', 'Gus', 'Stranger']) {
    people.push(await createActor(name));
  }
  const [ada, eli, sam, guest, stranger] = people;
  await addMember(owner, workspace.id, ada!, 'ADMIN');
  for (const member of [eli!, sam!]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest!, 'GUEST');
  return {
    owner,
    ada: ada!,
    eli: eli!,
    sam: sam!,
    guest: guest!,
    stranger: stranger!,
    workspace,
    ws: `/workspaces/${workspace.id}`,
  };
}

const log = (ws: string, actor: Actor, payload: unknown = SHIFT) =>
  request(`${ws}/service-hours`, { method: 'POST', actor, payload });

async function logged(ws: string, actor: Actor, payload: unknown = SHIFT) {
  const made = await log(ws, actor, payload);
  expect(made.statusCode).toBe(201);
  return made.json().entry as Entry;
}

const act = (ws: string, actor: Actor, entryId: string, what: string, payload: unknown = {}) =>
  request(`${ws}/service-hours/${entryId}/${what}`, {
    method: 'POST',
    actor,
    ...(what === 'decline' ? { payload } : {}),
  });

const withdraw = (ws: string, actor: Actor, entryId: string) =>
  request(`${ws}/service-hours/${entryId}`, { method: 'DELETE', actor });

async function record(ws: string, actor: Actor, range = RANGE) {
  const read = await request(`${ws}/service-hours?${range}`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as Record;
}

async function hoursEvents(workspaceId: string) {
  const { db } = await getHarness();
  return db
    .select({
      eventType: auditEvents.eventType,
      payload: auditEvents.payload,
      subject: auditEvents.personalSubjectId,
      actorId: auditEvents.actorId,
    })
    .from(auditEvents)
    .where(
      and(eq(auditEvents.workspaceId, workspaceId), like(auditEvents.eventType, 'service_hours.%')),
    )
    .orderBy(auditEvents.seq);
}

async function agentOf(ws: string, owner: Actor) {
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Hours bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  return { authorization: `Bearer ${made.json().token.secret}` };
}

describe('logging hours', () => {
  test('a member logs their own hours, which wait for an owner or admin and do not count yet', async () => {
    const { ws, workspace, sam } = await club();
    const entry = await logged(ws, sam, {
      ...SHIFT,
      what: '  Food bank shift ',
      note: '  Sorted tins ',
    });
    expect(entry).toMatchObject({
      member: { id: sam.id, name: 'Sam' },
      servedOn: '2026-10-03',
      hours: 2.5,
      what: 'Food bank shift',
      note: 'Sorted tins',
      status: 'pending',
      decidedBy: null,
      loggedByKeeper: false,
    });
    const read = await record(ws, sam);
    expect(read).toMatchObject({ mayKeep: false, people: [], pending: [], decided: [] });
    expect(read.mine).toMatchObject({ approvedHours: 0, pendingHours: 2.5 });
    expect(read.mine.entries.map((e) => e.id)).toEqual([entry.id]);
    // Waiting is not an approval: nothing is in the trail yet.
    expect(await hoursEvents(workspace.id)).toEqual([]);
  });

  test('an owner’s or admin’s own hours count at once, logged by a keeper, with one approval event', async () => {
    const { ws, workspace, ada } = await club();
    const entry = await logged(ws, ada, { ...SHIFT, hours: 1.25 });
    expect(entry).toMatchObject({
      status: 'approved',
      decidedBy: { id: ada.id, name: 'Ada' },
      loggedByKeeper: true,
    });
    expect((await record(ws, ada)).mine).toMatchObject({ approvedHours: 1.25, pendingHours: 0 });
    const events = await hoursEvents(workspace.id);
    expect(events.map((event) => event.eventType)).toEqual(['service_hours.approved']);
    expect(JSON.parse(events[0]!.payload)).toEqual({
      servedOn: '2026-10-03',
      hours: 1.25,
      onEntry: true,
    });
    expect(events[0]!.subject).toBe(ada.id);
  });

  test('hours off the quarter steps or out of 0.25 to 24, a blank what, a long note and a day to come are refused', async () => {
    const { ws, sam } = await club();
    const twoDaysOn = new Date(Date.parse(`${seatToday()}T00:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    for (const payload of [
      { ...SHIFT, hours: 0 },
      { ...SHIFT, hours: 0.1 },
      { ...SHIFT, hours: 1.3 },
      { ...SHIFT, hours: 24.25 },
      { ...SHIFT, hours: -1 },
      { ...SHIFT, what: '   ' },
      { ...SHIFT, what: 'x'.repeat(201) },
      { ...SHIFT, note: 'x'.repeat(501) },
      { ...SHIFT, servedOn: 'yesterday' },
      { ...SHIFT, servedOn: twoDaysOn },
    ]) {
      const refused = await log(ws, sam, payload);
      expect({ payload, status: refused.statusCode }).toEqual({ payload, status: 400 });
    }
    expect((await log(ws, sam, { ...SHIFT, servedOn: twoDaysOn })).json().error).toBe(
      'served_in_future',
    );
    await logged(ws, sam, { ...SHIFT, hours: 0.25, servedOn: seatToday() });
    await logged(ws, sam, { ...SHIFT, hours: 24 });
    const { db } = await getHarness();
    const kept = await db
      .select({ quarters: serviceHours.quarters })
      .from(serviceHours)
      .where(eq(serviceHours.memberId, sam.id));
    expect(kept.map((row) => row.quarters).sort((a, b) => a - b)).toEqual([1, 96]);
  });

  test('a member keeps at most the waiting limit of entries; a decision makes room, and a keeper is never held back', async () => {
    const { ws, workspace, sam, owner } = await club();
    const { db } = await getHarness();
    await db.insert(serviceHours).values(
      Array.from({ length: SERVICE_PENDING_MAX }, () => ({
        workspaceId: workspace.id,
        memberId: sam.id,
        servedOn: SHIFT.servedOn,
        quarters: 4,
        what: SHIFT.what,
        status: 'pending' as const,
      })),
    );
    const refused = await log(ws, sam);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('too_many_waiting');
    const [first] = await db
      .select({ id: serviceHours.id })
      .from(serviceHours)
      .where(eq(serviceHours.memberId, sam.id))
      .limit(1);
    expect((await act(ws, owner, first!.id, 'approve')).statusCode).toBe(200);
    await logged(ws, sam);
    expect((await log(ws, sam)).statusCode).toBe(409);
    await logged(ws, owner);
  });
});

describe('deciding', () => {
  test('an admin approves, declines with a reason and undoes: one event each, the member only in personal fields', async () => {
    const { ws, workspace, owner, ada, sam } = await club();
    const first = await logged(ws, sam, { ...SHIFT, note: 'Private detail' });
    const second = await logged(ws, sam, { ...SHIFT, servedOn: '2026-10-10', hours: 3 });

    const approved = await act(ws, ada, first.id, 'approve');
    expect(approved.statusCode).toBe(200);
    expect(approved.json().entry).toMatchObject({
      status: 'approved',
      decidedBy: { id: ada.id, name: 'Ada' },
      loggedByKeeper: false,
    });
    const declined = await act(ws, owner, second.id, 'decline', { reason: '  Not a club event ' });
    expect(declined.json().entry).toMatchObject({
      status: 'declined',
      declineReason: 'Not a club event',
      decidedBy: { id: owner.id },
    });
    let read = await record(ws, sam);
    expect(read.mine).toMatchObject({ approvedHours: 2.5, pendingHours: 0 });

    const undone = await act(ws, ada, second.id, 'undo');
    expect(undone.json().entry).toMatchObject({
      status: 'pending',
      decidedBy: null,
      decidedAt: null,
      declineReason: null,
    });
    // Undoing a waiting entry changes nothing and records nothing.
    expect((await act(ws, ada, second.id, 'undo')).statusCode).toBe(200);
    read = await record(ws, sam);
    expect(read.mine).toMatchObject({ approvedHours: 2.5, pendingHours: 3 });

    const events = await hoursEvents(workspace.id);
    expect(events.map((event) => event.eventType)).toEqual([
      'service_hours.approved',
      'service_hours.declined',
      'service_hours.undone',
    ]);
    expect(events.map((event) => JSON.parse(event.payload))).toEqual([
      { servedOn: '2026-10-03', hours: 2.5 },
      { servedOn: '2026-10-10', hours: 3 },
      { servedOn: '2026-10-10', hours: 3, from: 'declined' },
    ]);
    expect(events.every((event) => event.subject === sam.id)).toBe(true);
    const trail = events.map((event) => event.payload).join();
    for (const text of [sam.id, 'Food bank', 'Private', 'club event']) {
      expect(trail).not.toContain(text);
    }
  });

  test('a member may not decide, and nobody decides on their own hours', async () => {
    const { ws, ada, eli, sam } = await club();
    const sams = await logged(ws, sam);
    for (const what of ['approve', 'decline', 'undo']) {
      expect((await act(ws, eli, sams.id, what)).statusCode).toBe(403);
      expect((await act(ws, sam, sams.id, what)).statusCode).toBe(403);
    }
    const adas = await logged(ws, ada);
    for (const what of ['approve', 'decline', 'undo']) {
      expect((await act(ws, ada, adas.id, what)).statusCode).toBe(403);
    }
    expect((await record(ws, sam)).mine.entries[0]!.status).toBe('pending');
  });

  test('the same decision again changes nothing; the other one waits for an undo', async () => {
    const { ws, workspace, owner, ada, sam } = await club();
    const entry = await logged(ws, sam);
    expect((await act(ws, ada, entry.id, 'approve')).statusCode).toBe(200);
    expect((await act(ws, owner, entry.id, 'approve')).json().entry.decidedBy.id).toBe(ada.id);
    const refused = await act(ws, owner, entry.id, 'decline');
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('decided');
    expect(await hoursEvents(workspace.id)).toHaveLength(1);
  });

  test('a member withdraws their own while it waits; decided hours and anyone else’s stay', async () => {
    const { ws, owner, ada, eli, sam } = await club();
    const waiting = await logged(ws, sam);
    const counted = await logged(ws, sam, { ...SHIFT, servedOn: '2026-10-04' });
    await act(ws, ada, counted.id, 'approve');
    expect((await withdraw(ws, eli, waiting.id)).statusCode).toBe(404);
    expect((await withdraw(ws, owner, waiting.id)).statusCode).toBe(404);
    const stays = await withdraw(ws, sam, counted.id);
    expect(stays.statusCode).toBe(409);
    expect(stays.json().error).toBe('decided');
    expect((await withdraw(ws, sam, waiting.id)).statusCode).toBe(204);
    expect((await record(ws, sam)).mine.entries.map((e) => e.id)).toEqual([counted.id]);
    // A keeper takes back hours they logged themselves.
    const own = await logged(ws, ada);
    expect((await withdraw(ws, ada, own.id)).statusCode).toBe(204);
    expect((await record(ws, ada)).mine.entries).toEqual([]);
  });
});

describe('reading the record', () => {
  test('an owner reads everyone’s approved hours in the range, everything waiting, and what was decided', async () => {
    const { ws, owner, ada, eli, sam, guest } = await club();
    const autumn = await logged(ws, sam, { ...SHIFT, hours: 4 });
    await act(ws, ada, autumn.id, 'approve');
    const outside = await logged(ws, sam, { ...SHIFT, servedOn: '2026-08-15', hours: 6 });
    await act(ws, ada, outside.id, 'approve');
    const old = await logged(ws, eli, { ...SHIFT, servedOn: '2026-08-20', hours: 1 });
    const declined = await logged(ws, eli, { ...SHIFT, servedOn: '2026-11-01', hours: 2 });
    await act(ws, owner, declined.id, 'decline');
    const mine = await logged(ws, ada, { ...SHIFT, hours: 0.75 });

    const read = await record(ws, owner);
    expect(read.mayKeep).toBe(true);
    expect(read.people.map((person) => [person.name, person.approvedHours])).toEqual([
      ['Sam', 4],
      ['Ada', 0.75],
      ['Eli', 0],
      ['Owner', 0],
    ]);
    expect(read.people.some((person) => person.id === guest.id)).toBe(false);
    // What waits is listed whatever its day, so nothing outside the range is forgotten.
    expect(read.pending.map((entry) => entry.id)).toEqual([old.id]);
    expect(read.decided.map((entry) => entry.id)).toEqual([declined.id, mine.id, autumn.id]);
    expect(read.decided.find((entry) => entry.id === mine.id)?.loggedByKeeper).toBe(true);

    const member = await record(ws, eli);
    expect(member).toMatchObject({ mayKeep: false, people: [], pending: [], decided: [] });
    expect(member.mine.entries.map((entry) => entry.id)).toEqual([declined.id]);
    expect(member.mine).toMatchObject({ approvedHours: 0, pendingHours: 0 });
  });

  test('a range that is missing, backwards or not a day is refused', async () => {
    const { ws, owner } = await club();
    for (const range of ['', `from=${FROM}`, `from=${TO}&to=${FROM}`, 'from=a&to=b']) {
      const read = await request(`${ws}/service-hours?${range}`, { actor: owner });
      expect({ range, status: read.statusCode }).toEqual({ range, status: 400 });
    }
  });

  test('reading the record is limited to 120 a minute for one person', async () => {
    const { ws, sam } = await club();
    const statuses: number[] = [];
    for (let n = 0; n < 121; n++) {
      statuses.push((await request(`${ws}/service-hours?${RANGE}`, { actor: sam })).statusCode);
    }
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('who may', () => {
  test('a guest and an agent are refused, a stranger finds nothing', async () => {
    const { ws, owner, guest, stranger } = await club();
    expect((await request(`${ws}/service-hours?${RANGE}`, { actor: guest })).statusCode).toBe(403);
    expect((await log(ws, guest)).statusCode).toBe(403);
    const agent = await agentOf(ws, owner);
    expect((await request(`${ws}/service-hours?${RANGE}`, { headers: agent })).statusCode).toBe(
      403,
    );
    const byAgent = await request(`${ws}/service-hours`, {
      method: 'POST',
      headers: agent,
      payload: SHIFT,
    });
    expect(byAgent.statusCode).toBe(403);
    expect((await request(`${ws}/service-hours?${RANGE}`, { actor: stranger })).statusCode).toBe(
      404,
    );
    expect((await log(ws, stranger)).statusCode).toBe(404);
  });

  test('organization mode off answers 404, and nothing is lost', async () => {
    const { ws, owner, ada, sam } = await club();
    const entry = await logged(ws, sam);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await request(`${ws}/service-hours?${RANGE}`, { actor: sam })).statusCode).toBe(404);
    expect((await log(ws, sam)).statusCode).toBe(404);
    expect((await act(ws, ada, entry.id, 'approve')).statusCode).toBe(404);
    expect((await withdraw(ws, sam, entry.id)).statusCode).toBe(404);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: true } });
    expect((await record(ws, sam)).mine.entries.map((e) => e.id)).toEqual([entry.id]);
  });

  test('another workspace’s entry is never read, decided or withdrawn, nor counted', async () => {
    const { ws, owner, sam } = await club();
    const other = await createWorkspace(owner, 'Rotaract');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, sam, 'MEMBER');
    const away = `/workspaces/${other.id}`;
    const there = await logged(away, sam, { ...SHIFT, hours: 5 });
    for (const what of ['approve', 'decline', 'undo']) {
      expect((await act(ws, owner, there.id, what)).statusCode).toBe(404);
    }
    expect((await withdraw(ws, sam, there.id)).statusCode).toBe(404);
    const here = await record(ws, owner);
    expect(here.pending).toEqual([]);
    expect(here.people.find((person) => person.id === sam.id)?.approvedHours).toBe(0);
    expect((await record(ws, sam)).mine.entries).toEqual([]);
    expect((await act(ws, owner, 'not-an-id', 'approve')).statusCode).toBe(404);
  });

  test('someone who leaves or is removed takes their entries with them, there only', async () => {
    const { ws, owner, eli, sam } = await club();
    await logged(ws, sam);
    await logged(ws, eli);
    const other = await createWorkspace(owner, 'Rotaract');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, eli, 'MEMBER');
    await logged(`/workspaces/${other.id}`, eli);

    expect((await request(`${ws}/members/me`, { method: 'DELETE', actor: eli })).statusCode).toBe(
      204,
    );
    const removed = await request(`${ws}/members/${sam.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    const { db } = await getHarness();
    const left = await db
      .select({ workspaceId: serviceHours.workspaceId, memberId: serviceHours.memberId })
      .from(serviceHours);
    expect(left).toEqual([{ workspaceId: other.id, memberId: eli.id }]);
    expect((await record(ws, owner)).pending).toEqual([]);
  });

  test('the activity feed never carries a service hours event', async () => {
    const { ws, ada, sam } = await club();
    const entry = await logged(ws, sam);
    await act(ws, ada, entry.id, 'approve');
    await logged(ws, ada);
    const feed = await request(`${ws}/activity`, { actor: sam });
    expect(feed.statusCode).toBe(200);
    const types = (feed.json().events as { eventType: string }[]).map((event) => event.eventType);
    expect(types.filter((type) => type.startsWith('service_hours.'))).toEqual([]);
  });
});
