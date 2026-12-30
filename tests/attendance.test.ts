import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { attendanceExpectations, auditEvents } from '@robis/database';
import { ATTENDANCE_DAYS_MAX } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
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
 * The attendance record (organization mode): across a range of days, the
 * meetings where the chair marked who was present, and how many of them
 * each member was at. Owners and admins read everyone's count; every other
 * member reads only their own; guests, agents, strangers and other
 * workspaces find nothing. Read only, from the presence already kept.
 * Owners and admins set the attendance expectation, which every reader of
 * the record reads.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Record = {
  meetings: { id: string; title: string; startsAt: string }[];
  people: { id: string; name: string; username: string; present: number }[];
  mine: { present: number; meetingIds: string[] } | null;
  mayKeep: boolean;
  expectation: number | null;
};

const FROM = '2026-09-01';
const TO = '2026-12-20';
const RANGE = `from=${FROM}&to=${TO}`;

/** A debating society: an owner, an admin, two members, a guest and a stranger. */
async function society() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Debating Society');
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

/** A meeting the owner organises (and so chairs), with these people marked present. */
async function held(ws: string, chair: Actor, title: string, startsAt: string, present: Actor[]) {
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: chair,
    payload: { title, startsAt },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  for (const person of present) {
    const marked = await request(`${ws}/meetings/${id}/attendance`, {
      method: 'PUT',
      actor: chair,
      payload: { userId: person.id, present: true },
    });
    expect(marked.statusCode).toBe(200);
  }
  return id;
}

