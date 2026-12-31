import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications, resolutions } from '@robis/database';
import { notificationLine } from '@robis/mailer';
import { lineOf } from '@robis/worker/notification-mail';
import { runResolutionClosingScan } from '@robis/worker/resolution-closing';
import { and, eq } from 'drizzle-orm';
import { type Actor, closeHarness, getHarness, request, resetDatabase } from './harness.ts';
import { answered, board, proposed, type Trust } from './resolutions-setup.ts';

/**
 * The reminder a day before a written resolution closes: each holder
 * today of a seat fixed on it that has neither answered nor declared an
 * interest hears it once. Nobody for a seat that answered or declared (an
 * interest an earlier holder declared does not count), a resolution
 * opened a day or less before it closes, one closing later than a day,
 * one settled, withdrawn or past its time, a workspace out of
 * organization mode, or someone who turned meeting notices off.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const NOW = () => new Date();

const scan = async (now: Date = NOW()) =>
  runResolutionClosingScan((await getHarness()).workerDb, now);

/** Set a resolution's opening and closing times, in hours from now, as time passing would. */
async function times(id: string, openedHours: number, closesHours: number) {
  const { ownerDb } = await getHarness();
  const now = Date.now();
  await ownerDb
    .update(resolutions)
    .set({
      createdAt: new Date(now + openedHours * HOUR),
      closesAt: new Date(now + closesHours * HOUR),
    })
    .where(eq(resolutions.id, id));
}

/** A resolution opened six days ago that closes in twelve hours. */
async function closingSoon(s: Trust, body: Parameters<typeof proposed>[2] = {}) {
  const made = await proposed(s, s.owner, body);
  await times(made.id, -6 * 24, 12);
  return made;
}

/** The reminders someone was given, as the notification rows hold them. */
async function reminders(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({
      id: notifications.id,
      kind: notifications.kind,
      workspaceId: notifications.workspaceId,
      actorId: notifications.actorId,
      payload: notifications.payload,
    })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'meeting')));
  return rows
    .map((row) => ({ ...row, payload: JSON.parse(row.payload) as Record<string, string> }))
    .filter((row) => row.payload.change === 'resolution_closing');
}

async function remindedOf(people: Actor[]) {
  const counts: Record<string, number> = {};
  for (const person of people) counts[person.name] = (await reminders(person.id)).length;
  return counts;
}

const everyone = (s: Trust) => [s.owner, s.ana, s.ben, s.cy, s.dee, s.eve, s.adm, s.guest];

describe('a day before a written resolution closes', () => {
  test('each holder who has not answered is told once, by Robis, with the resolution', async () => {
    const s = await board();
    const made = await closingSoon(s);
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    await scan();

    // Ana and Cy hold voting seats still waiting; Ben answered; Dee's seat
    // does not vote; the owner, the admin, Eve and the guest hold none.
    expect(await remindedOf(everyone(s))).toEqual({
      Owner: 0,
      Ana: 1,
      Ben: 0,
      Cy: 1,
      Dee: 0,
      Eve: 0,
      Adm: 0,
      Guest: 0,
    });
    const [told] = await reminders(s.cy.id);
    expect(told).toMatchObject({
      kind: 'meeting',
      workspaceId: s.workspaceId,
      actorId: null,
      payload: {
        resolutionId: made.id,
        title: 'Approve the 2027 budget',
        change: 'resolution_closing',
      },
    });

    // The inbox lists it, and its payload passes the contract on the way out.
    const inbox = await request('/notifications', { actor: s.cy });
    expect(inbox.statusCode).toBe(200);
    const listed = (inbox.json().notifications as { payload: { change?: string } }[]).filter(
      (item) => item.payload.change === 'resolution_closing',
    );
    expect(listed).toHaveLength(1);

    const line = lineOf('https://robis.example', {
      id: told!.id,
      userId: s.cy.id,
      kind: 'meeting',
      workspaceId: s.workspaceId,
      actor: null,
      payload: JSON.stringify(told!.payload),
    });
    expect(notificationLine(line)).toBe(
      'Written resolution closes within a day: Approve the 2027 budget',
    );
    expect(line.link).toBe(
      `https://robis.example/workspaces/${s.workspaceId}/seats/resolutions#resolution-${made.id}`,
    );
  });

  test('a second pass, or a worker restarted, tells nobody again', async () => {
    const s = await board();
    await closingSoon(s);
    await scan();
    await scan(new Date(Date.now() + 15 * 60_000));
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 1, Ben: 1, Cy: 1 });
  });

  test('a holder who declared an interest is not told', async () => {
    const s = await board();
    const made = await closingSoon(s);
    await answered(s, made.id, s.cy, { seatId: s.seats.secretary.id, declare: true });
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 1, Ben: 1, Cy: 0 });
  });

  test('an interest an earlier holder declared leaves the new holder to be told', async () => {
    const s = await board();
    const made = await closingSoon(s);
    await answered(s, made.id, s.ben, {
      seatId: s.seats.treasurer.id,
      declare: true,
      note: 'My firm bids for the work',
    });
    const handed = await request(`${s.ws}/seats/${s.seats.treasurer.id}/terms`, {
      method: 'POST',
      actor: s.owner,
      payload: { userId: s.eve.id },
    });
    expect(handed.statusCode).toBe(201);
    await scan();
    expect(await remindedOf([s.ben, s.eve])).toEqual({ Ben: 0, Eve: 1 });
  });

  test('one opened a day or less before it closes is not reminded', async () => {
    const s = await board();
    const made = await proposed(s, s.owner);
    await times(made.id, -1, 12);
    await scan();
    await times(made.id, -12, 12);
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 0, Ben: 0, Cy: 0 });
  });

  test('one closing in more than a day, or already past its time, is not reminded', async () => {
    const s = await board();
    const made = await proposed(s, s.owner);
    await times(made.id, -6 * 24, 25);
    await scan();
    await times(made.id, -6 * 24, -1);
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 0, Ben: 0, Cy: 0 });
  });

  test('one already passed or withdrawn says nothing', async () => {
    const s = await board();
    const passed = await closingSoon(s, { rule: 'majority' });
    await answered(s, passed.id, s.ana, { seatId: s.seats.president.id, answer: 'agree' });
    const settled = await answered(s, passed.id, s.ben, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    expect(settled.state).toBe('passed');
    const withdrawn = await closingSoon(s, { text: 'Move the office' });
    const done = await request(`${s.ws}/resolutions/${withdrawn.id}/withdraw`, {
      method: 'POST',
      actor: s.owner,
    });
    expect(done.statusCode).toBe(200);
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 0, Ben: 0, Cy: 0 });
  });

  test('a workspace out of organization mode says nothing', async () => {
    const s = await board();
    await closingSoon(s);
    const off = await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 0, Ben: 0, Cy: 0 });
  });

  test('someone who turned meeting notices off gets nothing', async () => {
    const s = await board();
    await closingSoon(s);
    for (const channel of ['in_app', 'email', 'push']) {
      const set = await request('/me/notification-settings', {
        method: 'PUT',
        actor: s.cy,
        payload: { kind: 'meeting', channel, enabled: false },
      });
      expect(set.statusCode).toBe(200);
    }
    await scan();
    expect(await remindedOf([s.ana, s.ben, s.cy])).toEqual({ Ana: 1, Ben: 1, Cy: 0 });
  });
});
