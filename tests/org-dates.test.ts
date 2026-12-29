import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, orgDates } from '@robis/database';
import { nextOrgDate, seatToday } from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { asc, eq } from 'drizzle-orm';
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
 * The organization calendar (O7): admins add yearly dates for a seat or
 * for everyone; each year a seat's date lands on the Your day of whoever
 * holds the seat on the date itself, so a new term moves it with no change
 * to the date, from its heads up to the day. Everyone's dates land on every
 * member's day, guests' included, as guests read the calendar. Strangers
 * find nothing; members, guests and agents never manage dates.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type DateView = {
  id: string;
  name: string;
  rule: Record<string, unknown>;
  leadDays: number;
  seat: { id: string; name: string } | null;
  next: { on: string; holder: { userId: string | null; name: string | null } | null } | null;
  archivedAt: string | null;
};

type OnMyDay = { id: string; name: string; on: string; daysAway: number; seatName: string | null };

async function group() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Government');
  await turnOnOrganizationMode(owner, workspace.id);
  const dana = await createActor('Dana');
  const eli = await createActor('Eli');
  const guest = await createActor('Advisor');
  const stranger = await createActor('Stranger');
  await addMember(owner, workspace.id, dana, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const seat = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Treasurer' },
  });
  expect(seat.statusCode).toBe(201);
  return {
    owner,
    dana,
    eli,
    guest,
    stranger,
    workspace,
    ws,
    seatId: seat.json().seat.id as string,
  };
}

async function giveTerm(
  ws: string,
  actor: Actor,
  seatId: string,
  payload: { userId: string; startsOn: string; endsOn: string },
) {
  const given = await request(`${ws}/seats/${seatId}/terms`, { method: 'POST', actor, payload });
  expect(given.statusCode).toBe(201);
}

async function addDate(ws: string, actor: Actor, payload: Record<string, unknown>) {
  const made = await request(`${ws}/org-dates`, { method: 'POST', actor, payload });
  expect(made.statusCode).toBe(201);
  return made.json().date as DateView;
}

/** What lands on someone's Your day on a day: the frozen clock is the day asked about. */
async function myDay(actor: Actor, on: string) {
  const answer = await request(`/me/org-dates?on=${on}`, { actor });
  expect(answer.statusCode).toBe(200);
  return answer.json().dates as OnMyDay[];
}

const BUDGET = { kind: 'fixed', month: 3, day: 15 };

describe('a seat’s date, each year on its holder’s day', () => {
  test('lands on Dana’s day one year and Eli’s the next, after a change of term', async () => {
    const { owner, dana, eli, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-09-01',
      endsOn: '2027-08-31',
    });
    await giveTerm(ws, owner, seatId, {
      userId: eli.id,
      startsOn: '2027-09-01',
      endsOn: '2028-08-31',
    });
    const date = await addDate(ws, owner, {
      name: 'Budget deadline',
      rule: BUDGET,
      leadDays: 7,
      seatId,
      notes: 'Send it to the dean’s office.',
    });

    // 2027: Dana holds the seat on 15 March.
    expect(await myDay(dana, '2027-03-15')).toEqual([
      expect.objectContaining({
        id: date.id,
        name: 'Budget deadline',
        on: '2027-03-15',
        daysAway: 0,
        seatName: 'Treasurer',
        // For the link from Your day to the seat's page.
        seatId,
      }),
    ]);
    expect(await myDay(eli, '2027-03-15')).toEqual([]);
    expect(await myDay(owner, '2027-03-15')).toEqual([]);

    // 2028: Eli does, and the date itself was never touched.
    expect(await myDay(eli, '2028-03-15')).toEqual([
      expect.objectContaining({ id: date.id, on: '2028-03-15', daysAway: 0 }),
    ]);
    expect(await myDay(dana, '2028-03-15')).toEqual([]);
  });

  test('the heads up comes from the lead time before, and not a day earlier or after', async () => {
    const { owner, dana, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-09-01',
      endsOn: '2027-08-31',
    });
    await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, leadDays: 7, seatId });
    expect(await myDay(dana, '2027-03-07')).toEqual([]);
    expect((await myDay(dana, '2027-03-08'))[0]).toMatchObject({ daysAway: 7 });
    expect((await myDay(dana, '2027-03-14'))[0]).toMatchObject({ daysAway: 1 });
    expect(await myDay(dana, '2027-03-16')).toEqual([]);
  });

  test('during the heads up it goes to whoever holds the seat on the date, not today', async () => {
    const { owner, dana, eli, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-09-01',
      endsOn: '2027-08-31',
    });
    await giveTerm(ws, owner, seatId, {
      userId: eli.id,
      startsOn: '2027-09-01',
      endsOn: '2028-08-31',
    });
    // The first Monday of September 2027 is the 6th; Dana still holds the seat on 30 August.
    await addDate(ws, owner, {
      name: 'Involvement fair',
      rule: { kind: 'weekday', month: 9, weekday: 1, nth: 1 },
      leadDays: 10,
      seatId,
    });
    expect(await myDay(dana, '2027-08-30')).toEqual([]);
    expect(await myDay(eli, '2027-08-30')).toEqual([
      expect.objectContaining({ name: 'Involvement fair', on: '2027-09-06', daysAway: 7 }),
    ]);
  });

  test('nobody is told while nobody holds the seat on the date', async () => {
    const { owner, dana, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-09-01',
      endsOn: '2027-03-10',
    });
    await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, leadDays: 7, seatId });
    expect(await myDay(dana, '2027-03-09')).toEqual([]);
  });
});

