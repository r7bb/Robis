import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { auditEvents, seatTerms, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { dayAfter, dayBefore, seatToday, yearsOn } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Term limits on seats: an admin sets the most years in a row one person
 * may hold a seat, changes it and clears it, each in the trail; members
 * may not. The seat, its list and its terms serve the day a holder's run
 * of back-to-back terms reaches the limit. A term that would carry a run
 * past it is refused, unless the request says to record it anyway, and
 * then its trail row says so. A day's gap starts the count again. The
 * limit leaves with the workspace export and shows on a handover.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Limit = { limitReachedOn: string | null; pastLimit: boolean };
type Term = Limit & { id: string; userId: string; startsOn: string; endsOn: string; state: string };
type Seat = { id: string; limitYears: number | null; holder: (Limit & { userId: string }) | null };

async function group() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await turnOnOrganizationMode(owner, workspace.id);
  const dana = await createActor('Dana');
  const eli = await createActor('Eli');
  await addMember(owner, workspace.id, dana, 'MEMBER');
  await addMember(owner, workspace.id, eli, 'MEMBER');
  return { owner, dana, eli, workspace, ws: `/workspaces/${workspace.id}` };
}

async function addSeat(ws: string, actor: Actor, payload: Record<string, unknown>) {
  const made = await request(`${ws}/seats`, { method: 'POST', actor, payload });
  expect(made.statusCode).toBe(201);
  return made.json().seat as Seat;
}

const giveTerm = (
  ws: string,
  actor: Actor,
  seatId: string,
  payload: { userId: string; startsOn: string; endsOn: string; pastLimit?: boolean },
) => request(`${ws}/seats/${seatId}/terms`, { method: 'POST', actor, payload });

const seatPage = async (ws: string, actor: Actor, seatId: string) =>
  (await request(`${ws}/seats/${seatId}`, { actor })).json() as { seat: Seat; terms: Term[] };

async function seatEvents(seatId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(and(eq(auditEvents.entityType, 'seat'), eq(auditEvents.entityId, seatId)))
    .orderBy(asc(auditEvents.seq))
    .then((rows) =>
      rows.map((row) => ({
        eventType: row.eventType,
        payload: JSON.parse(String(row.payload)) as Record<string, unknown>,
      })),
    );
}

describe('setting a limit', () => {
  test('an admin sets a limit, changes it and clears it, and each change is in the trail', async () => {
    const { owner, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Chair', limitYears: 6 });
    expect(seat.limitYears).toBe(6);

    const changed = await request(`${ws}/seats/${seat.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { limitYears: 9 },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().seat.limitYears).toBe(9);
    const cleared = await request(`${ws}/seats/${seat.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { limitYears: null },
    });
    expect(cleared.json().seat.limitYears).toBeNull();
    expect((await seatPage(ws, owner, seat.id)).seat.limitYears).toBeNull();

    const trail = await seatEvents(seat.id);
    expect(trail.map((event) => event.eventType)).toEqual([
      'seat.created',
      'seat.updated',
      'seat.updated',
    ]);
    expect(trail[0]!.payload).toMatchObject({ limitYears: 6 });
    expect(trail[1]!.payload).toMatchObject({
      limitYears: 9,
      limitYearsFrom: 6,
      fields: ['limitYears'],
    });
    expect(trail[2]!.payload).toMatchObject({ limitYears: null, limitYearsFrom: 9 });
  });

  test('a limit outside 1 to 20 years, or not a whole number, is refused with 400', async () => {
    const { owner, ws } = await group();
    for (const limitYears of [0, 21, 2.5, '6']) {
      const made = await request(`${ws}/seats`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Chair', limitYears },
      });
      expect(made.statusCode).toBe(400);
    }
    const seat = await addSeat(ws, owner, { name: 'Chair' });
    expect(seat.limitYears).toBeNull();
    const bad = await request(`${ws}/seats/${seat.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { limitYears: 0 },
    });
    expect(bad.statusCode).toBe(400);
  });

  test('a member may not set a limit', async () => {
    const { owner, dana, ws } = await group();
    const seat = await addSeat(ws, owner, { name: 'Chair' });
    const refused = await request(`${ws}/seats/${seat.id}`, {
      method: 'PATCH',
      actor: dana,
      payload: { limitYears: 6 },
    });
    expect(refused.statusCode).toBe(403);
    expect((await seatPage(ws, owner, seat.id)).seat.limitYears).toBeNull();
  });
});

describe('the day a run reaches the limit', () => {
  test('served for the holder on the seat, its list and its terms, and for a term to come', async () => {
    const { owner, dana, eli, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'Chair', limitYears: 6 });
    // Dana: two terms back to back, from four years ago to a year on.
    const first = yearsOn(today, -4);
    const second = yearsOn(today, -2);
    const danaEnds = yearsOn(today, 1);
    expect(
      (
        await giveTerm(ws, owner, seat.id, {
          userId: dana.id,
          startsOn: first,
          endsOn: dayBefore(second),
        })
      ).statusCode,
    ).toBe(201);
    const current = await giveTerm(ws, owner, seat.id, {
      userId: dana.id,
      startsOn: second,
      endsOn: danaEnds,
    });
    expect(current.statusCode).toBe(201);
    const reached = yearsOn(first, 6);
    expect(current.json().term).toMatchObject({ limitReachedOn: reached, pastLimit: false });
    // Eli comes after Dana: a run of their own.
    const eliStarts = dayAfter(danaEnds);
    expect(
      (
        await giveTerm(ws, owner, seat.id, {
          userId: eli.id,
          startsOn: eliStarts,
          endsOn: yearsOn(eliStarts, 3),
        })
      ).statusCode,
    ).toBe(201);

    const page = await seatPage(ws, dana, seat.id);
    expect(page.seat.holder).toMatchObject({
      userId: dana.id,
      limitReachedOn: reached,
      pastLimit: false,
    });
    const byState = Object.fromEntries(page.terms.map((term) => [term.state, term]));
    expect(byState.current).toMatchObject({ limitReachedOn: reached, pastLimit: false });
    expect(byState.upcoming).toMatchObject({
      userId: eli.id,
      limitReachedOn: yearsOn(eliStarts, 6),
      pastLimit: false,
    });
    expect(byState.past).toMatchObject({ limitReachedOn: null, pastLimit: false });

    const list = (await request(`${ws}/seats`, { actor: eli })).json().seats as Seat[];
    expect(list.find((row) => row.id === seat.id)?.holder).toMatchObject({
      limitReachedOn: reached,
      pastLimit: false,
    });

    // A lower limit is recorded as asked; the term already set now runs past it.
    await request(`${ws}/seats/${seat.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { limitYears: 3 },
    });
    expect((await seatPage(ws, owner, seat.id)).seat.holder).toMatchObject({
      limitReachedOn: yearsOn(first, 3),
      pastLimit: true,
    });
  });

  test('a seat without a limit serves no day', async () => {
    const { owner, dana, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'Secretary' });
    await giveTerm(ws, owner, seat.id, {
      userId: dana.id,
      startsOn: yearsOn(today, -20),
      endsOn: yearsOn(today, 1),
    });
    expect((await seatPage(ws, owner, seat.id)).seat.holder).toMatchObject({
      limitReachedOn: null,
      pastLimit: false,
    });
  });
});

