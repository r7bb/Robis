import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  notifications,
  serviceHours,
  signupEntries,
  signupSheets,
} from '@robis/database';
import { seatToday } from '@robis/shared';
import { and, eq, like } from 'drizzle-orm';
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
 * Volunteer sign-up sheets (organization mode): an owner or admin makes a
 * sheet with shifts; every member signs up, or joins a full shift's
 * waitlist, and leaves while it is open; a place freed goes to the first
 * in line, who is told. After the day an owner or admin credits the hours
 * of those who showed up as approved service hours, once. Guests, agents,
 * strangers and other workspaces find nothing.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Person = { id: string; name: string; username: string };
type Shift = {
  id: string;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
  spots: number;
  hours: number;
  taken: number;
  waiting: number;
  people: (Person & { signupId: string | null; credited: boolean | null })[];
  waitlist: Person[];
  mine: { status: 'taken' | 'waiting'; place: number | null; credited: boolean } | null;
};
type Sheet = {
  id: string;
  title: string;
  heldOn: string;
  place: string | null;
  note: string | null;
  closedAt: string | null;
  open: boolean;
  held: boolean;
  shifts: Shift[];
};

const DAY_MS = 86_400_000;
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${seatToday()}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const SHEET = {
  title: 'Food bank morning',
  heldOn: dayFromToday(7),
  place: 'St Mary’s hall',
  note: 'Wear closed shoes',
  shifts: [
    { label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 2, hours: 3 },
    { label: 'Packing boxes', startsAt: '11:00', endsAt: '13:00', spots: 3, hours: 2 },
    { label: 'Clearing up', startsAt: '12:00', endsAt: '13:30', spots: 1, hours: 1.5 },
    { label: 'Bring a cake', spots: 5, hours: 0.25 },
  ],
};

/** A service club: an owner, an admin, four members, a guest and a stranger. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const people: Actor[] = [];
  // One at a time: sign-ups at once would meet the account sign-up rate limit.
  for (const name of ['Ada', 'Eli', 'Sam', 'Mia', 'Leo', 'Gus', 'Stranger']) {
    people.push(await createActor(name));
  }
  const [ada, eli, sam, mia, leo, guest, stranger] = people;
  await addMember(owner, workspace.id, ada!, 'ADMIN');
  for (const member of [eli!, sam!, mia!, leo!]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  await addMember(owner, workspace.id, guest!, 'GUEST');
  return {
    owner,
    ada: ada!,
    eli: eli!,
    sam: sam!,
    mia: mia!,
    leo: leo!,
    guest: guest!,
    stranger: stranger!,
    workspace,
    ws: `/workspaces/${workspace.id}`,
  };
}

const make = (ws: string, actor: Actor, payload: unknown = SHEET) =>
  request(`${ws}/signup-sheets`, { method: 'POST', actor, payload });

async function made(ws: string, actor: Actor, payload: unknown = SHEET) {
  const response = await make(ws, actor, payload);
  expect(response.statusCode).toBe(201);
  return response.json().sheet as Sheet;
}

const shiftPath = (ws: string, sheet: Sheet, index: number) =>
  `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[index]!.id}/signup`;

const join = (ws: string, actor: Actor, sheet: Sheet, index: number) =>
  request(shiftPath(ws, sheet, index), { method: 'POST', actor });

const leave = (ws: string, actor: Actor, sheet: Sheet, index: number) =>
  request(shiftPath(ws, sheet, index), { method: 'DELETE', actor });

async function joined(ws: string, actor: Actor, sheet: Sheet, index: number) {
  const response = await join(ws, actor, sheet, index);
  expect(response.statusCode).toBe(200);
  return response.json().sheet as Sheet;
}

async function sheetsOf(ws: string, actor: Actor) {
  const read = await request(`${ws}/signup-sheets`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as { mayKeep: boolean; today: string; sheets: Sheet[] };
}

async function sheetOf(ws: string, actor: Actor, sheetId: string) {
  const sheet = (await sheetsOf(ws, actor)).sheets.find((one) => one.id === sheetId);
  expect(sheet).toBeDefined();
  return sheet!;
}

const act = (ws: string, actor: Actor, sheet: Sheet, what: 'close' | 'reopen') =>
  request(`${ws}/signup-sheets/${sheet.id}/${what}`, { method: 'POST', actor });

const edit = (ws: string, actor: Actor, sheet: Sheet, payload: unknown) =>
  request(`${ws}/signup-sheets/${sheet.id}`, { method: 'PUT', actor, payload });

/** The sheet as an edit sends it back: every shift kept by its id. */
const asEdit = (sheet: Sheet) => ({
  title: sheet.title,
  heldOn: sheet.heldOn,
  place: sheet.place,
  note: sheet.note,
  shifts: sheet.shifts.map(({ id, label, startsAt, endsAt, spots, hours }) => ({
    id,
    label,
    startsAt,
    endsAt,
    spots,
    hours,
  })),
});

