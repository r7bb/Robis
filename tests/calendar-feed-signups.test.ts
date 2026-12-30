import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { feedText } from '@robis/api/calendar';
import { floatingStamp } from '@robis/api/ics';
import { seatToday } from '@robis/shared';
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
 * Sign-up shifts in the calendar feed. Each shift someone holds a place
 * on shows on its sheet's day: from its start to its end as floating
 * times (as written on the sheet, no zone), or all day when it gives no
 * times. The waitlist never shows, nor anyone else's place, and nothing
 * once organization mode is off or the person turned their organization
 * dates off. The id is the sign-up's, the same from one read to the next.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const ORIGIN = 'http://localhost:3000';
const DAY_MS = 86_400_000;
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${seatToday()}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

type ShiftEvent = { uid: string; summary: string; lines: string; description: string };

/** The sign-up shifts in a feed, in its order. */
function shiftEvents(ics: string): ShiftEvent[] {
  const unfolded = ics.replace(/\r\n /g, '');
  return unfolded
    .split('BEGIN:VEVENT')
    .slice(1)
    .filter((event) => event.includes('UID:signup-'))
    .map((event) => ({
      uid: /^UID:(.*)$/m.exec(event)?.[1]?.trim() ?? '',
      summary: /^SUMMARY:(.*)$/m.exec(event)?.[1]?.trim() ?? '',
      lines: event
        .split('\r\n')
        .filter((line) => line.startsWith('DTSTART') || line.startsWith('DTEND'))
        .join(' '),
      description: /^DESCRIPTION:(.*)$/m.exec(event)?.[1]?.trim() ?? '',
    }));
}

async function feedOf(actor: Actor, orgDates = true) {
  const { ownerDb } = await getHarness();
  return feedText(
    ownerDb,
    { id: actor.id, hasTwoFactor: false, dueIssues: false, orgDates },
    new Date(),
    ORIGIN,
  );
}

async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const sam = await createActor('Sam');
  const eli = await createActor('Eli');
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/signup-sheets`, {
    method: 'POST',
    actor: owner,
    payload: {
      title: 'Food bank morning',
      heldOn: dayFromToday(3),
      place: 'St Mary’s hall',
      note: null,
      shifts: [
        { label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 1, hours: 3 },
        { label: 'Setting up', startsAt: null, endsAt: null, spots: 2, hours: 1 },
      ],
    },
  });
  expect(made.statusCode).toBe(201);
  const sheet = made.json().sheet as { id: string; shifts: { id: string }[] };
  const join = async (actor: Actor, index: number) => {
    const joined = await request(
      `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[index]!.id}/signup`,
      { method: 'POST', actor, payload: {} },
    );
    expect(joined.statusCode).toBe(200);
  };
  return { owner, sam, eli, ws, sheet, join };
}

describe('sign-up shifts in the feed', () => {
  test('a place shows at its times on its day, as floating times; the waitlist and others do not', async () => {
    const { sam, eli, join } = await club();
    await join(sam, 0);
    await join(eli, 0); // The one place is Sam's: Eli waits.
    const day = dayFromToday(3).replace(/-/g, '');

    const mine = shiftEvents(await feedOf(sam));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.summary).toBe('Sorting tins: Food bank morning');
    expect(mine[0]!.lines).toBe(`DTSTART:${day}T090000 DTEND:${day}T120000`);
    expect(mine[0]!.description).toContain('St Mary’s hall');
    expect(mine[0]!.description).not.toContain('Eli');
    expect(shiftEvents(await feedOf(eli))).toEqual([]);
  });

  test('a shift without times is all day, and the id stays the same from read to read', async () => {
    const { sam, join } = await club();
    await join(sam, 1);
    const day = dayFromToday(3);
    const next = dayFromToday(4);
    const first = shiftEvents(await feedOf(sam));
    expect(first).toHaveLength(1);
    expect(first[0]!.lines).toBe(
      `DTSTART;VALUE=DATE:${day.replace(/-/g, '')} DTEND;VALUE=DATE:${next.replace(/-/g, '')}`,
    );
    expect(shiftEvents(await feedOf(sam)).map((event) => event.uid)).toEqual([first[0]!.uid]);
  });

  test('leaving the shift, turning organization dates off, or organization mode off takes it out', async () => {
    const { owner, sam, ws, sheet, join } = await club();
    await join(sam, 1);
    expect(shiftEvents(await feedOf(sam))).toHaveLength(1);
    expect(shiftEvents(await feedOf(sam, false))).toEqual([]);

    const off = await request(`${ws}/organization`, {
      method: 'PUT',
      actor: owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect(shiftEvents(await feedOf(sam))).toEqual([]);

    const on = await request(`${ws}/organization`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true },
    });
    expect(on.statusCode).toBe(200);
    expect(shiftEvents(await feedOf(sam))).toHaveLength(1);
    const left = await request(
      `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[1]!.id}/signup`,
      { method: 'DELETE', actor: sam },
    );
    expect(left.statusCode).toBe(200);
    expect(shiftEvents(await feedOf(sam))).toEqual([]);
  });

  test('a floating time is the day and the clock time with no zone', () => {
    expect(floatingStamp('2026-12-31', 9 * 60)).toBe('20261231T090000');
    expect(floatingStamp('2027-01-02', 23 * 60 + 45)).toBe('20270102T234500');
  });
});
