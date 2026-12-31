import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, decisionSources, decisions, notifications } from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';
import {
  answer,
  answered,
  board,
  daysAhead,
  propose,
  proposed,
  read,
  seatOf,
} from './resolutions-setup.ts';

/**
 * Written resolutions (organization mode): a holder of a voting seat, an
 * owner or an admin proposes one; the voting seats held then are fixed on
 * it; each seat's holder answers, may change the answer, or declares an
 * interest; it settles as soon as the outcome is clear. Passed, it
 * becomes a decided decision with the resolution as its source.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A JSON column as the driver hands it back: an object, or its text. */
const parsed = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value);

describe('proposing a written resolution', () => {
  test('a holder of a voting seat proposes it, fixing the voting seats held now', async () => {
    const s = await board();
    const made = await proposed(s, s.ana, { note: 'Papers in the binder' });
    expect(made).toMatchObject({ state: 'open', rule: 'majority', canWithdraw: true });
    expect(made.seats.map((seat) => seat.seatName)).toEqual([
      'President',
      'Secretary',
      'Treasurer',
    ]);
    expect(made.counts).toMatchObject({ seats: 3, waiting: 3, needed: 2 });
    expect(made.yourSeats).toEqual([s.seats.president.id]);
    expect(made.proposedBy.name).toBe('Ana');
    const { db } = await getHarness();
    const trail = await db
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, made.id));
    expect(trail.map((row) => ({ ...row, payload: parsed(row.payload) }))).toMatchObject([
      { eventType: 'resolution.proposed', payload: { rule: 'majority', seats: 3 } },
    ]);
  });

  test('an admin with no seat proposes; a member with no voting seat, a guest and an agent do not', async () => {
    const s = await board();
    expect((await propose(s, s.adm)).statusCode).toBe(201);
    expect((await propose(s, s.dee)).statusCode).toBe(403);
    expect((await propose(s, s.eve)).statusCode).toBe(403);
    expect((await propose(s, s.guest)).statusCode).toBe(403);
    expect((await propose(s, s.agent)).statusCode).toBe(403);
  });

  test('a closing time under an hour or over 30 days away is refused', async () => {
    const s = await board();
    const soon = new Date(Date.now() + 10 * 60_000).toISOString();
    expect((await propose(s, s.ana, { closesAt: soon })).json().error).toBe('closing_time');
    expect((await propose(s, s.ana, { closesAt: daysAhead(31) })).json().error).toBe(
      'closing_time',
    );
    expect((await propose(s, s.ana, { text: '   ' })).statusCode).toBe(400);
  });

  test('is not there where organization mode is off, nor for another workspace', async () => {
    const s = await board();
    const plain = await createWorkspace(s.owner, 'Plain team');
    const off = await request(`/workspaces/${plain.id}/resolutions`, { actor: s.owner });
    expect(off.statusCode).toBe(404);
    const mine = await proposed(s, s.ana);
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const across = await request(`/workspaces/${theirs.id}/resolutions/${mine.id}`, {
      actor: stranger,
    });
    expect(across.statusCode).toBe(404);
    const outsider = await request(`${s.ws}/resolutions/${mine.id}`, { actor: stranger });
    expect(outsider.statusCode).toBe(404);
  });
});

