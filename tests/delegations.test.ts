import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, delegations, seatTerms } from '@robis/database';
import {
  DELEGATION_LIMIT_MAX,
  DELEGATION_SOURCE_MAX,
  DELEGATIONS_KEPT_MAX,
  DELEGATIONS_MAX,
} from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
import {
  board,
  create,
  created,
  daysFrom,
  decision,
  noticesOf,
  oneOf,
  register,
  today,
} from './delegations-fixture.ts';
import {
  type Actor,
  closeHarness,
  createActor,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The register of delegated authority (organization mode): owners and
 * admins add, change and end delegations; every member reads the register,
 * with who holds each one today; guests, agents and strangers take no
 * part. Ending one keeps it, marked ended; one to a person who leaves
 * stays, read as no longer held.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const patch = (ws: string, actor: Actor, id: string, payload: unknown) =>
  request(`${ws}/delegations/${id}`, { method: 'PATCH', actor, payload });

const end = (ws: string, actor: Actor, id: string) =>
  request(`${ws}/delegations/${id}/end`, { method: 'POST', actor });

describe('the register', () => {
  test('is kept by owners and admins, read by every member, and keeps what is ended', async () => {
    const s = await board();
    const spending = await created(s, s.owner, {
      what: 'Approve spending',
      limit: 'up to £5,000 a payment',
      to: { kind: 'seat', seatId: s.treasurer?.id },
      mayPassOn: true,
      sourceText: 'Board meeting 12 March',
    });
    expect(spending).toMatchObject({
      what: 'Approve spending',
      limit: 'up to £5,000 a payment',
      mayPassOn: true,
      sourceText: 'Board meeting 12 March',
      standing: 'in_force',
      endedOn: null,
    });
    const press = await created(s, s.admin, {
      what: 'Speak to the press',
      to: { kind: 'person', userId: s.ben.id },
    });
    expect(press).toMatchObject({
      limit: null,
      mayPassOn: false,
      decision: null,
      sourceText: null,
    });

    const changed = await patch(s.ws, s.admin, press.id, {
      what: 'Speak to the press and radio',
      limit: 'one interview a week',
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().delegation).toMatchObject({
      what: 'Speak to the press and radio',
      limit: 'one interview a week',
    });

    const read = await register(s, s.ana);
    expect(read.canManage).toBe(false);
    expect(read.today).toBe(today());
    expect(read.delegations.map((d) => d.what)).toEqual([
      'Approve spending',
      'Speak to the press and radio',
    ]);
    expect((await register(s, s.admin)).canManage).toBe(true);

    const ended = await end(s.ws, s.owner, spending.id);
    expect(ended.statusCode).toBe(200);
    expect(ended.json().delegation).toMatchObject({ standing: 'ended', endedOn: today() });
    const after = await register(s, s.ben);
    expect(after.delegations.map((d) => [d.what, d.standing])).toEqual([
      ['Speak to the press and radio', 'in_force'],
      ['Approve spending', 'ended'],
    ]);

    const again = await end(s.ws, s.owner, spending.id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('delegation_ended');
    const late = await patch(s.ws, s.owner, spending.id, { what: 'Approve all spending' });
    expect(late.statusCode).toBe(409);
    expect((await oneOf(s, s.owner, spending.id)).what).toBe('Approve spending');
  });

  test('cannot be changed by a member, a guest, an agent or a stranger', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    const made = await created(s, s.owner, {
      what: 'Sign contracts',
      to: { kind: 'person', userId: s.ana.id },
    });
    for (const actor of [s.ana, s.guest]) {
      expect(
        (await create(s, actor, { what: 'Mine', to: { kind: 'person', userId: s.ana.id } }))
          .statusCode,
      ).toBe(403);
      expect((await patch(s.ws, actor, made.id, { what: 'Mine now' })).statusCode).toBe(403);
      expect((await end(s.ws, actor, made.id)).statusCode).toBe(403);
    }
    expect((await patch(s.ws, stranger, made.id, { what: 'Mine now' })).statusCode).toBe(404);
    expect((await end(s.ws, stranger, made.id)).statusCode).toBe(404);
    const byAgent = await request(`${s.ws}/delegations`, {
      method: 'POST',
      headers: s.agent.headers,
      payload: {
        what: 'Bots',
        to: { kind: 'person', userId: s.ana.id },
        startsOn: today(),
        reviewOn: today(),
      },
    });
    expect(byAgent.statusCode).toBe(403);
    const endedByAgent = await request(`${s.ws}/delegations/${made.id}/end`, {
      method: 'POST',
      headers: s.agent.headers,
    });
    expect(endedByAgent.statusCode).toBe(403);
    expect((await oneOf(s, s.owner, made.id)).standing).toBe('in_force');
  });

  test('is read by members and up only, and is not there with organization mode off', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    expect((await request(`${s.ws}/delegations`, { actor: s.guest })).statusCode).toBe(403);
    expect((await request(`${s.ws}/delegations`, { headers: s.agent.headers })).statusCode).toBe(
      403,
    );
    expect((await request(`${s.ws}/delegations`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${s.ws}/delegations`, { actor: s.ana })).statusCode).toBe(200);

    const off = await board({ organization: false, name: 'Plain team' });
    expect((await request(`${off.ws}/delegations`, { actor: off.owner })).statusCode).toBe(404);
    const made = await create(off, off.owner, {
      what: 'Approve',
      to: { kind: 'person', userId: off.ana.id },
    });
    expect(made.statusCode).toBe(404);
  });

  test('needs what is delegated, short words, a holder and days in order', async () => {
    const s = await board();
    const to = { kind: 'person', userId: s.ana.id };
    for (const fields of [
      { what: '', to },
      { what: '   ', to },
      { what: 'x'.repeat(121), to },
      { what: 'Approve', to, limit: 'x'.repeat(DELEGATION_LIMIT_MAX + 1) },
      { what: 'Approve', to, sourceText: 'x'.repeat(DELEGATION_SOURCE_MAX + 1) },
      { what: 'Approve' },
      { what: 'Approve', to: { kind: 'committee', id: s.ana.id } },
      { what: 'Approve', to: { kind: 'seat' } },
      { what: 'Approve', to, startsOn: '2027-02-01', endsOn: '2027-01-31' },
      { what: 'Approve', to, startsOn: 'tomorrow' },
      { what: 'Approve', to, reviewOn: null },
      { what: 'Approve', to, mayPassOn: 'yes' },
    ]) {
      expect((await create(s, s.owner, fields)).statusCode).toBe(400);
    }
    const tidy = await created(s, s.owner, {
      what: '  Approve \n spending  ',
      limit: '   ',
      sourceText: ' AGM  2026 ',
      to,
    });
    expect(tidy).toMatchObject({ what: 'Approve spending', limit: null, sourceText: 'AGM 2026' });
    expect((await patch(s.ws, s.owner, tidy.id, {})).statusCode).toBe(400);
    const backwards = await patch(s.ws, s.owner, tidy.id, { endsOn: daysFrom(today(), -1) });
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error).toBe('bad_days');
  });

  test(`holds at most ${DELEGATIONS_MAX} not yet ended, and an ended one frees its place`, async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(delegations).values(
      Array.from({ length: DELEGATIONS_MAX }, (_, i) => ({
        workspaceId: s.workspace.id,
        what: `Power ${i + 1}`,
        holderKind: 'person' as const,
        personId: s.ana.id,
        startsOn: today(),
        reviewOn: today(),
      })),
    );
    const full = await create(s, s.owner, {
      what: 'One more',
      to: { kind: 'person', userId: s.ana.id },
    });
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('delegations_full');
    await ownerDb
      .update(delegations)
      .set({ endedOn: today() })
      .where(and(eq(delegations.workspaceId, s.workspace.id), eq(delegations.what, 'Power 1')));
    await ownerDb
      .update(delegations)
      .set({ endsOn: '2000-01-01', startsOn: '2000-01-01' })
      .where(and(eq(delegations.workspaceId, s.workspace.id), eq(delegations.what, 'Power 2')));
    const first = await create(s, s.owner, {
      what: 'In place of an ended one',
      to: { kind: 'person', userId: s.ana.id },
    });
    expect(first.statusCode).toBe(201);
    const second = await create(s, s.owner, {
      what: 'In place of a lapsed one',
      to: { kind: 'person', userId: s.ana.id },
    });
    expect(second.statusCode).toBe(201);
    const third = await create(s, s.owner, {
      what: 'Too many again',
      to: { kind: 'person', userId: s.ana.id },
    });
    expect(third.statusCode).toBe(409);
    // One whose end day went by, moved on again, needs a place again.
    const [lapsed] = await ownerDb
      .select({ id: delegations.id })
      .from(delegations)
      .where(and(eq(delegations.workspaceId, s.workspace.id), eq(delegations.what, 'Power 2')));
    await ownerDb
      .update(delegations)
      .set({ endsOn: '2000-01-01', startsOn: '2000-01-01' })
      .where(and(eq(delegations.workspaceId, s.workspace.id), eq(delegations.what, 'Power 3')));
    const revived = await patch(s.ws, s.owner, lapsed?.id ?? '', { endsOn: null });
    expect(revived.statusCode).toBe(200);
    const [again] = await ownerDb
      .select({ id: delegations.id })
      .from(delegations)
      .where(and(eq(delegations.workspaceId, s.workspace.id), eq(delegations.what, 'Power 3')));
    const tooMany = await patch(s.ws, s.owner, again?.id ?? '', { endsOn: null });
    expect(tooMany.statusCode).toBe(409);
    expect(tooMany.json().error).toBe('delegations_full');
  });

  test(`keeps at most ${DELEGATIONS_KEPT_MAX} in all, so ones added already over still count`, async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(delegations).values(
      Array.from({ length: DELEGATIONS_KEPT_MAX }, (_, i) => ({
        workspaceId: s.workspace.id,
        what: `Old power ${i + 1}`,
        holderKind: 'person' as const,
        personId: s.ana.id,
        startsOn: '2000-01-01',
        endsOn: '2000-01-02',
        reviewOn: '2000-01-02',
      })),
    );
    const over = await create(s, s.owner, {
      what: 'Already over',
      to: { kind: 'person', userId: s.ana.id },
      startsOn: '2001-01-01',
      endsOn: '2001-01-02',
    });
    expect(over.statusCode).toBe(409);
    expect(over.json().error).toBe('delegations_full');
  });

  test('is made only to a seat in use here or a member here, on a decision every member reads here', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const theirSeat = other.treasurer?.id;
    const theirDecision = await decision(other, other.owner, 'Their budget');
    const archived = await request(`${s.ws}/seats`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Old post', voting: false },
    });
    const archivedId = archived.json().seat.id as string;
    expect(
      (await request(`${s.ws}/seats/${archivedId}/archive`, { method: 'POST', actor: s.owner }))
        .statusCode,
    ).toBeLessThan(300);
    const refusals: [unknown, string][] = [
      [{ to: { kind: 'seat', seatId: theirSeat } }, 'bad_seat'],
      [{ to: { kind: 'seat', seatId: archivedId } }, 'bad_seat'],
      [{ to: { kind: 'person', userId: s.guest.id } }, 'bad_person'],
      [{ to: { kind: 'person', userId: s.agent.id } }, 'bad_person'],
      [{ to: { kind: 'person', userId: other.ben.id } }, 'bad_person'],
      [{ to: { kind: 'person', userId: s.ana.id }, decisionId: theirDecision.id }, 'bad_decision'],
    ];
    for (const [fields, code] of refusals) {
      const tried = await create(s, s.owner, { what: 'Approve', ...(fields as object) });
      expect(tried.statusCode).toBe(400);
      expect(tried.json().error).toBe(code);
    }
    const ours = await decision(s, s.owner, 'Scheme of delegation');
    const made = await created(s, s.owner, {
      what: 'Approve',
      to: { kind: 'person', userId: s.ana.id },
      decisionId: ours.id,
    });
    expect(made.decision).toEqual({ id: ours.id, key: ours.key, title: 'Scheme of delegation' });
    const moved = await patch(s.ws, s.owner, made.id, { decisionId: theirDecision.id });
    expect(moved.statusCode).toBe(400);
    expect(moved.json().error).toBe('bad_decision');
  });

  test('another workspace’s delegation is not found', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const theirs = await created(other, other.owner, {
      what: 'Approve',
      to: { kind: 'person', userId: other.ana.id },
    });
    expect((await patch(s.ws, s.owner, theirs.id, { what: 'Ours now' })).statusCode).toBe(404);
    expect((await end(s.ws, s.owner, theirs.id)).statusCode).toBe(404);
    expect((await end(s.ws, s.owner, 'not-an-id')).statusCode).toBe(404);
    expect((await oneOf(other, other.owner, theirs.id)).what).toBe('Approve');
  });
});

describe('who holds it today', () => {
  test('a seat’s holder on the day, or vacant when nobody holds it or the term has ended', async () => {
    const s = await board();
    const vacantSeat = await request(`${s.ws}/seats`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Secretary', voting: true },
    });
    const secretary = vacantSeat.json().seat as { id: string };
    const held = await created(s, s.owner, {
      what: 'Approve spending',
      to: { kind: 'seat', seatId: s.treasurer?.id },
    });
    const vacant = await created(s, s.owner, {
      what: 'Keep the minutes',
      to: { kind: 'seat', seatId: secretary.id },
    });
    expect(held.holder).toEqual({
      kind: 'seat',
      seatId: s.treasurer?.id ?? null,
      seatName: 'Treasurer',
      userId: s.ana.id,
      name: 'Ana',
      state: 'held',
    });
    expect(vacant.holder).toMatchObject({
      seatName: 'Secretary',
      userId: null,
      name: null,
      state: 'vacant',
    });

    // The term ended yesterday: the seat is vacant today, and so is its delegation.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(seatTerms)
      .set({ endsOn: daysFrom(today(), -1) })
      .where(and(eq(seatTerms.seatId, s.treasurer?.id ?? ''), eq(seatTerms.userId, s.ana.id)));
    expect((await oneOf(s, s.ben, held.id)).holder).toMatchObject({ state: 'vacant', name: null });

    // The next holder holds it from their first day, with no change to the delegation.
    const term = await request(`${s.ws}/seats/${s.treasurer?.id}/terms`, {
      method: 'POST',
      actor: s.owner,
      payload: { userId: s.ben.id, startsOn: today() },
    });
    expect(term.statusCode).toBe(201);
    expect((await oneOf(s, s.ana, held.id)).holder).toMatchObject({
      state: 'held',
      userId: s.ben.id,
      name: 'Ben',
    });
  });

  test('a person who leaves or is removed: the delegation stays, read as no longer held', async () => {
    const s = await board();
    const toAna = await created(s, s.owner, {
      what: 'Approve spending',
      to: { kind: 'person', userId: s.ana.id },
    });
    const toBen = await created(s, s.owner, {
      what: 'Speak to the press',
      to: { kind: 'person', userId: s.ben.id },
    });
    expect(toAna.holder).toMatchObject({
      kind: 'person',
      userId: s.ana.id,
      name: 'Ana',
      state: 'held',
    });

    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    const left = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.ben });
    expect(left.statusCode).toBe(204);

    const read = await register(s, s.admin);
    expect(read.delegations.map((d) => [d.id, d.holder])).toEqual([
      [
        toAna.id,
        { kind: 'person', seatId: null, seatName: null, userId: null, name: null, state: 'left' },
      ],
      [
        toBen.id,
        { kind: 'person', seatId: null, seatName: null, userId: null, name: null, state: 'left' },
      ],
    ]);
    expect(read.delegations.every((d) => d.standing === 'in_force')).toBe(true);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ personId: delegations.personId })
      .from(delegations)
      .where(eq(delegations.workspaceId, s.workspace.id))
      .orderBy(asc(delegations.createdAt));
    expect(rows.map((row) => row.personId)).toEqual([s.ana.id, s.ben.id]);
  });
});

describe('where it stands', () => {
  test('in force, not yet started, or ended by its end day or by someone ending it, in that order', async () => {
    const s = await board();
    const day = today();
    const to = { kind: 'person', userId: s.ana.id };
    const later = await created(s, s.owner, { what: 'C later', to, startsOn: daysFrom(day, 10) });
    const past = await created(s, s.owner, {
      what: 'D past',
      to,
      startsOn: daysFrom(day, -30),
      endsOn: daysFrom(day, -1),
      reviewOn: daysFrom(day, -5),
    });
    const lastDay = await created(s, s.owner, { what: 'B ends today', to, endsOn: day });
    const due = await created(s, s.owner, { what: 'A review due', to, reviewOn: day });
    const stopped = await created(s, s.owner, { what: 'E stopped', to, reviewOn: day });
    expect((await end(s.ws, s.owner, stopped.id)).statusCode).toBe(200);

    const read = await register(s, s.ana);
    expect(read.delegations.map((d) => [d.what, d.standing, d.reviewDue])).toEqual([
      ['A review due', 'in_force', true],
      ['B ends today', 'in_force', false],
      ['C later', 'not_started', false],
      ['D past', 'ended', false],
      ['E stopped', 'ended', false],
    ]);
    expect(read.delegations.map((d) => d.id)).toEqual([
      due.id,
      lastDay.id,
      later.id,
      past.id,
      stopped.id,
    ]);
    // An end day passed is not an ending: it can still be moved on.
    const extended = await patch(s.ws, s.owner, past.id, { endsOn: daysFrom(day, 30) });
    expect(extended.statusCode).toBe(200);
    expect(extended.json().delegation.standing).toBe('in_force');
  });
});

describe('the notice', () => {
  test('goes to the person named, or the seat’s holder today, never the one who made it', async () => {
    const s = await board();
    const toBen = await created(s, s.admin, {
      what: 'Speak to the press',
      to: { kind: 'person', userId: s.ben.id },
    });
    await created(s, s.owner, {
      what: 'Approve spending',
      to: { kind: 'seat', seatId: s.treasurer?.id },
    });
    await created(s, s.admin, {
      what: 'Hold the keys',
      to: { kind: 'person', userId: s.admin.id },
    });

    expect(await noticesOf(s.ben.id)).toEqual([
      {
        actorId: s.admin.id,
        delegationId: toBen.id,
        title: 'Speak to the press',
        change: 'delegation_to_you',
      },
    ]);
    expect((await noticesOf(s.ana.id)).map((n) => n.title)).toEqual(['Approve spending']);
    expect(await noticesOf(s.admin.id)).toEqual([]);
    expect(await noticesOf(s.owner.id)).toEqual([]);

    // Other changes tell nobody; made to someone new, they are told.
    expect((await patch(s.ws, s.owner, toBen.id, { limit: 'one a week' })).statusCode).toBe(200);
    expect(await noticesOf(s.ben.id)).toHaveLength(1);
    expect(
      (await patch(s.ws, s.owner, toBen.id, { to: { kind: 'person', userId: s.ana.id } }))
        .statusCode,
    ).toBe(200);
    expect((await noticesOf(s.ana.id)).map((n) => n.title)).toEqual([
      'Approve spending',
      'Speak to the press',
    ]);
    const inbox = await request('/notifications', { actor: s.ben });
    expect(inbox.json().notifications.map((n: { kind: string }) => n.kind)).toEqual(['delegation']);
  });
});

describe('the trail', () => {
  test('names what is delegated, never its limit or source', async () => {
    const s = await board();
    const made = await created(s, s.owner, {
      what: 'Approve spending',
      limit: 'up to £5,000',
      sourceText: 'Board meeting 12 March',
      to: { kind: 'seat', seatId: s.treasurer?.id },
    });
    await patch(s.ws, s.admin, made.id, { limit: 'up to £9,000', mayPassOn: true });
    await end(s.ws, s.owner, made.id);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, s.workspace.id),
          like(auditEvents.eventType, 'delegation.%'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((row) => [row.eventType, JSON.parse(row.payload)])).toEqual([
      ['delegation.added', { what: 'Approve spending' }],
      ['delegation.changed', { what: 'Approve spending', fields: ['limit', 'mayPassOn'] }],
      ['delegation.ended', { what: 'Approve spending', on: today() }],
    ]);
    const words = JSON.stringify(trail);
    expect(words).not.toContain('£');
    expect(words).not.toContain('March');
  });
});