describe('a term past the limit', () => {
  test('is refused with 409, and recorded when the request says so, with the trail saying so too', async () => {
    const { owner, dana, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'Treasurer', limitYears: 2 });
    const firstEnds = dayBefore(yearsOn(today, 1));
    expect(
      (await giveTerm(ws, owner, seat.id, { userId: dana.id, startsOn: today, endsOn: firstEnds }))
        .statusCode,
    ).toBe(201);
    // A second year back to back ends the day before the limit: allowed.
    const secondStarts = dayAfter(firstEnds);
    const secondEnds = dayBefore(yearsOn(today, 2));
    expect(
      (
        await giveTerm(ws, owner, seat.id, {
          userId: dana.id,
          startsOn: secondStarts,
          endsOn: secondEnds,
        })
      ).statusCode,
    ).toBe(201);

    // A third, back to back, carries the run past two years.
    const third = { userId: dana.id, startsOn: dayAfter(secondEnds), endsOn: yearsOn(today, 3) };
    const refused = await giveTerm(ws, owner, seat.id, third);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('past_term_limit');
    expect(refused.json().message).toContain('limit of 2 years in a row');
    const { ownerDb } = await getHarness();
    const kept = await ownerDb.select().from(seatTerms).where(eq(seatTerms.seatId, seat.id));
    expect(kept).toHaveLength(2);

    const anyway = await giveTerm(ws, owner, seat.id, { ...third, pastLimit: true });
    expect(anyway.statusCode).toBe(201);
    expect(anyway.json().term).toMatchObject({
      limitReachedOn: yearsOn(today, 2),
      pastLimit: true,
    });

    const started = (await seatEvents(seat.id)).filter(
      (event) => event.eventType === 'seat.term_started',
    );
    expect(started).toHaveLength(3);
    expect(started.map((event) => event.payload.pastLimit)).toEqual([undefined, undefined, true]);
  });

  test('a gap of one day starts the count again, and another person’s run is their own', async () => {
    const { owner, dana, eli, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'Treasurer', limitYears: 1 });
    const firstEnds = dayBefore(yearsOn(today, 1));
    await giveTerm(ws, owner, seat.id, { userId: dana.id, startsOn: today, endsOn: firstEnds });

    // The day after: one run of more than a year.
    const backToBack = await giveTerm(ws, owner, seat.id, {
      userId: dana.id,
      startsOn: dayAfter(firstEnds),
      endsOn: yearsOn(today, 1),
    });
    expect(backToBack.statusCode).toBe(409);
    expect(backToBack.json().error).toBe('past_term_limit');

    // Eli the day after Dana: their first day of their own run.
    const eliTerm = await giveTerm(ws, owner, seat.id, {
      userId: eli.id,
      startsOn: dayAfter(firstEnds),
      endsOn: dayAfter(firstEnds),
    });
    expect(eliTerm.statusCode).toBe(201);

    // Dana again after Eli's single day: a gap of one day for Dana, so a run of its own.
    const gapStarts = dayAfter(dayAfter(firstEnds));
    const afterGap = await giveTerm(ws, owner, seat.id, {
      userId: dana.id,
      startsOn: gapStarts,
      endsOn: dayBefore(yearsOn(gapStarts, 1)),
    });
    expect(afterGap.statusCode).toBe(201);
    expect(afterGap.json().term).toMatchObject({
      limitReachedOn: yearsOn(gapStarts, 1),
      pastLimit: false,
    });
  });

  test('a handover shows the seat’s limit and the day the incoming holder reaches it', async () => {
    const { owner, dana, eli, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'Chair', limitYears: 1 });
    // Eli held it for the year to yesterday; Dana holds it from today for three days.
    await giveTerm(ws, owner, seat.id, {
      userId: eli.id,
      startsOn: yearsOn(today, -1),
      endsOn: dayBefore(today),
    });
    const danaEnds = dayAfter(dayAfter(today));
    await giveTerm(ws, owner, seat.id, { userId: dana.id, startsOn: today, endsOn: danaEnds });
    // Eli again from the day after Dana: Dana's days between make it a run of its own.
    const opened = await request(`${ws}/seats/${seat.id}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: { incomingUserId: eli.id },
    });
    expect(opened.statusCode).toBe(201);
    const { handover } = opened.json();
    expect(handover.limitYears).toBe(1);
    expect(handover.to).toMatchObject({
      userId: eli.id,
      limitReachedOn: yearsOn(dayAfter(danaEnds), 1),
      pastLimit: false,
    });
    expect(handover.from).toMatchObject({ userId: dana.id, limitReachedOn: yearsOn(today, 1) });
  });

  test('a handover’s incoming term past the limit needs pastLimit, and is recorded with it', async () => {
    const { owner, dana, ws } = await group();
    const today = seatToday();
    const seat = await addSeat(ws, owner, { name: 'Chair', limitYears: 1 });
    const danaEnds = dayAfter(today);
    await giveTerm(ws, owner, seat.id, { userId: dana.id, startsOn: today, endsOn: danaEnds });
    // Dana again for a usual term (12 months) from the day after: a run longer than a year.
    const refused = await request(`${ws}/seats/${seat.id}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: { incomingUserId: dana.id },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('past_term_limit');

    const anyway = await request(`${ws}/seats/${seat.id}/handovers`, {
      method: 'POST',
      actor: owner,
      payload: { incomingUserId: dana.id, pastLimit: true },
    });
    expect(anyway.statusCode).toBe(201);
    expect(anyway.json().handover.to).toMatchObject({
      userId: dana.id,
      limitReachedOn: yearsOn(today, 1),
      pastLimit: true,
    });
    const started = (await seatEvents(seat.id)).filter(
      (event) => event.eventType === 'seat.term_started',
    );
    expect(started.at(-1)!.payload.pastLimit).toBe(true);
  });
});

describe('the workspace export', () => {
  test('keeps each seat’s limit', async () => {
    const { owner, ws } = await group();
    await addSeat(ws, owner, { name: 'Chair', limitYears: 9 });
    await addSeat(ws, owner, { name: 'Secretary' });
    const base = `${ws}/exports`;
    const asked = await request(base, { method: 'POST', actor: owner });
    expect(asked.statusCode).toBe(202);
    const { db } = await getHarness();
    await runApiJobs(
      db,
      'test-runner',
      { error() {} },
      {
        [WORKSPACE_EXPORT_JOB]: (payload) =>
          runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
      },
    );
    const exportId = asked.json().export.id as string;
    const url = (await request(`${base}/${exportId}/link`, { method: 'POST', actor: owner })).json()
      .url as string;
    const got = await request(url.replace(/^\/api/, ''), { actor: owner });
    expect(got.statusCode).toBe(200);
    const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
    const seatsFile = entries.find((entry) => entry.name === 'seats.jsonl');
    const rows = new TextDecoder()
      .decode(seatsFile!.data)
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { name: string; limitYears: number | null });
    expect(Object.fromEntries(rows.map((row) => [row.name, row.limitYears]))).toEqual({
      Chair: 9,
      Secretary: null,
    });
  });
});