describe('answering', () => {
  test('a seat answers and changes its answer; the count and the roll follow', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    let now = await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    expect(now.counts).toMatchObject({ agree: 1, waiting: 2 });
    now = await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'abstain' });
    expect(now.counts).toMatchObject({ agree: 0, abstain: 1, waiting: 2 });
    expect(seatOf(now, s.seats.treasurer.id)).toMatchObject({
      answer: 'abstain',
      answeredByName: 'Ben',
      holderName: 'Ben',
    });
    // Everyone in the workspace reads it, the roll included.
    const seen = await read(s, made.id, s.guest);
    expect(seatOf(seen, s.seats.treasurer.id).answer).toBe('abstain');
    expect(seen.yourSeats).toEqual([]);
  });

  test('only the holder of a fixed seat answers for it', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    const notYours = await answer(s, made.id, s.ana, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    expect(notYours.statusCode).toBe(403);
    const guest = await answer(s, made.id, s.guest, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    expect(guest.statusCode).toBe(403);
  });

  test('passes early by majority and becomes a decided decision', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    await answered(s, made.id, s.ana, { seatId: s.seats.president.id, answer: 'agree' });
    const done = await answered(s, made.id, s.cy, {
      seatId: s.seats.secretary.id,
      answer: 'agree',
    });
    expect(done.state).toBe('passed');
    expect(done.decision?.key).toMatch(/^DEC-\d+$/);
    const { db } = await getHarness();
    const [decision] = await db.select().from(decisions).where(eq(decisions.id, done.decision!.id));
    expect(decision).toMatchObject({ status: 'decided', statement: 'Approve the 2027 budget' });
    expect(decision!.rationale).toContain('2 agree, 0 disagree, 0 abstaining of 3 seats');
    const sources = await db
      .select({ kind: decisionSources.kind, refId: decisionSources.refId })
      .from(decisionSources)
      .where(eq(decisionSources.decisionId, decision!.id));
    expect(sources).toEqual([{ kind: 'resolution', refId: made.id }]);
    const late = await answer(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    expect(late.json().error).toBe('not_open');
  });

  test('fails early: one disagree under unanimous, or too many against a majority', async () => {
    const s = await board();
    const one = await proposed(s, s.ana, { rule: 'unanimous' });
    const failed = await answered(s, one.id, s.ben, {
      seatId: s.seats.treasurer.id,
      answer: 'disagree',
    });
    expect(failed.state).toBe('failed');
    expect(failed.decision).toBeNull();
    const two = await proposed(s, s.ana);
    await answered(s, two.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'disagree' });
    const out = await answered(s, two.id, s.cy, {
      seatId: s.seats.secretary.id,
      answer: 'abstain',
    });
    expect(out.state).toBe('failed');
  });

  test('an abstention fails a unanimous resolution', async () => {
    const s = await board();
    const made = await proposed(s, s.ana, { rule: 'unanimous' });
    const done = await answered(s, made.id, s.cy, {
      seatId: s.seats.secretary.id,
      answer: 'abstain',
    });
    expect(done.state).toBe('failed');
  });

  test('a declared seat does not answer, and unanimity leaves it out', async () => {
    const s = await board();
    const made = await proposed(s, s.ana, { rule: 'unanimous' });
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'agree' });
    const declared = await answered(s, made.id, s.ben, {
      seatId: s.seats.treasurer.id,
      declare: true,
      note: 'My firm bids for the work',
    });
    expect(seatOf(declared, s.seats.treasurer.id)).toMatchObject({
      declared: true,
      answer: null,
      declaredNote: 'My firm bids for the work',
    });
    const again = await answer(s, made.id, s.ben, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    expect(again.json().error).toBe('declared_interest');
    await answered(s, made.id, s.ana, { seatId: s.seats.president.id, answer: 'agree' });
    const done = await answered(s, made.id, s.cy, {
      seatId: s.seats.secretary.id,
      answer: 'agree',
    });
    expect(done.state).toBe('passed');
    expect(done.counts).toMatchObject({ agree: 2, declared: 1, needed: 2 });
  });
});

describe('who is told', () => {
  test('the holders of the voting seats, the proposer aside, and the inbox still reads', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    const { db } = await getHarness();
    const told = await db
      .select({ userId: notifications.userId, payload: notifications.payload })
      .from(notifications)
      .where(and(eq(notifications.entityId, made.id), eq(notifications.kind, 'meeting')))
      .orderBy(asc(notifications.userId));
    expect(told.map((row) => row.userId).sort()).toEqual([s.ben.id, s.cy.id].sort());
    expect(parsed(told[0]!.payload)).toMatchObject({
      resolutionId: made.id,
      change: 'resolution_open',
    });
    const inbox = await request('/notifications', { actor: s.ben });
    expect(inbox.statusCode).toBe(200);
    expect(JSON.stringify(inbox.json())).toContain('resolution_open');
  });
});

describe('waiting on you, for Your day', () => {
  test('lists an open one while your seat has not answered, and only for a seat you hold', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    const mine = async (actor: typeof s.ben) =>
      (await request('/me/resolutions', { actor })).json().resolutions as {
        id: string;
        seatName: string;
        workspaceName: string;
      }[];
    expect(await mine(s.ben)).toMatchObject([
      { id: made.id, seatName: 'Treasurer', workspaceName: 'Harbour Trust' },
    ]);
    expect(await mine(s.dee)).toEqual([]);
    expect(await mine(s.guest)).toEqual([]);
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'abstain' });
    expect(await mine(s.ben)).toEqual([]);
    expect((await mine(s.cy)).map((one) => one.id)).toEqual([made.id]);
  });
});