const credit = (ws: string, actor: Actor, sheet: Sheet, signupIds: string[]) =>
  request(`${ws}/signup-sheets/${sheet.id}/credit`, {
    method: 'POST',
    actor,
    payload: { signupIds },
  });

/** Move a sheet's day, as time passing would. */
async function dayIs(sheet: Sheet, heldOn: string) {
  const { db } = await getHarness();
  await db.update(signupSheets).set({ heldOn }).where(eq(signupSheets.id, sheet.id));
}

const names = (people: readonly Person[]) => people.map((person) => person.name);

async function movedUpNotices(userId: string) {
  const { db } = await getHarness();
  return db
    .select({ payload: notifications.payload, actorId: notifications.actorId })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'signup_sheet')));
}

async function agentOf(ws: string, owner: Actor) {
  const response = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Sheet bot', role: 'MEMBER' },
  });
  expect(response.statusCode).toBe(201);
  return { authorization: `Bearer ${response.json().token.secret}` };
}

describe('making sheets', () => {
  test('an admin makes a sheet with its shifts in order, which every member reads', async () => {
    const { ws, ada, sam } = await club();
    const sheet = await made(ws, ada, { ...SHEET, title: '  Food bank morning ', place: '   ' });
    expect(sheet).toMatchObject({
      title: 'Food bank morning',
      heldOn: SHEET.heldOn,
      place: null,
      note: 'Wear closed shoes',
      closedAt: null,
      open: true,
      held: false,
    });
    expect(sheet.shifts.map((shift) => [shift.label, shift.startsAt, shift.endsAt])).toEqual([
      ['Sorting tins', '09:00', '12:00'],
      ['Packing boxes', '11:00', '13:00'],
      ['Clearing up', '12:00', '13:30'],
      ['Bring a cake', null, null],
    ]);
    expect(sheet.shifts.map((shift) => [shift.spots, shift.hours, shift.taken])).toEqual([
      [2, 3, 0],
      [3, 2, 0],
      [1, 1.5, 0],
      [5, 0.25, 0],
    ]);
    const read = await sheetsOf(ws, sam);
    expect(read.mayKeep).toBe(false);
    expect(read.today).toBe(seatToday());
    expect(read.sheets.map((one) => one.id)).toEqual([sheet.id]);
    expect((await make(ws, sam)).statusCode).toBe(403);
  });

  test('a blank title, a past day, no shifts or too many, bad times, places or hours are refused', async () => {
    const { ws, owner } = await club();
    const shift = SHEET.shifts[0]!;
    const bad = [
      { ...SHEET, title: '   ' },
      { ...SHEET, title: 'x'.repeat(121) },
      { ...SHEET, heldOn: dayFromToday(-1) },
      { ...SHEET, shifts: [] },
      { ...SHEET, shifts: Array.from({ length: 21 }, () => shift) },
      { ...SHEET, shifts: [{ ...shift, endsAt: '08:00' }] },
      { ...SHEET, shifts: [{ ...shift, endsAt: '09:00' }] },
      { ...SHEET, shifts: [{ ...shift, endsAt: null }] },
      { ...SHEET, shifts: [{ ...shift, startsAt: '9am' }] },
      { ...SHEET, shifts: [{ ...shift, spots: 0 }] },
      { ...SHEET, shifts: [{ ...shift, spots: 201 }] },
      { ...SHEET, shifts: [{ ...shift, hours: 0.3 }] },
      { ...SHEET, shifts: [{ ...shift, hours: 24.25 }] },
      { ...SHEET, shifts: [{ ...shift, label: ' ' }] },
      { ...SHEET, note: 'x'.repeat(501) },
    ];
    for (const [index, payload] of bad.entries()) {
      expect({ index, status: (await make(ws, owner, payload)).statusCode }).toEqual({
        index,
        status: 400,
      });
    }
    expect((await sheetsOf(ws, owner)).sheets).toEqual([]);
    // Today itself is fine: the event may be this evening.
    expect((await make(ws, owner, { ...SHEET, heldOn: seatToday() })).statusCode).toBe(201);
  });

  test('reading the sheets is limited to 120 a minute for one person', async () => {
    const { ws, sam } = await club();
    const statuses: number[] = [];
    for (let n = 0; n < 121; n++) {
      statuses.push((await request(`${ws}/signup-sheets`, { actor: sam })).statusCode);
    }
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  test('an edit never moves two shifts one person holds into overlapping times', async () => {
    const { ws, owner, sam } = await club();
    const sheet = await made(ws, owner);
    // Sorting tins (9 to 12) and Clearing up (12 to 1:30) only touch.
    await joined(ws, sam, sheet, 0);
    await joined(ws, sam, sheet, 2);
    const base = asEdit(sheet);
    const moved = (startsAt: string, endsAt: string) => ({
      ...base,
      shifts: base.shifts.map((s, i) => (i === 2 ? { ...s, startsAt, endsAt } : s)),
    });

    const clash = await edit(ws, owner, sheet, moved('11:30', '13:30'));
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error).toBe('overlap_held');
    // A shift nobody holds two of may overlap freely, and these may still touch.
    expect((await edit(ws, owner, sheet, moved('12:00', '14:00'))).statusCode).toBe(200);
  });

  test('an owner changes a sheet and its shifts, but never below the places taken nor away a shift someone took', async () => {
    const { ws, owner, sam, eli } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, sam, sheet, 0);
    await joined(ws, eli, sheet, 0);
    const base = asEdit(sheet);

    const shrunk = {
      ...base,
      shifts: base.shifts.map((s, i) => (i === 0 ? { ...s, spots: 1 } : s)),
    };
    const below = await edit(ws, owner, sheet, shrunk);
    expect(below.statusCode).toBe(409);
    expect(below.json().error).toBe('spots_below_taken');

    const dropped = await edit(ws, owner, sheet, { ...base, shifts: base.shifts.slice(1) });
    expect(dropped.statusCode).toBe(409);
    expect(dropped.json().error).toBe('shift_has_signups');

    const stranger = {
      ...base,
      shifts: [...base.shifts, { ...base.shifts[0]!, id: crypto.randomUUID() }],
    };
    expect((await edit(ws, owner, sheet, stranger)).statusCode).toBe(404);
    expect((await edit(ws, sam, sheet, base)).statusCode).toBe(403);

    const changed = await edit(ws, owner, sheet, {
      ...base,
      title: 'Food bank, spring',
      place: null,
      shifts: [
        { ...base.shifts[2]!, label: 'Tidy up' },
        base.shifts[0]!,
        { label: 'Drive the van', startsAt: '08:00', endsAt: '09:00', spots: 1, hours: 1 },
      ],
    });
    expect(changed.statusCode).toBe(200);
    const after = changed.json().sheet as Sheet;
    expect(after).toMatchObject({ title: 'Food bank, spring', place: null });
    expect(after.shifts.map((shift) => [shift.label, shift.taken])).toEqual([
      ['Tidy up', 0],
      ['Sorting tins', 2],
      ['Drive the van', 0],
    ]);
    expect(after.shifts[1]!.id).toBe(sheet.shifts[0]!.id);
  });

  test('closing stops signing up and leaving until it is reopened; only a keeper closes', async () => {
    const { ws, ada, sam, eli } = await club();
    const sheet = await made(ws, ada);
    await joined(ws, sam, sheet, 3);
    expect((await act(ws, sam, sheet, 'close')).statusCode).toBe(403);
    const closed = await act(ws, ada, sheet, 'close');
    expect(closed.statusCode).toBe(200);
    expect(closed.json().sheet).toMatchObject({ open: false });
    expect((await act(ws, ada, sheet, 'close')).statusCode).toBe(200);

    const late = await join(ws, eli, sheet, 3);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('sheet_closed');
    expect((await leave(ws, sam, sheet, 3)).statusCode).toBe(409);

    const reopened = await act(ws, ada, sheet, 'reopen');
    expect(reopened.json().sheet).toMatchObject({ open: true, closedAt: null });
    expect((await join(ws, eli, sheet, 3)).statusCode).toBe(200);
    const { db } = await getHarness();
    const events = await db
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(like(auditEvents.eventType, 'signup_sheet.%'))
      .orderBy(auditEvents.seq);
    expect(events.map((event) => event.eventType)).toEqual([
      'signup_sheet.created',
      'signup_sheet.closed',
      'signup_sheet.reopened',
    ]);
    expect(JSON.parse(events[0]!.payload as string)).toEqual({
      title: 'Food bank morning',
      heldOn: SHEET.heldOn,
    });
  });

  test('a sheet nobody signed up for is deleted; one with sign-ups, even a waitlist, is kept', async () => {
    const { ws, owner, sam } = await club();
    const empty = await made(ws, owner);
    expect(
      (await request(`${ws}/signup-sheets/${empty.id}`, { method: 'DELETE', actor: sam }))
        .statusCode,
    ).toBe(403);
    expect(
      (await request(`${ws}/signup-sheets/${empty.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(204);

    const taken = await made(ws, owner);
    await joined(ws, sam, taken, 2);
    const refused = await request(`${ws}/signup-sheets/${taken.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('has_signups');
    expect((await sheetsOf(ws, owner)).sheets.map((one) => one.id)).toEqual([taken.id]);
  });
});

describe('signing up', () => {
  test('a member signs up once a shift, takes shifts that touch but never two that overlap, and leaves', async () => {
    const { ws, owner, sam } = await club();
    const sheet = await made(ws, owner);
    const first = await joined(ws, sam, sheet, 0);
    expect(first.shifts[0]).toMatchObject({
      taken: 1,
      mine: { status: 'taken', place: null, credited: false },
    });
    expect(first.shifts[0]!.people).toEqual([
      { id: sam.id, name: 'Sam', username: sam.username, signupId: null, credited: null },
    ]);

    const again = await join(ws, sam, sheet, 0);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('already_signed_up');
    // 11:00 to 13:00 crosses 09:00 to 12:00.
    const crossing = await join(ws, sam, sheet, 1);
    expect(crossing.statusCode).toBe(409);
    expect(crossing.json().error).toBe('overlap');
    // 12:00 to 13:30 starts as the first ends; a shift with no times overlaps nothing.
    await joined(ws, sam, sheet, 2);
    const all = await joined(ws, sam, sheet, 3);
    expect(all.shifts.map((shift) => shift.mine?.status ?? null)).toEqual([
      'taken',
      null,
      'taken',
      'taken',
    ]);

    const left = await leave(ws, sam, sheet, 0);
    expect(left.statusCode).toBe(200);
    expect((left.json().sheet as Sheet).shifts[0]).toMatchObject({ taken: 0, mine: null });
    expect((await leave(ws, sam, sheet, 0)).statusCode).toBe(404);
    // Free of the shifts it crossed, the 11:00 one can be taken.
    expect((await join(ws, sam, sheet, 1)).statusCode).toBe(409);
    expect((await leave(ws, sam, sheet, 2)).statusCode).toBe(200);
    await joined(ws, sam, sheet, 1);
  });

  test('a full shift keeps a waitlist in order; a place left goes to the first in line, who is told', async () => {
    const { ws, owner, eli, sam, mia, leo } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, eli, sheet, 0);
    await joined(ws, sam, sheet, 0);
    const third = await joined(ws, mia, sheet, 0);
    expect(third.shifts[0]).toMatchObject({
      taken: 2,
      waiting: 1,
      mine: { status: 'waiting', place: 1 },
      waitlist: [],
    });
    const fourth = await joined(ws, leo, sheet, 0);
    expect(fourth.shifts[0]!.mine).toMatchObject({ status: 'waiting', place: 2 });

    const kept = (await sheetOf(ws, owner, sheet.id)).shifts[0]!;
    expect(names(kept.people)).toEqual(['Eli', 'Sam']);
    expect(names(kept.waitlist)).toEqual(['Mia', 'Leo']);
    expect(kept.people.every((person) => person.signupId !== null)).toBe(true);

    expect((await leave(ws, eli, sheet, 0)).statusCode).toBe(200);
    const after = (await sheetOf(ws, owner, sheet.id)).shifts[0]!;
    expect(names(after.people)).toEqual(['Sam', 'Mia']);
    expect(names(after.waitlist)).toEqual(['Leo']);
    expect((await sheetOf(ws, leo, sheet.id)).shifts[0]!.mine).toMatchObject({ place: 1 });

    const told = await movedUpNotices(mia.id);
    expect(told).toHaveLength(1);
    expect(told[0]!.actorId).toBeNull();
    expect(JSON.parse(told[0]!.payload)).toEqual({
      sheetId: sheet.id,
      title: 'Food bank morning',
      body: 'Sorting tins',
      heldOn: SHEET.heldOn,
    });
    expect(await movedUpNotices(leo.id)).toEqual([]);
    // Someone waiting who leaves moves nobody.
    expect((await leave(ws, leo, sheet, 0)).statusCode).toBe(200);
    expect((await sheetOf(ws, owner, sheet.id)).shifts[0]!.waitlist).toEqual([]);
  });

  test('more places on a shift move its waitlist up', async () => {
    const { ws, owner, eli, sam, mia, leo } = await club();
    const sheet = await made(ws, owner);
    for (const member of [eli, sam, mia, leo]) await joined(ws, member, sheet, 0);
    const base = asEdit(sheet);
    const grown = await edit(ws, owner, sheet, {
      ...base,
      shifts: base.shifts.map((shift, i) => (i === 0 ? { ...shift, spots: 3 } : shift)),
    });
    expect(grown.statusCode).toBe(200);
    const shift = (await sheetOf(ws, owner, sheet.id)).shifts[0]!;
    expect(names(shift.people)).toEqual(['Eli', 'Sam', 'Mia']);
    expect(names(shift.waitlist)).toEqual(['Leo']);
    expect(await movedUpNotices(mia.id)).toHaveLength(1);
  });

  test('sign-ups at once never fill a shift past its places', async () => {
    const { ws, owner, ada, eli, sam, mia, leo } = await club();
    const sheet = await made(ws, owner);
    const everyone = [owner, ada, eli, sam, mia, leo];
    const answers = await Promise.all(everyone.map((member) => join(ws, member, sheet, 0)));
    expect(answers.map((answer) => answer.statusCode)).toEqual(everyone.map(() => 200));
    const shift = (await sheetOf(ws, owner, sheet.id)).shifts[0]!;
    expect(shift.taken).toBeLessThanOrEqual(shift.spots);
    expect(shift.taken).toBe(2);
    expect(shift.waiting).toBe(4);
    // And leaving at once moves up no more than the places freed.
    const leaving = shift.people.map((person) => everyone.find((one) => one.id === person.id)!);
    await Promise.all(leaving.map((member) => leave(ws, member, sheet, 0)));
    const after = (await sheetOf(ws, owner, sheet.id)).shifts[0]!;
    expect([after.taken, after.waiting]).toEqual([2, 2]);
  });

  test('once the day has passed nobody signs up or leaves', async () => {
    const { ws, owner, sam, eli } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, sam, sheet, 0);
    await dayIs(sheet, dayFromToday(-1));
    const late = await join(ws, eli, sheet, 0);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('day_passed');
    const gone = await leave(ws, sam, sheet, 0);
    expect(gone.statusCode).toBe(409);
    expect(gone.json().error).toBe('day_passed');
    expect(await sheetOf(ws, sam, sheet.id)).toMatchObject({ open: false, held: true });
  });
});

describe('who may', () => {
  test('a guest and an agent are refused, a stranger and another workspace find nothing', async () => {
    const { ws, owner, sam, guest, stranger } = await club();
    const sheet = await made(ws, owner);
    expect((await request(`${ws}/signup-sheets`, { actor: guest })).statusCode).toBe(403);
    expect((await join(ws, guest, sheet, 0)).statusCode).toBe(403);
    const agent = await agentOf(ws, owner);
    expect((await request(`${ws}/signup-sheets`, { headers: agent })).statusCode).toBe(403);
    const byAgent = await request(shiftPath(ws, sheet, 0), { method: 'POST', headers: agent });
    expect(byAgent.statusCode).toBe(403);
    expect((await request(`${ws}/signup-sheets`, { actor: stranger })).statusCode).toBe(404);
    expect((await join(ws, stranger, sheet, 0)).statusCode).toBe(404);

    const other = await createWorkspace(owner, 'Rotaract');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, sam, 'MEMBER');
    const away = `/workspaces/${other.id}`;
    expect((await join(away, sam, sheet, 0)).statusCode).toBe(404);
    expect((await edit(away, owner, sheet, asEdit(sheet))).statusCode).toBe(404);
    expect((await credit(away, owner, sheet, [crypto.randomUUID()])).statusCode).toBe(404);
    expect((await sheetsOf(away, owner)).sheets).toEqual([]);
    const elsewhere = await made(away, owner);
    // A shift of another sheet is not found on this one.
    const mixed = `${ws}/signup-sheets/${sheet.id}/shifts/${elsewhere.shifts[0]!.id}/signup`;
    expect((await request(mixed, { method: 'POST', actor: sam })).statusCode).toBe(404);
    expect(
      (await request(`${ws}/signup-sheets/not-an-id/close`, { method: 'POST', actor: owner }))
        .statusCode,
    ).toBe(404);
  });

  test('organization mode off answers 404, and nothing is lost', async () => {
    const { ws, owner, sam } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, sam, sheet, 0);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await request(`${ws}/signup-sheets`, { actor: sam })).statusCode).toBe(404);
    expect((await make(ws, owner)).statusCode).toBe(404);
    expect((await leave(ws, sam, sheet, 0)).statusCode).toBe(404);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: true } });
    expect((await sheetOf(ws, sam, sheet.id)).shifts[0]!.mine).toMatchObject({ status: 'taken' });
  });

  test('the activity feed carries no sign-up sheet event', async () => {
    const { ws, owner, sam } = await club();
    const sheet = await made(ws, owner);
    await act(ws, owner, sheet, 'close');
    const feed = await request(`${ws}/activity`, { actor: sam });
    expect(feed.statusCode).toBe(200);
    const types = (feed.json().events as { eventType: string }[]).map((event) => event.eventType);
    expect(types.filter((type) => type.startsWith('signup_sheet.'))).toEqual([]);
  });
});

