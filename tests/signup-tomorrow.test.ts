import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { notifications, signupEntries, signupSheets, workspaceMembers } from '@robis/database';
import { notificationLine } from '@robis/mailer';
import { seatToday } from '@robis/shared';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { lineOf } from '@robis/worker/notification-mail';
import { runSignupTomorrowScan } from '@robis/worker/signup-tomorrow';
import { and, eq } from 'drizzle-orm';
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
 * The reminder the day before a sign-up shift: everyone holding a place on
 * a shift of an open sheet whose day is tomorrow (a UTC calendar day) hears
 * once which shift, when and where. Nothing for a sheet today or later, a
 * closed sheet, the waitlist, a place already credited, anyone no longer
 * on the roster, a workspace out of organization mode, or someone who
 * turned sign-up sheet notices off; and a second pass tells nobody again.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const NOW = new Date();
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${seatToday(NOW)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const SHEET = {
  title: 'Food bank morning',
  heldOn: dayFromToday(1),
  place: 'St Mary’s hall',
  note: 'Wear closed shoes',
  shifts: [
    { label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 1, hours: 3 },
    { label: 'Bring a cake', spots: 5, hours: 0.25 },
  ],
};

type Sheet = { id: string; shifts: { id: string }[] };

/** A service club: an owner and three members. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const eli = await createActor('Eli');
  const sam = await createActor('Sam');
  const mia = await createActor('Mia');
  for (const member of [eli, sam, mia]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  return { owner, eli, sam, mia, workspace, ws: `/workspaces/${workspace.id}` };
}

async function made(ws: string, owner: Actor, payload: unknown = SHEET) {
  const response = await request(`${ws}/signup-sheets`, { method: 'POST', actor: owner, payload });
  expect(response.statusCode).toBe(201);
  return response.json().sheet as Sheet;
}

async function join(ws: string, actor: Actor, sheet: Sheet, index: number) {
  const response = await request(
    `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[index]!.id}/signup`,
    {
      method: 'POST',
      actor,
    },
  );
  expect(response.statusCode).toBe(200);
}

/** A sheet for tomorrow: Eli has the one place sorting tins, Sam waits for it, Mia brings a cake. */
async function signedUp() {
  const team = await club();
  const sheet = await made(team.ws, team.owner);
  await join(team.ws, team.eli, sheet, 0);
  await join(team.ws, team.sam, sheet, 0);
  await join(team.ws, team.mia, sheet, 1);
  return { ...team, sheet };
}

const scan = async (now: Date = NOW) => runSignupTomorrowScan((await getHarness()).workerDb, now);

/** The reminders someone was given, as the notification rows hold them. */
async function reminders(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({
      id: notifications.id,
      userId: notifications.userId,
      kind: notifications.kind,
      workspaceId: notifications.workspaceId,
      actorId: notifications.actorId,
      payload: notifications.payload,
    })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'signup_sheet')));
  return rows
    .map((row) => ({ ...row, payload: JSON.parse(row.payload) as Record<string, string> }))
    .filter((row) => row.payload.change === 'tomorrow');
}

/** Move a sheet's day, as time passing would. */
async function dayIs(sheetId: string, heldOn: string) {
  const { ownerDb } = await getHarness();
  await ownerDb.update(signupSheets).set({ heldOn }).where(eq(signupSheets.id, sheetId));
}

