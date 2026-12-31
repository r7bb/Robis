import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, notifications } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import { type Actor, closeHarness, getHarness, request, resetDatabase } from './harness.ts';
import {
  addSeat,
  answer,
  answered,
  board,
  closingPassed,
  proposed,
  type Resolution,
  read,
  seatOf,
} from './resolutions-setup.ts';

/**
 * How a written resolution ends besides its count: it lapses at its
 * closing time (settled when next read or answered), its proposer or an
 * admin withdraws it, and a seat handed on while it is open is answered
 * by its new holder.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const withdraw = (ws: string, id: string, actor: Actor) =>
  request(`${ws}/resolutions/${id}/withdraw`, { method: 'POST', actor });

describe('at the closing time', () => {
  test('one not passed by then lapses when next read, and the seats are told', async () => {
    const s = await board();
    const made = await proposed(s, s.ana, { rule: 'unanimous' });
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    await closingPassed(made.id);
    const listed = await request(`${s.ws}/resolutions`, { actor: s.eve });
    expect(listed.statusCode).toBe(200);
    const [lapsed] = listed.json().resolutions as Resolution[];
    expect(lapsed).toMatchObject({ id: made.id, state: 'lapsed', canWithdraw: false });
    const { db } = await getHarness();
    const trail = await db
      .select({ eventType: auditEvents.eventType, actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, made.id), eq(auditEvents.eventType, 'resolution.lapsed')),
      );
    expect(trail).toEqual([{ eventType: 'resolution.lapsed', actorId: null }]);
    const told = await db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(eq(notifications.dedupeKey, `resolution:${made.id}:resolution_lapsed`));
    expect(told.map((row) => row.userId).sort()).toEqual([s.ana.id, s.ben.id, s.cy.id].sort());
  });

  test('an answer after the closing time is refused, and settles it', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    await closingPassed(made.id);
    const late = await answer(s, made.id, s.cy, { seatId: s.seats.secretary.id, answer: 'agree' });
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('closed');
    expect((await read(s, made.id, s.cy)).state).toBe('lapsed');
  });
});

describe('withdrawing', () => {
  test('by its proposer or an admin, never another seat; once only', async () => {
    const s = await board();
    const first = await proposed(s, s.ana);
    expect((await withdraw(s.ws, first.id, s.ben)).statusCode).toBe(403);
    const gone = await withdraw(s.ws, first.id, s.ana);
    expect(gone.statusCode).toBe(200);
    expect(gone.json().resolution.state).toBe('withdrawn');
    expect((await withdraw(s.ws, first.id, s.ana)).json().error).toBe('not_open');
    const second = await proposed(s, s.ben);
    expect((await withdraw(s.ws, second.id, s.adm)).json().resolution.state).toBe('withdrawn');
    const after = await answer(s, second.id, s.cy, {
      seatId: s.seats.secretary.id,
      answer: 'agree',
    });
    expect(after.json().error).toBe('not_open');
  });
});

describe('a seat that changes hands', () => {
  test('is answered by its new holder, and no longer by the old', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'disagree' });
    const handed = await request(`${s.ws}/seats/${s.seats.treasurer.id}/terms`, {
      method: 'POST',
      actor: s.owner,
      payload: { userId: s.eve.id },
    });
    expect(handed.statusCode).toBe(201);
    const old = await answer(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    expect(old.statusCode).toBe(403);
    const now = await answered(s, made.id, s.eve, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    expect(now.yourSeats).toEqual([s.seats.treasurer.id]);
    expect(seatOf(now, s.seats.treasurer.id)).toMatchObject({
      holderName: 'Eve',
      answer: 'agree',
      answeredByName: 'Eve',
    });
    // The seats stay as fixed: a voting seat added later is not on it.
    await addSeat(s.ws, s.owner, 'Vice chair', true, s.dee);
    expect((await read(s, made.id, s.dee)).counts.seats).toBe(3);
  });

  test('an interest the old holder declared does not bind the new holder', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    await answered(s, made.id, s.ben, {
      seatId: s.seats.treasurer.id,
      declare: true,
      note: 'My firm bids for the work',
    });
    await request(`${s.ws}/seats/${s.seats.treasurer.id}/terms`, {
      method: 'POST',
      actor: s.owner,
      payload: { userId: s.eve.id },
    });
    const waiting = await request('/me/resolutions', { actor: s.eve });
    expect(waiting.json().resolutions).toHaveLength(1);
    const now = await answered(s, made.id, s.eve, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    expect(seatOf(now, s.seats.treasurer.id)).toMatchObject({
      answer: 'agree',
      declared: false,
      declaredNote: null,
      answeredByName: 'Eve',
    });
  });
});

describe('a body that both answers and declares', () => {
  test('is refused, and declares nothing', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    const both = await answer(s, made.id, s.ben, {
      seatId: s.seats.treasurer.id,
      answer: 'maybe',
      declare: true,
    });
    expect(both.statusCode).toBe(400);
    expect(seatOf(await read(s, made.id, s.ben), s.seats.treasurer.id)).toMatchObject({
      declared: false,
    });
  });
});