async function record(ws: string, actor: Actor, range = RANGE) {
  const read = await request(`${ws}/attendance?${range}`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as Record;
}

async function agentOf(ws: string, owner: Actor) {
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  return { authorization: `Bearer ${made.json().token.secret}` };
}

/** Three meetings with attendance taken in the range, and some that do not count. */
async function term() {
  const s = await society();
  const { ws, owner, eli, sam } = s;
  const first = await held(ws, owner, 'Opening debate', '2026-09-10T18:00:00Z', [owner, eli, sam]);
  const second = await held(ws, owner, 'Motion night', '2026-10-15T18:00:00Z', [eli]);
  // The last day counts whole, in UTC.
  const last = await held(ws, owner, 'Final', '2026-12-20T23:30:00Z', [eli, sam]);
  await held(ws, owner, 'Nobody marked', '2026-11-01T18:00:00Z', []);
  await held(ws, owner, 'Summer social', '2026-08-31T23:59:00Z', [sam]);
  await held(ws, owner, 'After term', '2026-12-21T00:00:00Z', [sam]);
  return { ...s, meetingIds: [first, second, last] };
}

describe('what the record counts', () => {
  test('an owner reads everyone on the roster, by name, with how many meetings each was at', async () => {
    const { ws, owner, ada, sam, guest, meetingIds } = await term();
    const read = await record(ws, owner);
    expect(read.mayKeep).toBe(true);
    expect(read.meetings.map((meeting) => meeting.id)).toEqual(meetingIds);
    expect(read.meetings.map((meeting) => meeting.title)).toEqual([
      'Opening debate',
      'Motion night',
      'Final',
    ]);
    expect(read.people.map((person) => [person.name, person.present])).toEqual([
      ['Ada', 0],
      ['Eli', 3],
      ['Owner', 1],
      ['Sam', 2],
    ]);
    expect(read.people.find((person) => person.id === sam.id)?.username).toBe(sam.username);
    expect(read.people.some((person) => person.id === guest.id)).toBe(false);
    expect(read.mine).toEqual({ present: 1, meetingIds: [meetingIds[0]!] });
    // An admin keeps it too.
    const asAdmin = await record(ws, ada);
    expect(asAdmin.mayKeep).toBe(true);
    expect(asAdmin.people).toHaveLength(4);
    expect(asAdmin.mine).toEqual({ present: 0, meetingIds: [] });
  });

  test('a member reads only their own count, and which meetings it was', async () => {
    const { ws, sam, meetingIds } = await term();
    const read = await record(ws, sam);
    expect(read).toMatchObject({ mayKeep: false, people: [], mine: { present: 2 } });
    expect(read.mine?.meetingIds).toEqual([meetingIds[0]!, meetingIds[2]!]);
    expect(read.meetings).toHaveLength(3);
  });

  test('meetings outside the range, or with nobody marked, are left out', async () => {
    const { ws, owner, sam } = await term();
    const autumn = await record(ws, owner, 'from=2026-09-11&to=2026-12-19');
    expect(autumn.meetings.map((meeting) => meeting.title)).toEqual(['Motion night']);
    expect(autumn.people.find((person) => person.id === sam.id)?.present).toBe(0);
    const summer = await record(ws, sam, 'from=2026-08-31&to=2026-08-31');
    expect(summer.meetings.map((meeting) => meeting.title)).toEqual(['Summer social']);
    expect(summer.mine).toMatchObject({ present: 1 });
    const quiet = await record(ws, owner, 'from=2026-11-01&to=2026-11-01');
    expect(quiet.meetings).toEqual([]);
    expect(quiet.people.every((person) => person.present === 0)).toBe(true);
  });

  test('another workspace’s meetings and presence are never counted', async () => {
    const { ws, owner, sam } = await term();
    const other = await createWorkspace(owner, 'Chess Club');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, sam, 'MEMBER');
    const away = `/workspaces/${other.id}`;
    await held(away, owner, 'Chess night', '2026-10-01T18:00:00Z', [owner, sam]);
    const here = await record(ws, owner);
    expect(here.meetings).toHaveLength(3);
    expect(here.people.find((person) => person.id === sam.id)?.present).toBe(2);
    expect(here.mine).toMatchObject({ present: 1 });
    const there = await record(away, sam);
    expect(there.meetings.map((meeting) => meeting.title)).toEqual(['Chess night']);
    expect(there.mine).toMatchObject({ present: 1 });
  });

  test('someone who left is not listed; the meetings they were at still count', async () => {
    const { ws, owner, sam } = await term();
    const removed = await request(`${ws}/members/${sam.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    const read = await record(ws, owner);
    expect(read.people.map((person) => person.name)).toEqual(['Ada', 'Eli', 'Owner']);
    expect(read.meetings).toHaveLength(3);
  });
});

describe('who may read it', () => {
  test('a guest and an agent are refused, a stranger finds nothing', async () => {
    const { ws, owner, guest, stranger } = await society();
    expect((await request(`${ws}/attendance?${RANGE}`, { actor: guest })).statusCode).toBe(403);
    const agent = await agentOf(ws, owner);
    expect((await request(`${ws}/attendance?${RANGE}`, { headers: agent })).statusCode).toBe(403);
    expect((await request(`${ws}/attendance?${RANGE}`, { actor: stranger })).statusCode).toBe(404);
  });

  test('organization mode off answers 404', async () => {
    const { ws, owner, sam } = await society();
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await request(`${ws}/attendance?${RANGE}`, { actor: owner })).statusCode).toBe(404);
    expect((await request(`${ws}/attendance?${RANGE}`, { actor: sam })).statusCode).toBe(404);
  });

  test('a range that is missing, backwards, too long or not a day is refused', async () => {
    const { ws, owner } = await society();
    const tooLong = new Date(Date.parse(FROM) + (ATTENDANCE_DAYS_MAX + 1) * 86_400_000)
      .toISOString()
      .slice(0, 10);
    for (const range of [
      '',
      `from=${FROM}`,
      `from=${TO}&to=${FROM}`,
      `from=${FROM}&to=${tooLong}`,
      'from=2026-02-30&to=2026-03-01',
      'from=yesterday&to=today',
    ]) {
      const read = await request(`${ws}/attendance?${range}`, { actor: owner });
      expect({ range, status: read.statusCode }).toEqual({ range, status: 400 });
    }
    const longest = new Date(Date.parse(FROM) + ATTENDANCE_DAYS_MAX * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect((await record(ws, owner, `from=${FROM}&to=${longest}`)).meetings).toEqual([]);
  });
});

/** Set (or with null, clear) the expectation as this person. */
function putExpectation(ws: string, actor: Actor, expectation: unknown) {
  return request(`${ws}/attendance-expectation`, {
    method: 'PUT',
    actor,
    payload: { expectation },
  });
}

/** The expectation events in the workspace's trail, oldest first, by payload. */
async function expectationEvents(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload, actorId: auditEvents.actorId })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.eventType, 'workspace.attendance_expectation_set'),
      ),
    )
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => ({ actorId: row.actorId, payload: JSON.parse(row.payload) }));
}

describe('the attendance expectation', () => {
  test('none is set at first, for a keeper or a member', async () => {
    const { ws, owner, sam } = await term();
    expect((await record(ws, owner)).expectation).toBeNull();
    expect((await record(ws, sam)).expectation).toBeNull();
  });

  test('an owner sets it, everyone who reads the record reads it, and the trail says who', async () => {
    const { ws, owner, sam, workspace } = await term();
    const set = await putExpectation(ws, owner, 60);
    expect(set.statusCode).toBe(200);
    expect(set.json().expectation).toBe(60);
    expect((await record(ws, owner)).expectation).toBe(60);
    // A member reads the club's rule too, beside their own count alone.
    const asMember = await record(ws, sam);
    expect(asMember).toMatchObject({ expectation: 60, people: [], mine: { present: 2 } });
    expect(await expectationEvents(workspace.id)).toEqual([
      { actorId: owner.id, payload: { percent: 60 } },
    ]);
  });

  test('an admin changes it and clears it; each change is one event, a repeat none', async () => {
    const { ws, owner, ada, sam, workspace } = await term();
    await putExpectation(ws, owner, 60);
    expect((await putExpectation(ws, ada, 75)).statusCode).toBe(200);
    expect((await putExpectation(ws, ada, 75)).statusCode).toBe(200);
    expect((await record(ws, sam)).expectation).toBe(75);
    const cleared = await putExpectation(ws, ada, null);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().expectation).toBeNull();
    expect((await putExpectation(ws, ada, null)).statusCode).toBe(200);
    expect((await record(ws, sam)).expectation).toBeNull();
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(attendanceExpectations)
      .where(eq(attendanceExpectations.workspaceId, workspace.id));
    expect(rows).toEqual([]);
    expect((await expectationEvents(workspace.id)).map((event) => event.payload)).toEqual([
      { percent: 60 },
      { percent: 75 },
      { percent: null },
    ]);
  });

  test('the edges, 1 and 100, are taken', async () => {
    const { ws, owner } = await society();
    expect((await putExpectation(ws, owner, 1)).statusCode).toBe(200);
    expect((await putExpectation(ws, owner, 100)).statusCode).toBe(200);
    expect((await record(ws, owner)).expectation).toBe(100);
  });

  test('anything but a whole number from 1 to 100, or null, is refused and changes nothing', async () => {
    const { ws, owner, workspace } = await society();
    await putExpectation(ws, owner, 60);
    for (const value of [0, 101, 50.5, -5, '60', 'sixty', true]) {
      const refused = await putExpectation(ws, owner, value);
      expect({ value, status: refused.statusCode }).toEqual({ value, status: 400 });
    }
    const missing = await request(`${ws}/attendance-expectation`, {
      method: 'PUT',
      actor: owner,
      payload: {},
    });
    expect(missing.statusCode).toBe(400);
    expect((await record(ws, owner)).expectation).toBe(60);
    expect(await expectationEvents(workspace.id)).toHaveLength(1);
  });

  test('a member, a guest and an agent are refused; a stranger finds nothing', async () => {
    const { ws, owner, sam, guest, stranger, workspace } = await society();
    expect((await putExpectation(ws, sam, 60)).statusCode).toBe(403);
    expect((await putExpectation(ws, guest, 60)).statusCode).toBe(403);
    const agent = await agentOf(ws, owner);
    const asAgent = await request(`${ws}/attendance-expectation`, {
      method: 'PUT',
      headers: agent,
      payload: { expectation: 60 },
    });
    expect(asAgent.statusCode).toBe(403);
    expect((await putExpectation(ws, stranger, 60)).statusCode).toBe(404);
    expect((await record(ws, owner)).expectation).toBeNull();
    expect(await expectationEvents(workspace.id)).toEqual([]);
  });

  test('organization mode off answers 404, and on again the expectation is still there', async () => {
    const { ws, owner, workspace } = await society();
    await putExpectation(ws, owner, 60);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await putExpectation(ws, owner, 70)).statusCode).toBe(404);
    expect((await putExpectation(ws, owner, null)).statusCode).toBe(404);
    await turnOnOrganizationMode(owner, workspace.id);
    expect((await record(ws, owner)).expectation).toBe(60);
  });

  test('one workspace’s expectation is never another’s', async () => {
    const { ws, owner } = await society();
    const other = await createWorkspace(owner, 'Chess Club');
    await turnOnOrganizationMode(owner, other.id);
    await putExpectation(ws, owner, 60);
    expect((await record(`/workspaces/${other.id}`, owner)).expectation).toBeNull();
  });
});