describe('crediting hours', () => {
  test('after the day, those who showed up get approved service hours once; no-shows and the waitlist get none', async () => {
    const { ws, workspace, ada, eli, sam, mia, leo } = await club();
    const sheet = await made(ws, ada);
    await joined(ws, eli, sheet, 0);
    await joined(ws, sam, sheet, 0);
    await joined(ws, mia, sheet, 0);
    await joined(ws, leo, sheet, 2);
    const shifts = (await sheetOf(ws, ada, sheet.id)).shifts;
    const signupOf = (shift: Shift, name: string) =>
      shift.people.find((person) => person.name === name)!.signupId!;
    const eliId = signupOf(shifts[0]!, 'Eli');
    const leoId = signupOf(shifts[2]!, 'Leo');

    const early = await credit(ws, ada, sheet, [eliId]);
    expect(early.statusCode).toBe(409);
    expect(early.json().error).toBe('not_yet');
    await dayIs(sheet, dayFromToday(-1));
    expect((await credit(ws, eli, sheet, [eliId])).statusCode).toBe(403);

    // Sam did not show; Mia waited and never had a place.
    const done = await credit(ws, ada, sheet, [eliId, leoId]);
    expect(done.statusCode).toBe(200);
    expect(done.json().credited).toBe(2);
    const credited = (done.json().sheet as Sheet).shifts;
    expect(credited[0]!.people.map((person) => [person.name, person.credited])).toEqual([
      ['Eli', true],
      ['Sam', false],
    ]);
    const again = await credit(ws, ada, sheet, [eliId, leoId]);
    expect(again.json().credited).toBe(0);

    const { db } = await getHarness();
    const hours = await db
      .select({
        memberId: serviceHours.memberId,
        servedOn: serviceHours.servedOn,
        quarters: serviceHours.quarters,
        what: serviceHours.what,
        status: serviceHours.status,
        decidedBy: serviceHours.decidedBy,
      })
      .from(serviceHours)
      .where(eq(serviceHours.workspaceId, workspace.id))
      .orderBy(serviceHours.quarters);
    const day = dayFromToday(-1);
    expect(hours).toEqual([
      {
        memberId: leo.id,
        servedOn: day,
        quarters: 6,
        what: 'Food bank morning: Clearing up',
        status: 'approved',
        decidedBy: ada.id,
      },
      {
        memberId: eli.id,
        servedOn: day,
        quarters: 12,
        what: 'Food bank morning: Sorting tins',
        status: 'approved',
        decidedBy: ada.id,
      },
    ]);
    expect(hours.some((row) => row.memberId === sam.id || row.memberId === mia.id)).toBe(false);
    const events = await db
      .select({ payload: auditEvents.payload, subject: auditEvents.personalSubjectId })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'service_hours.approved'),
        ),
      );
    expect(events).toHaveLength(2);
    for (const event of events) {
      const payload = JSON.parse(event.payload as string);
      expect(Object.keys(payload).sort()).toEqual(['fromSignupSheet', 'hours', 'servedOn']);
      expect(JSON.stringify(payload)).not.toContain('Food bank');
    }
    const eliRecord = await request(`${ws}/service-hours?from=${day}&to=${day}`, { actor: eli });
    expect(eliRecord.json().mine.approvedHours).toBe(3);
  });

  test('a keeper’s own sign-up is credited as their own logged hours are', async () => {
    const { ws, owner, ada } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, ada, sheet, 3);
    await dayIs(sheet, seatToday());
    const signupId = (await sheetOf(ws, ada, sheet.id)).shifts[3]!.people[0]!.signupId!;
    expect((await credit(ws, ada, sheet, [signupId])).json().credited).toBe(1);
    const day = seatToday();
    const record = await request(`${ws}/service-hours?from=${day}&to=${day}`, { actor: ada });
    expect(record.json().mine.entries).toEqual([
      expect.objectContaining({ hours: 0.25, status: 'approved', loggedByKeeper: true }),
    ]);
  });
  test('a credited place cannot be left, so it is never credited twice', async () => {
    const { ws, ada, eli, sam } = await club();
    const sheet = await made(ws, ada);
    await joined(ws, eli, sheet, 2);
    await joined(ws, sam, sheet, 2);
    await dayIs(sheet, seatToday());
    const signupId = (await sheetOf(ws, ada, sheet.id)).shifts[2]!.people[0]!.signupId!;
    expect((await credit(ws, ada, sheet, [signupId])).json().credited).toBe(1);
    const refused = await leave(ws, eli, sheet, 2);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('credited');
    const shift = (await sheetOf(ws, ada, sheet.id)).shifts[2]!;
    expect(names(shift.people)).toEqual(['Eli']);
    expect(names(shift.waitlist)).toEqual(['Sam']);
  });

  test('hours credited and then withdrawn can be credited again, once', async () => {
    const { ws, owner, ada } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, ada, sheet, 3);
    await dayIs(sheet, seatToday());
    const signupId = (await sheetOf(ws, ada, sheet.id)).shifts[3]!.people[0]!.signupId!;
    expect((await credit(ws, ada, sheet, [signupId])).json().credited).toBe(1);
    const day = seatToday();
    const record = await request(`${ws}/service-hours?from=${day}&to=${day}`, { actor: ada });
    const entryId = record.json().mine.entries[0].id as string;
    const withdrawn = await request(`${ws}/service-hours/${entryId}`, {
      method: 'DELETE',
      actor: ada,
    });
    expect(withdrawn.statusCode).toBe(204);
    expect((await credit(ws, owner, sheet, [signupId])).json().credited).toBe(1);
    expect((await credit(ws, owner, sheet, [signupId])).json().credited).toBe(0);
    const again = await request(`${ws}/service-hours?from=${day}&to=${day}`, { actor: ada });
    expect(again.json().mine.approvedHours).toBe(0.25);
  });
});