afterEach(() => setFormatLocale('en', []));
describe('a reminder the day before a sign-up shift', () => {
  test('each person with a place is told once, with the shift, when and where', async () => {
    const { owner, eli, mia, workspace, sheet } = await signedUp();
    await scan();

    const [told] = await reminders(eli.id);
    expect(await reminders(eli.id)).toHaveLength(1);
    expect(told).toMatchObject({
      workspaceId: workspace.id,
      actorId: null,
      payload: {
        sheetId: sheet.id,
        title: 'Food bank morning',
        body: 'Sorting tins',
        heldOn: SHEET.heldOn,
        change: 'tomorrow',
        shiftFrom: '09:00',
        shiftTo: '12:00',
        place: 'St Mary’s hall',
      },
    });
    const item = {
      kind: 'signup_sheet',
      workspaceId: workspace.id,
      actorName: null,
      payload: told!.payload,
    };
    // The inbox reads the times by the reader's clock; the email line below keeps the sheet's.
    setFormatLocale('en', ['en-US']);
    expect(describeNotification(item)).toMatchObject({
      actor: 'Tomorrow:',
      did: 'Sorting tins at',
      subject: 'Food bank morning',
      body: '9:00 AM to 12:00 PM, St Mary’s hall',
    });
    expect(notificationHref(item)).toBe(
      `/workspaces/${workspace.id}/seats/signups#sheet-${sheet.id}`,
    );
    const line = lineOf('https://robis.example', {
      id: told!.id,
      userId: eli.id,
      kind: 'signup_sheet',
      workspaceId: workspace.id,
      actor: null,
      payload: JSON.stringify(told!.payload),
    });
    expect(notificationLine(line)).toBe(
      'Tomorrow: Sorting tins at Food bank morning, 09:00 to 12:00, St Mary’s hall',
    );
    expect(line.link).toBe(
      `https://robis.example/workspaces/${workspace.id}/seats/signups#sheet-${sheet.id}`,
    );

    // A shift with no times says where only.
    const [cake] = await reminders(mia.id);
    expect(cake!.payload.body).toBe('Bring a cake');
    expect(cake!.payload.shiftFrom).toBeUndefined();
    expect(
      notificationLine({ kind: 'signup_sheet', actor: null, ...cake!.payload, link: '' }),
    ).toBe('Tomorrow: Bring a cake at Food bank morning, St Mary’s hall');
    // The owner made the sheet but holds no place.
    expect(await reminders(owner.id)).toEqual([]);
  });

  test('a second pass, or a worker restarted, tells nobody again', async () => {
    const { eli, mia } = await signedUp();
    await scan();
    await scan(new Date(NOW.getTime() + 15 * 60_000));
    await scan();
    expect(await reminders(eli.id)).toHaveLength(1);
    expect(await reminders(mia.id)).toHaveLength(1);
  });

  test('a sheet today, or the day after tomorrow, says nothing', async () => {
    const { eli, mia, sheet } = await signedUp();
    await dayIs(sheet.id, dayFromToday(0));
    await scan();
    await dayIs(sheet.id, dayFromToday(2));
    await scan();
    expect(await reminders(eli.id)).toEqual([]);
    expect(await reminders(mia.id)).toEqual([]);
  });

  test('a closed sheet says nothing', async () => {
    const { owner, eli, mia, ws, sheet } = await signedUp();
    const closed = await request(`${ws}/signup-sheets/${sheet.id}/close`, {
      method: 'POST',
      actor: owner,
    });
    expect(closed.statusCode).toBe(200);
    await scan();
    expect(await reminders(eli.id)).toEqual([]);
    expect(await reminders(mia.id)).toEqual([]);
  });

  test('nobody on the waitlist is told', async () => {
    const { eli, sam } = await signedUp();
    await scan();
    expect(await reminders(sam.id)).toEqual([]);
    expect(await reminders(eli.id)).toHaveLength(1);
  });

  test('a place already credited is not told', async () => {
    const { eli, mia } = await signedUp();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(signupEntries)
      .set({ creditedAt: new Date() })
      .where(eq(signupEntries.memberId, mia.id));
    await scan();
    expect(await reminders(mia.id)).toEqual([]);
    expect(await reminders(eli.id)).toHaveLength(1);
  });

  test('someone no longer on the roster, a guest now or gone, is not told', async () => {
    const { eli, mia, workspace } = await signedUp();
    const { ownerDb } = await getHarness();
    // Behind the API's back, so their sign-ups stay: only the roster stops them.
    await ownerDb
      .update(workspaceMembers)
      .set({ role: 'GUEST' })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, eli.id)),
      );
    await ownerDb
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, mia.id)),
      );
    await scan();
    expect(await reminders(eli.id)).toEqual([]);
    expect(await reminders(mia.id)).toEqual([]);
  });

  test('a workspace out of organization mode says nothing', async () => {
    const { owner, eli, mia, ws } = await signedUp();
    const off = await request(`${ws}/organization`, {
      method: 'PUT',
      actor: owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    await scan();
    expect(await reminders(eli.id)).toEqual([]);
    expect(await reminders(mia.id)).toEqual([]);
  });

  test('someone who turned sign-up sheet notices off gets nothing', async () => {
    const { eli, mia } = await signedUp();
    for (const channel of ['in_app', 'email', 'push']) {
      const set = await request('/me/notification-settings', {
        method: 'PUT',
        actor: eli,
        payload: { kind: 'signup_sheet', channel, enabled: false },
      });
      expect(set.statusCode).toBe(200);
    }
    await scan();
    expect(await reminders(eli.id)).toEqual([]);
    expect(await reminders(mia.id)).toHaveLength(1);
  });
});
