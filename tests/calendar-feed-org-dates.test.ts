import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { feedText } from '@robis/api/calendar';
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
 * Organization dates in the calendar feed (O7). By the same rule as the
 * Your day: a seat's date reaches whoever holds the seat on the date
 * itself, an everyone's date every member, guests included, and only
 * while the workspace has organization mode on. This year's day and next
 * year's, all day, each with an id that stays the same from one read to
 * the next. Another workspace's dates never appear, and no holder's name
 * is in the feed. On unless the person turns them off, so an address made
 * before the switch keeps what it showed.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** The feed's clock: late December, so this year and next are 2026 and 2027. */
const NOW = new Date('2026-12-29T12:00:00Z');
const ORIGIN = 'http://localhost:3000';
const BUDGET = { kind: 'fixed', month: 3, day: 15 };
const FAIR = { kind: 'weekday', month: 9, weekday: 3, nth: 1 };

type OrgEvent = { uid: string; summary: string; start: string; description: string };

/** The organization dates in a feed, in its order. */
function orgEvents(ics: string): OrgEvent[] {
  const unfolded = ics.replace(/\r\n /g, '');
  return unfolded
    .split('BEGIN:VEVENT')
    .slice(1)
    .filter((event) => event.includes('UID:org-date-'))
    .map((event) => ({
      uid: /^UID:(.*)$/m.exec(event)?.[1]?.trim() ?? '',
      summary: /^SUMMARY:(.*)$/m.exec(event)?.[1]?.trim() ?? '',
      start: /^DTSTART;VALUE=DATE:(\d{8})$/m.exec(event)?.[1] ?? '',
      description: /^DESCRIPTION:(.*)$/m.exec(event)?.[1]?.trim() ?? '',
    }));
}

async function feedOf(actor: Actor) {
  const { ownerDb } = await getHarness();
  return feedText(ownerDb, { id: actor.id, hasTwoFactor: false, dueIssues: false }, NOW, ORIGIN);
}

async function group() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Government');
  await turnOnOrganizationMode(owner, workspace.id);
  const dana = await createActor('Dana Holder');
  const eli = await createActor('Eli Next');
  const guest = await createActor('Advisor');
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
  return { owner, dana, eli, guest, workspace, ws, seatId: seat.json().seat.id as string };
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
  return made.json().date as { id: string };
}

describe('a seat’s date', () => {
  test('reaches whoever holds the seat on the date, and nobody else', async () => {
    const { owner, dana, eli, guest, ws, seatId } = await group();
    // Dana holds the seat for this school year, Eli for the next.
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
    const budget = await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, seatId });

    // 15 March 2027 falls in Dana's term; on 15 March 2026 nobody held it.
    const danas = orgEvents(await feedOf(dana));
    expect(danas).toEqual([
      {
        uid: `org-date-${budget.id}-2027@robis`,
        summary: 'Budget deadline',
        start: '20270315',
        description: 'For the Treasurer seat. In Student Government\\, on Robis.',
      },
    ]);
    // Eli's term starts after both days; the owner and the guest hold nothing.
    expect(orgEvents(await feedOf(eli))).toEqual([]);
    expect(orgEvents(await feedOf(owner))).toEqual([]);
    expect(orgEvents(await feedOf(guest))).toEqual([]);
  });

  test('carries no holder’s name', async () => {
    const { owner, dana, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-01-01',
      endsOn: '2027-12-31',
    });
    await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, seatId });

    const ics = await feedOf(dana);
    expect(orgEvents(ics).map((event) => event.start)).toEqual(['20260315', '20270315']);
    expect(ics).not.toContain(dana.name);
  });
});

describe('an everyone’s date', () => {
  test('reaches every member, guests included, this year and next', async () => {
    const { owner, dana, eli, guest, ws } = await group();
    const fair = await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });

    for (const member of [owner, dana, eli, guest]) {
      expect(orgEvents(await feedOf(member))).toEqual([
        {
          uid: `org-date-${fair.id}-2026@robis`,
          summary: 'Involvement fair',
          start: '20260902',
          description: 'For everyone. In Student Government\\, on Robis.',
        },
        {
          uid: `org-date-${fair.id}-2027@robis`,
          summary: 'Involvement fair',
          start: '20270901',
          description: 'For everyone. In Student Government\\, on Robis.',
        },
      ]);
    }
  });

  test('leaves the feed once archived', async () => {
    const { owner, dana, ws } = await group();
    const fair = await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    const archived = await request(`${ws}/org-dates/${fair.id}/archive`, {
      method: 'POST',
      actor: owner,
    });
    expect(archived.statusCode).toBe(200);
    expect(orgEvents(await feedOf(dana))).toEqual([]);
  });
});

