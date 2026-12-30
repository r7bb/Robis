import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { seatToday } from '@robis/shared';
import { sheetsOn, signupSheetHref } from '@robis/web/features/calendar/week-signups.ts';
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

/**
 * Sign-up sheets on the calendar week. Each sheet held on a date of the
 * week shows on its day, saying whether it is closed and whether the
 * reader holds a place on one of its shifts (the waitlist is not a place).
 * Only where seats are offered (organization mode on), and only to those
 * who may sign up: a guest or an agent gets none. Another workspace's
 * sheets never show, nor a sheet outside the week.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${seatToday()}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

type WeekSheet = { id: string; title: string; heldOn: string; closed: boolean; mine: boolean };

/** The week from today, as the browser asks for it in UTC. */
function weekPath(ws: string) {
  const firstDay = dayFromToday(0);
  const lastDay = dayFromToday(6);
  const from = `${firstDay}T00:00:00Z`;
  const to = `${dayFromToday(7)}T00:00:00Z`;
  return `${ws}/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&firstDay=${firstDay}&lastDay=${lastDay}`;
}

/** The sheets on the week, read as a person or with an agent's token. */
async function weekSheets(
  ws: string,
  who: Actor | { authorization: string },
): Promise<WeekSheet[]> {
  const reply = await request(weekPath(ws), 'id' in who ? { actor: who } : { headers: who });
  expect(reply.statusCode).toBe(200);
  return reply.json().signupSheets;
}

async function makeSheet(ws: string, owner: Actor, title: string, heldOn: string) {
  const made = await request(`${ws}/signup-sheets`, {
    method: 'POST',
    actor: owner,
    payload: {
      title,
      heldOn,
      place: null,
      note: null,
      shifts: [{ label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 1, hours: 3 }],
    },
  });
  expect(made.statusCode).toBe(201);
  return made.json().sheet as { id: string; shifts: { id: string }[] };
}

async function club(name = 'Key Club') {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, name);
  await turnOnOrganizationMode(owner, workspace.id);
  const sam = await createActor('Sam');
  const eli = await createActor('Eli');
  const ida = await createActor('Ida');
  const guest = await createActor('Gus');
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  await addMember(owner, workspace.id, ida, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { owner, sam, eli, ida, guest, ws: `/workspaces/${workspace.id}` };
}

async function join(ws: string, actor: Actor, sheet: { id: string; shifts: { id: string }[] }) {
  const joined = await request(
    `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[0]!.id}/signup`,
    { method: 'POST', actor, payload: {} },
  );
  expect(joined.statusCode).toBe(200);
}

describe('sign-up sheets on the week', () => {
  test('a sheet shows on its day, mine only for the one with a place, not the waitlist', async () => {
    const { sam, eli, ida, owner, ws } = await club();
    const sheet = await makeSheet(ws, owner, 'Food bank morning', dayFromToday(3));
    await join(ws, sam, sheet);
    await join(ws, eli, sheet); // The one place is Sam's: Eli waits.

    expect(await weekSheets(ws, sam)).toEqual([
      {
        id: sheet.id,
        title: 'Food bank morning',
        heldOn: dayFromToday(3),
        closed: false,
        mine: true,
      },
    ]);
    expect((await weekSheets(ws, eli)).map((s) => s.mine)).toEqual([false]);
    expect((await weekSheets(ws, ida)).map((s) => s.mine)).toEqual([false]);
  });

  test('by day then title; a closed sheet says so; one outside the week is left out', async () => {
    const { owner, sam, ws } = await club();
    const later = await makeSheet(ws, owner, 'Park clean-up', dayFromToday(5));
    await makeSheet(ws, owner, 'Bake sale', dayFromToday(5));
    await makeSheet(ws, owner, 'Toy drive', dayFromToday(1));
    await makeSheet(ws, owner, 'Next month’s fair', dayFromToday(10));
    const closed = await request(`${ws}/signup-sheets/${later.id}/close`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    expect(closed.statusCode).toBe(200);

    const week = await weekSheets(ws, sam);
    expect(week.map((s) => [s.title, s.heldOn, s.closed])).toEqual([
      ['Toy drive', dayFromToday(1), false],
      ['Bake sale', dayFromToday(5), false],
      ['Park clean-up', dayFromToday(5), true],
    ]);
  });

  test('a guest and an agent get none, though they read the week', async () => {
    const { owner, guest, ws } = await club();
    await makeSheet(ws, owner, 'Food bank morning', dayFromToday(2));
    expect(await weekSheets(ws, guest)).toEqual([]);

    const made = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Week bot', role: 'MEMBER' },
    });
    expect(made.statusCode).toBe(201);
    const agent = { authorization: `Bearer ${made.json().token.secret}` };
    expect(await weekSheets(ws, agent)).toEqual([]);
    expect(await weekSheets(ws, owner)).toHaveLength(1);
  });

  test('with organization mode off, none show; back on, they return', async () => {
    const { owner, sam, ws } = await club();
    await makeSheet(ws, owner, 'Food bank morning', dayFromToday(2));
    const turn = async (on: boolean) => {
      const reply = await request(`${ws}/organization`, {
        method: 'PUT',
        actor: owner,
        payload: { on },
      });
      expect(reply.statusCode).toBe(200);
    };
    await turn(false);
    expect(await weekSheets(ws, sam)).toEqual([]);
    await turn(true);
    expect(await weekSheets(ws, sam)).toHaveLength(1);
  });

  test('another workspace’s sheets never show', async () => {
    const first = await club('Key Club');
    const second = await club('Chess Club');
    await makeSheet(first.ws, first.owner, 'Food bank morning', dayFromToday(2));
    const theirs = await makeSheet(second.ws, second.owner, 'Chess night', dayFromToday(2));
    await join(second.ws, second.sam, theirs);

    expect((await weekSheets(first.ws, first.sam)).map((s) => s.title)).toEqual([
      'Food bank morning',
    ]);
    expect(await weekSheets(second.ws, second.sam)).toEqual([
      expect.objectContaining({ title: 'Chess night', mine: true }),
    ]);
  });
});

describe('sheets on a day of the week', () => {
  const SHEET = { id: 'a', title: 'Food bank', heldOn: '2027-03-15', closed: false, mine: true };

  test('only those held that day, and none before the week is read', () => {
    const other = { ...SHEET, id: 'b', heldOn: '2027-03-16' };
    expect(sheetsOn([SHEET, other], '2027-03-15')).toEqual([SHEET]);
    expect(sheetsOn([SHEET, other], '2027-03-17')).toEqual([]);
    expect(sheetsOn(undefined, '2027-03-15')).toEqual([]);
  });

  test('a sheet links to its place on the sign-ups page', () => {
    expect(signupSheetHref('ws-1', 'sheet-9')).toBe('/workspaces/ws-1/seats/signups#sheet-sheet-9');
  });
});