describe('leaving the workspace', () => {
  test('a leaver’s sign-ups go with them, there only, and the next in line moves up', async () => {
    const { ws, owner, eli, sam, mia, leo } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, eli, sheet, 0);
    await joined(ws, sam, sheet, 0);
    await joined(ws, mia, sheet, 0);
    await joined(ws, leo, sheet, 0);
    await joined(ws, eli, sheet, 3);
    const other = await createWorkspace(owner, 'Rotaract');
    await turnOnOrganizationMode(owner, other.id);
    await addMember(owner, other.id, eli, 'MEMBER');
    const away = await made(`/workspaces/${other.id}`, owner);
    await joined(`/workspaces/${other.id}`, eli, away, 0);

    expect((await request(`${ws}/members/me`, { method: 'DELETE', actor: eli })).statusCode).toBe(
      204,
    );
    const removed = await request(`${ws}/members/${sam.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);

    const shifts = (await sheetOf(ws, owner, sheet.id)).shifts;
    expect(names(shifts[0]!.people)).toEqual(['Mia', 'Leo']);
    expect(shifts[0]!.waitlist).toEqual([]);
    expect(shifts[3]!.people).toEqual([]);
    expect(await movedUpNotices(mia.id)).toHaveLength(1);
    expect(await movedUpNotices(leo.id)).toHaveLength(1);
    const { db } = await getHarness();
    const left = await db
      .select({ workspaceId: signupEntries.workspaceId })
      .from(signupEntries)
      .where(eq(signupEntries.memberId, eli.id));
    expect(left).toEqual([{ workspaceId: other.id }]);
  });

  test('a member made a guest gives up their places and the next in line moves up', async () => {
    const { ws, owner, eli, sam, mia } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, eli, sheet, 0);
    await joined(ws, sam, sheet, 0);
    await joined(ws, mia, sheet, 0);
    await joined(ws, eli, sheet, 3);
    const demoted = await request(`${ws}/members/${eli.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'GUEST' },
    });
    expect(demoted.statusCode).toBe(200);
    const shifts = (await sheetOf(ws, owner, sheet.id)).shifts;
    expect(names(shifts[0]!.people)).toEqual(['Sam', 'Mia']);
    expect(shifts[0]!.waitlist).toEqual([]);
    expect(shifts[3]!.people).toEqual([]);
    expect(await movedUpNotices(mia.id)).toHaveLength(1);
  });

  test('a deleted account gives up its places and the next in line moves up', async () => {
    const { ws, owner, eli, sam, mia } = await club();
    const sheet = await made(ws, owner);
    await joined(ws, eli, sheet, 0);
    await joined(ws, sam, sheet, 0);
    await joined(ws, mia, sheet, 0);
    const deleted = await request('/auth/me', {
      method: 'DELETE',
      actor: eli,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(deleted.statusCode).toBe(204);
    const shift = (await sheetOf(ws, owner, sheet.id)).shifts[0]!;
    expect(names(shift.people)).toEqual(['Sam', 'Mia']);
    expect(shift.waitlist).toEqual([]);
    expect(await movedUpNotices(mia.id)).toHaveLength(1);
  });
});