describe('only where organization mode is on', () => {
  test('with the mode turned off, no dates at all', async () => {
    const { owner, dana, ws, seatId } = await group();
    await giveTerm(ws, owner, seatId, {
      userId: dana.id,
      startsOn: '2026-01-01',
      endsOn: '2027-12-31',
    });
    await addDate(ws, owner, { name: 'Budget deadline', rule: BUDGET, seatId });
    await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    expect(orgEvents(await feedOf(dana))).toHaveLength(4);

    const off = await request(`${ws}/organization`, {
      method: 'PUT',
      actor: owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect(orgEvents(await feedOf(dana))).toEqual([]);
    expect(orgEvents(await feedOf(owner))).toEqual([]);
  });
});

describe('another workspace', () => {
  test('its dates never appear in the feed of someone outside it', async () => {
    const { owner, dana, ws } = await group();
    const ours = await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });

    const other = await createActor('Other owner');
    const elsewhere = await createWorkspace(other, 'Chess Club');
    await turnOnOrganizationMode(other, elsewhere.id);
    await addDate(`/workspaces/${elsewhere.id}`, other, {
      name: 'Chess club elections',
      rule: BUDGET,
    });

    const ics = await feedOf(dana);
    expect(new Set(orgEvents(ics).map((event) => event.summary))).toEqual(
      new Set(['Involvement fair']),
    );
    expect(ics).not.toContain('Chess');
    // And the other way round.
    const theirs = orgEvents(await feedOf(other));
    expect(theirs.map((event) => event.summary)).toEqual([
      'Chess club elections',
      'Chess club elections',
    ]);
    expect(theirs.some((event) => event.uid.includes(ours.id))).toBe(false);
  });
});

describe('over HTTP', () => {
  test('the same ids on two reads, so a calendar app updates rather than adds', async () => {
    const { owner, dana, ws } = await group();
    const fair = await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    const made = await request('/me/calendar-feed', { method: 'POST', actor: dana });
    expect(made.statusCode).toBe(201);
    const path = (made.json().url as string).replace(/^https?:\/\/[^/]+\/api/, '');

    const first = await request(path);
    const second = await request(path);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    const uids = (body: string) => orgEvents(body).map((event) => event.uid);
    expect(uids(first.body)).toHaveLength(2);
    expect(uids(second.body)).toEqual(uids(first.body));
    expect(uids(first.body).every((uid) => uid.startsWith(`org-date-${fair.id}-`))).toBe(true);
    // Each one's stamp and sequence too: nothing changed, so nothing to update.
    const stamps = (body: string) => body.match(/^(DTSTAMP|SEQUENCE):.*$/gm);
    expect(stamps(second.body)).toEqual(stamps(first.body));
  });
});

describe('the switch', () => {
  const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+\/api/, '');
  const turn = (actor: Actor, payload: Record<string, unknown>) =>
    request('/me/calendar-feed', { method: 'PATCH', actor, payload });

  test('on by default: a new feed carries the dates and says so', async () => {
    const { owner, dana, ws } = await group();
    await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    const made = await request('/me/calendar-feed', { method: 'POST', actor: dana });
    expect(made.statusCode).toBe(201);
    expect(made.json().feed.orgDates).toBe(true);
    expect((await request('/me/calendar-feed', { actor: dana })).json().feed.orgDates).toBe(true);
    expect(orgEvents((await request(pathOf(made.json().url))).body)).toHaveLength(2);
  });

  test('turned off, the dates leave the feed and nothing else changes; on again, they return', async () => {
    const { owner, dana, ws } = await group();
    await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    const url = (await request('/me/calendar-feed', { method: 'POST', actor: dana })).json()
      .url as string;

    const off = await turn(dana, { orgDates: false });
    expect(off.statusCode).toBe(200);
    expect(off.json().feed).toMatchObject({
      orgDates: false,
      dueIssues: false,
      plannedTime: false,
    });
    const body = (await request(pathOf(url))).body;
    expect(orgEvents(body)).toEqual([]);
    expect(body).toContain('BEGIN:VCALENDAR');
    expect(body).not.toContain('Involvement fair');

    // Another switch leaves this one as it is.
    const due = await turn(dana, { dueIssues: true });
    expect(due.json().feed).toMatchObject({ orgDates: false, dueIssues: true });

    const on = await turn(dana, { orgDates: true });
    expect(on.json().feed.orgDates).toBe(true);
    expect(orgEvents((await request(pathOf(url))).body)).toHaveLength(2);
  });

  test('a new address keeps the choice', async () => {
    const { owner, dana, ws } = await group();
    await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    await request('/me/calendar-feed', { method: 'POST', actor: dana });
    await turn(dana, { orgDates: false });
    const again = await request('/me/calendar-feed', { method: 'POST', actor: dana });
    expect(again.json().feed.orgDates).toBe(false);
    expect(orgEvents((await request(pathOf(again.json().url))).body)).toEqual([]);
  });

  test('without a feed there is nothing to change, and a wrong value is refused', async () => {
    const { dana } = await group();
    expect((await turn(dana, { orgDates: false })).statusCode).toBe(404);
    await request('/me/calendar-feed', { method: 'POST', actor: dana });
    expect((await turn(dana, { orgDates: 'no' })).statusCode).toBe(400);
    expect((await turn(dana, {})).statusCode).toBe(400);
  });

  test('the feed text leaves them out when its owner turned them off', async () => {
    const { owner, dana, ws } = await group();
    await addDate(ws, owner, { name: 'Involvement fair', rule: FAIR });
    const { ownerDb } = await getHarness();
    const owned = { id: dana.id, hasTwoFactor: false, dueIssues: false };
    const off = await feedText(ownerDb, { ...owned, orgDates: false }, NOW, ORIGIN);
    expect(orgEvents(off)).toEqual([]);
    const on = await feedText(ownerDb, { ...owned, orgDates: true }, NOW, ORIGIN);
    expect(orgEvents(on)).toHaveLength(2);
  });
});
