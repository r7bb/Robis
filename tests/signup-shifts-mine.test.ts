import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { seatToday } from '@robis/shared';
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
 * Sign-up shifts on Your day: each shift someone holds a place on, on the
 * day their browser asks about and the day after, across their
 * workspaces. Never the waitlist, a later day, anyone else's place, or a
 * workspace with organization mode off; an agent's token reads none.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${seatToday()}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

type OnMyDay = {
  signupId: string;
  workspaceId: string;
  workspaceName: string;
  sheetId: string;
  sheetTitle: string;
  heldOn: string;
  place: string | null;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
  daysAway: number;
};

async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const sam = await createActor('Sam');
  const eli = await createActor('Eli');
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;

  /** A sheet on a day from today, with one shift of one place. */
  const sheetIn = async (days: number, title: string, startsAt: string, endsAt: string) => {
    const made = await request(`${ws}/signup-sheets`, {
      method: 'POST',
      actor: owner,
      payload: {
        title,
        heldOn: dayFromToday(days),
        place: 'St Mary’s hall',
        note: null,
        shifts: [{ label: 'Sorting tins', startsAt, endsAt, spots: 1, hours: 3 }],
      },
    });
    expect(made.statusCode).toBe(201);
    const sheet = made.json().sheet as { id: string; shifts: { id: string }[] };
    return { sheetId: sheet.id, shiftId: sheet.shifts[0]!.id };
  };

  const join = async (actor: Actor, shift: { sheetId: string; shiftId: string }) => {
    const joined = await request(
      `${ws}/signup-sheets/${shift.sheetId}/shifts/${shift.shiftId}/signup`,
      { method: 'POST', actor, payload: {} },
    );
    expect(joined.statusCode).toBe(200);
  };

  return { owner, sam, eli, workspace, ws, sheetIn, join };
}

/** The shifts on someone's Your day, the day being today as the test counts it. */
async function myShifts(actor: Actor) {
  const answer = await request(`/me/signup-shifts?on=${seatToday()}`, { actor });
  expect(answer.statusCode).toBe(200);
  return answer.json().shifts as OnMyDay[];
}

describe('sign-up shifts on Your day', () => {
  test('a place today and a place tomorrow both show, by day, at their times', async () => {
    const { sam, workspace, sheetIn, join } = await club();
    const tomorrow = await sheetIn(1, 'Park clean-up', '13:30', '16:00');
    const today = await sheetIn(0, 'Food bank morning', '09:00', '12:00');
    await join(sam, tomorrow);
    await join(sam, today);

    const shifts = await myShifts(sam);
    expect(shifts).toHaveLength(2);
    expect(shifts[0]).toMatchObject({
      workspaceId: workspace.id,
      workspaceName: 'Key Club',
      sheetId: today.sheetId,
      sheetTitle: 'Food bank morning',
      heldOn: dayFromToday(0),
      place: 'St Mary’s hall',
      label: 'Sorting tins',
      startsAt: '09:00',
      endsAt: '12:00',
      daysAway: 0,
    });
    expect(shifts[1]).toMatchObject({
      sheetId: tomorrow.sheetId,
      sheetTitle: 'Park clean-up',
      heldOn: dayFromToday(1),
      startsAt: '13:30',
      endsAt: '16:00',
      daysAway: 1,
    });
  });

  test('the waitlist and another person’s place never show', async () => {
    const { sam, eli, owner, sheetIn, join } = await club();
    const today = await sheetIn(0, 'Food bank morning', '09:00', '12:00');
    await join(sam, today);
    await join(eli, today); // The one place is Sam's: Eli waits.
    expect(await myShifts(eli)).toEqual([]);
    expect(await myShifts(owner)).toEqual([]);
    expect((await myShifts(sam)).map((shift) => shift.label)).toEqual(['Sorting tins']);
  });

  test('a shift the day after tomorrow does not show', async () => {
    const { sam, sheetIn, join } = await club();
    await join(sam, await sheetIn(2, 'Food bank morning', '09:00', '12:00'));
    expect(await myShifts(sam)).toEqual([]);
  });

  test('nothing shows once organization mode is off', async () => {
    const { owner, sam, ws, sheetIn, join } = await club();
    await join(sam, await sheetIn(0, 'Food bank morning', '09:00', '12:00'));
    expect(await myShifts(sam)).toHaveLength(1);
    const off = await request(`${ws}/organization`, {
      method: 'PUT',
      actor: owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect(await myShifts(sam)).toEqual([]);
  });

  test('a day that is not a day is refused', async () => {
    const { sam } = await club();
    for (const on of ['tomorrow', '2026-13-01', '']) {
      const refused = await request(`/me/signup-shifts?on=${on}`, { actor: sam });
      expect(refused.statusCode).toBe(400);
    }
    expect((await request('/me/signup-shifts', { actor: sam })).statusCode).toBe(400);
  });

  test('an agent’s token reads no shifts: account routes answer it as nobody', async () => {
    const { owner, workspace, sheetIn, join } = await club();
    await join(owner, await sheetIn(0, 'Food bank morning', '09:00', '12:00'));
    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    expect(agent.statusCode).toBe(201);
    const headers = { authorization: `Bearer ${agent.json().token.secret}` };
    const read = await request(`/me/signup-shifts?on=${seatToday()}`, { headers });
    expect(read.statusCode).toBe(401);
    expect(read.body).not.toContain('Food bank morning');
  });
});