describe('a date for everyone', () => {
  test('lands on every member’s day and the guest’s, as guests read the calendar', async () => {
    const { owner, dana, guest, stranger, ws } = await group();
    await addDate(ws, owner, {
      name: 'Reregistration',
      rule: { kind: 'workday', month: 3, nth: -1 },
      leadDays: 3,
    });
    // The last weekday of March 2027 is Wednesday the 31st.
    for (const actor of [owner, dana, guest]) {
      expect(await myDay(actor, '2027-03-29')).toEqual([
        expect.objectContaining({ name: 'Reregistration', on: '2027-03-31', daysAway: 2 }),
      ]);
    }
    expect(await myDay(stranger, '2027-03-29')).toEqual([]);
  });

  test('a heads up runs over the turn of the year', async () => {
    const { owner, dana, ws } = await group();
    await addDate(ws, owner, {
      name: 'Spring term starts',
      rule: { kind: 'workday', month: 1, nth: 1 },
      leadDays: 5,
    });
    expect(await myDay(dana, '2027-12-30')).toEqual([
      expect.objectContaining({ on: '2028-01-03', daysAway: 4 }),
    ]);
  });

  test('an archived date lands on nobody', async () => {
    const { owner, dana, ws } = await group();
    const date = await addDate(ws, owner, { name: 'Reregistration', rule: BUDGET });
    const archived = await request(`${ws}/org-dates/${date.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().date.archivedAt).not.toBeNull();
    expect(archived.json().date.next).toBeNull();
    expect(await myDay(dana, '2027-03-15')).toEqual([]);
  });
});

describe('the list and the calendar', () => {
  test('the list shows each date’s next day and who holds its seat then', async () => {
    const { owner, dana, guest, ws, seatId } = await group();
    const today = seatToday();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: today,
      endsOn: `${Number(today.slice(0, 4)) + 2}-12-31`,
    });
    await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, seatId });
    await addDate(ws, owner, { name: 'Elections', rule: { kind: 'fixed', month: 2, day: 29 } });

    const list = await request(`${ws}/org-dates`, { actor: guest });
    expect(list.statusCode).toBe(200);
    expect(list.json().mayManage).toBe(false);
    const dates = list.json().dates as DateView[];
    const budget = dates.find((d) => d.name === 'Budget deadline')!;
    expect(budget.next).toEqual({
      on: nextOrgDate({ kind: 'fixed', month: 3, day: 15 }, today),
      holder: { userId: dana.id, name: 'Dana' },
    });
    expect(budget.seat).toMatchObject({ id: seatId, name: 'Treasurer' });
    expect(budget.rule).toEqual(BUDGET);
    const elections = dates.find((d) => d.name === 'Elections')!;
    expect(elections.next?.holder).toBeNull();
    expect(elections.seat).toBeNull();
    // Soonest first.
    expect(dates.map((d) => d.next?.on)).toEqual(
      dates.map((d) => d.next?.on).sort((a, b) => (a ?? '').localeCompare(b ?? '')),
    );
    expect((await request(`${ws}/org-dates`, { actor: owner })).json().mayManage).toBe(true);
  });

  test('the week on the calendar shows a date on its day, with its seat and holder', async () => {
    const { owner, dana, guest, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-09-01',
      endsOn: '2027-08-31',
    });
    await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, leadDays: 7, seatId });
    await addDate(ws, owner, { name: 'Founders’ day', rule: { kind: 'fixed', month: 3, day: 20 } });
    const week = await request(
      `${ws}/calendar?from=2027-03-14T00:00:00Z&to=2027-03-21T00:00:00Z&firstDay=2027-03-14&lastDay=2027-03-20`,
      { actor: guest },
    );
    expect(week.statusCode).toBe(200);
    expect(week.json().orgDates).toEqual([
      expect.objectContaining({
        name: 'Budget deadline',
        on: '2027-03-15',
        seatName: 'Treasurer',
        holderName: 'Dana',
      }),
      expect.objectContaining({
        name: 'Founders’ day',
        on: '2027-03-20',
        seatName: null,
        holderName: null,
      }),
    ]);
  });
});

describe('who may do what', () => {
  test('a stranger finds no workspace, and members and guests manage nothing', async () => {
    const { owner, dana, guest, stranger, ws } = await group();
    expect((await request(`${ws}/org-dates`, { actor: stranger })).statusCode).toBe(404);
    const date = await addDate(ws, owner, { name: 'Reregistration', rule: BUDGET });
    for (const actor of [dana, guest]) {
      const made = await request(`${ws}/org-dates`, {
        method: 'POST',
        actor,
        payload: { name: 'Mine', rule: BUDGET },
      });
      expect(made.statusCode).toBe(403);
      const changed = await request(`${ws}/org-dates/${date.id}`, {
        method: 'PATCH',
        actor,
        payload: { name: 'Theirs' },
      });
      expect(changed.statusCode).toBe(403);
      const archived = await request(`${ws}/org-dates/${date.id}/archive`, {
        method: 'POST',
        actor,
      });
      expect(archived.statusCode).toBe(403);
    }
    const strangerChange = await request(`${ws}/org-dates/${date.id}`, {
      method: 'PATCH',
      actor: stranger,
      payload: { name: 'Theirs' },
    });
    expect(strangerChange.statusCode).toBe(404);
  });

  test('an agent reads the dates and never manages them', async () => {
    const { owner, workspace, ws } = await group();
    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const headers = { authorization: `Bearer ${agent.json().token.secret}` };
    const read = await request(`${ws}/org-dates`, { headers });
    expect(read.statusCode).toBe(200);
    expect(read.json().mayManage).toBe(false);
    const made = await request(`${ws}/org-dates`, {
      method: 'POST',
      headers,
      payload: { name: 'Mine', rule: BUDGET },
    });
    expect(made.statusCode).toBe(403);
  });

  test('another workspace’s date or seat is not found', async () => {
    const { owner, ws, seatId } = await group();
    const other = await createWorkspace(owner, 'Chess Club');
    await turnOnOrganizationMode(owner, other.id);
    const away = `/workspaces/${other.id}`;
    const theirs = await addDate(away, owner, { name: 'Tournament', rule: BUDGET });
    expect(
      (
        await request(`${ws}/org-dates/${theirs.id}`, {
          method: 'PATCH',
          actor: owner,
          payload: { name: 'Taken' },
        })
      ).statusCode,
    ).toBe(404);
    const borrowed = await request(`${away}/org-dates`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Borrowed', rule: BUDGET, seatId },
    });
    expect(borrowed.statusCode).toBe(404);
  });
});

describe('a date’s rule and words', () => {
  test('a day its month cannot have is refused, and 29 February is taken', async () => {
    const { owner, ws } = await group();
    for (const rule of [
      { kind: 'fixed', month: 2, day: 30 },
      { kind: 'fixed', month: 4, day: 31 },
      { kind: 'weekday', month: 9, weekday: 1, nth: 5 },
      { kind: 'workday', month: 3, nth: 2 },
    ]) {
      const refused = await request(`${ws}/org-dates`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Odd', rule },
      });
      expect(refused.statusCode).toBe(400);
    }
    const leap = await addDate(ws, owner, {
      name: 'Leap day social',
      rule: { kind: 'fixed', month: 2, day: 29 },
    });
    expect(leap.next?.on.slice(5)).toMatch(/^02-2[89]$/);
  });

  test('changing the rule or the seat is kept, and the trail reads as sentences', async () => {
    const { owner, ws, seatId } = await group();
    const date = await addDate(ws, owner, { name: 'Budget', rule: BUDGET });
    const changed = await request(`${ws}/org-dates/${date.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: {
        name: 'Budget deadline',
        rule: { kind: 'weekday', month: 3, weekday: 5, nth: -1 },
        seatId,
        leadDays: 14,
      },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().date).toMatchObject({
      name: 'Budget deadline',
      rule: { kind: 'weekday', month: 3, weekday: 5, nth: -1 },
      leadDays: 14,
      seat: { id: seatId },
    });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb.select().from(orgDates).where(eq(orgDates.id, date.id));
    expect(row).toMatchObject({ ruleKind: 'weekday', day: null, weekday: 5, nth: -1 });

    await request(`${ws}/org-dates/${date.id}/archive`, { method: 'POST', actor: owner });
    const again = await request(`${ws}/org-dates/${date.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Back' },
    });
    expect(again.statusCode).toBe(409);

    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, date.id))
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((e) => e.eventType)).toEqual([
      'org_date.created',
      'org_date.updated',
      'org_date.archived',
    ]);
    expect(trail.every((e) => e.payload !== null)).toBe(true);
    expect(describeEvent('org_date.created', { name: 'Budget' })).toBe(
      'added the yearly date Budget',
    );
    expect(describeEvent('org_date.updated', { name: 'Budget deadline' })).toBe(
      'changed the yearly date Budget deadline',
    );
    expect(describeEvent('org_date.archived', { name: 'Budget deadline' })).toBe(
      'archived the yearly date Budget deadline',
    );
  });

  test('an archived seat takes no new dates', async () => {
    const { owner, ws, seatId } = await group();
    const archived = await request(`${ws}/seats/${seatId}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    const refused = await request(`${ws}/org-dates`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Budget', rule: BUDGET, seatId },
    });
    expect(refused.statusCode).toBe(409);
  });
});
