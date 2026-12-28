import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  checkinRatings,
  checkinResponses,
  checkinRounds,
  notifications,
  workspaces,
} from '@robis/database';
import { roundWindow } from '@robis/shared';
import { runCheckinRounds } from '@robis/worker/checkin-rounds';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Team check ins (D1 to D3): admins set the schedule; the worker opens and
 * closes rounds on the workspace's clock and tells the team once; members
 * answer, and guests and agents cannot; an answer sent twice with one key
 * lands once; and a ratee sees their ratings only as counts with notes,
 * from three ratings, with no route ever naming who gave which.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;

async function team() {
  const owner = await createActor('Olive Owner');
  const ada = await createActor('Adaline Raterone');
  const ben = await createActor('Benedict Ratee');
  const cy = await createActor('Cyrus Ratertwo');
  const di = await createActor('Dinah Raterthree');
  const gus = await createActor('Gustav Guest');
  const workspace = await createWorkspace(owner);
  for (const person of [ada, ben, cy, di]) {
    await addMember(owner, workspace.id, person, 'MEMBER');
  }
  await addMember(owner, workspace.id, gus, 'GUEST');
  return { owner, ada, ben, cy, di, gus, workspace, ws: `/workspaces/${workspace.id}` };
}

async function createAgent(admin: Actor, workspaceId: string) {
  const made = await request(`/workspaces/${workspaceId}/agents`, {
    method: 'POST',
    actor: admin,
    payload: { name: 'Note taker', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().token.secret as string;
}

/** A round open now (the routes read the real clock), or one already over. */
async function makeRound(workspaceId: string, { over = false } = {}) {
  const { ownerDb } = await getHarness();
  const now = Date.now();
  const opensAt = new Date(now - HOUR);
  const closesAt = new Date(over ? now - HOUR / 2 : now + 24 * HOUR);
  const [round] = await ownerDb
    .insert(checkinRounds)
    .values({
      workspaceId,
      opensOn: opensAt.toISOString().slice(0, 10),
      opensAt,
      closesAt,
    })
    .returning({ id: checkinRounds.id });
  return round!.id;
}

/**
 * End a round now, as the worker does once it is past its end, moved
 * `daysBack` days into the past so the next round can open today.
 */
async function closeRound(roundId: string, daysBack = 0) {
  const { ownerDb } = await getHarness();
  const opensAt = new Date(Date.now() - daysBack * 24 * HOUR - 2 * HOUR);
  await ownerDb
    .update(checkinRounds)
    .set({
      opensAt,
      opensOn: opensAt.toISOString().slice(0, 10),
      closesAt: new Date(opensAt.getTime() + HOUR),
      closedAt: new Date(),
    })
    .where(eq(checkinRounds.id, roundId));
}

type Rating = { rateeId: string; answer: 'yes' | 'partly' | 'no'; note: string | null };

function answer(
  actor: Actor,
  ws: string,
  roundId: string,
  ratings: Rating[] = [],
  headers: Record<string, string> = {},
) {
  return request(`${ws}/checkins/${roundId}/answer`, {
    method: 'PUT',
    actor,
    headers,
    payload: { did: 'Wrote the brief', blockedBy: 'Waiting on access', ratings },
  });
}

describe('settings', () => {
  test('admins set the schedule; members, guests and agents cannot', async () => {
    const { owner, ada, gus, workspace, ws } = await team();
    const body = { everyWeeks: 4, weekday: 1, timeZone: 'Europe/Madrid' };
    for (const actor of [ada, gus]) {
      const refused = await request(`${ws}/checkins/settings`, {
        method: 'PUT',
        actor,
        payload: body,
      });
      expect(refused.statusCode).toBe(403);
    }
    const secret = await createAgent(owner, workspace.id);
    const byAgent = await request(`${ws}/checkins/settings`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${secret}` },
      payload: body,
    });
    expect(byAgent.statusCode).toBe(403);

    const set = await request(`${ws}/checkins/settings`, {
      method: 'PUT',
      actor: owner,
      payload: body,
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().settings).toMatchObject({
      everyWeeks: 4,
      weekday: 1,
      timeZone: 'Europe/Madrid',
    });
    expect(set.json().settings.nextOpensOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // The moment it opens comes too, so a reader is told the time on their own clock.
    const waiting = (await request(`${ws}/checkins`, { actor: ada })).json();
    if (!waiting.round) {
      expect(waiting.nextOpensOn).toBe(set.json().settings.nextOpensOn);
      expect(new Date(waiting.nextOpensAt).getTime()).toBe(
        roundWindow(waiting.nextOpensOn, 'Europe/Madrid').opensAt.getTime(),
      );
    }
    const seen = await request(ws, { actor: ada });
    expect(seen.json().workspace.checkinEveryWeeks).toBe(4);

    const odd = await request(`${ws}/checkins/settings`, {
      method: 'PUT',
      actor: owner,
      payload: { ...body, timeZone: 'Not/AZone' },
    });
    expect(odd.statusCode).toBe(400);
    expect(odd.json().error).toBe('bad_time_zone');
  });

  test('turning check ins off closes the open round and keeps its answers', async () => {
    const { owner, ada, workspace, ws } = await team();
    await request(`${ws}/checkins/settings`, {
      method: 'PUT',
      actor: owner,
      payload: { everyWeeks: 2, weekday: 3, timeZone: 'UTC' },
    });
    const roundId = await makeRound(workspace.id);
    expect((await answer(ada, ws, roundId)).statusCode).toBe(200);
    const off = await request(`${ws}/checkins/settings`, {
      method: 'PUT',
      actor: owner,
      payload: { everyWeeks: null, weekday: 3, timeZone: 'UTC' },
    });
    expect(off.json().settings).toMatchObject({ everyWeeks: null, nextOpensOn: null });
    const now = (await request(`${ws}/checkins`, { actor: ada })).json();
    expect(now).toMatchObject({ on: false, round: null });
    expect((await answer(ada, ws, roundId)).statusCode).toBe(409);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(checkinResponses).where(eq(checkinResponses.roundId, roundId)),
    ).toHaveLength(1);
  });
});

describe('rounds', () => {
  test('the worker opens a round at nine on the workspace’s clock, tells the team once, and closes it', async () => {
    const { owner, ada, gus, workspace } = await team();
    const { ownerDb, workerDb } = await getHarness();
    await ownerDb
      .update(workspaces)
      .set({
        checkinEveryWeeks: 4,
        checkinWeekday: 1,
        checkinTimeZone: 'Europe/Madrid',
        checkinSince: '2027-03-01',
      })
      .where(eq(workspaces.id, workspace.id));

    // Monday 1 March 2027: 08:59 in Madrid is 07:59 UTC.
    await runCheckinRounds(workerDb, new Date('2027-03-01T07:59:00Z'));
    expect(await ownerDb.select().from(checkinRounds)).toHaveLength(0);
    await runCheckinRounds(workerDb, new Date('2027-03-01T08:00:00Z'));
    await runCheckinRounds(workerDb, new Date('2027-03-01T09:00:00Z'));
    const rounds = await ownerDb.select().from(checkinRounds);
    expect(rounds).toHaveLength(1);
    expect(rounds[0]).toMatchObject({ opensOn: '2027-03-01', closedAt: null });
    expect(rounds[0]!.closesAt.toISOString()).toBe('2027-03-05T23:00:00.000Z');

    const told = await ownerDb
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(eq(notifications.kind, 'checkin_open'));
    const ids = told.map((row) => row.userId).sort();
    expect(ids).toContain(owner.id);
    expect(ids).toContain(ada.id);
    expect(ids).not.toContain(gus.id);
    expect(new Set(ids).size).toBe(ids.length);

    // Past its end it closes; nothing new opens until four weeks on.
    await runCheckinRounds(workerDb, new Date('2027-03-05T23:00:00Z'));
    const [closed] = await ownerDb.select().from(checkinRounds);
    expect(closed!.closedAt).not.toBeNull();
    await runCheckinRounds(workerDb, new Date('2027-03-15T08:30:00Z'));
    expect(await ownerDb.select().from(checkinRounds)).toHaveLength(1);
    await runCheckinRounds(workerDb, new Date('2027-03-29T08:30:00Z'));
    expect(await ownerDb.select().from(checkinRounds)).toHaveLength(2);
  });
});

describe('answering', () => {
  test('a member answers and changes it; a guest and an agent cannot answer or read', async () => {
    const { owner, ada, ben, gus, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    for (const path of [`${ws}/checkins`, `${ws}/checkins/results`]) {
      expect((await request(path, { actor: gus })).statusCode).toBe(403);
    }
    expect((await answer(gus, ws, roundId)).statusCode).toBe(403);

    const secret = await createAgent(owner, workspace.id);
    const agent = { authorization: `Bearer ${secret}` };
    expect((await request(`${ws}/checkins`, { headers: agent })).statusCode).toBe(403);
    expect((await request(`${ws}/checkins/results`, { headers: agent })).statusCode).toBe(403);
    const byAgent = await request(`${ws}/checkins/${roundId}/answer`, {
      method: 'PUT',
      headers: agent,
      payload: { did: 'Ran', blockedBy: '', ratings: [] },
    });
    expect(byAgent.statusCode).toBe(403);

    const sent = await answer(ada, ws, roundId, [
      { rateeId: ben.id, answer: 'yes', note: ' Great ' },
    ]);
    expect(sent.statusCode).toBe(200);
    expect(sent.json().answer).toMatchObject({
      did: 'Wrote the brief',
      ratings: [{ rateeId: ben.id, answer: 'yes', note: 'Great' }],
    });
    const changed = await answer(ada, ws, roundId, [
      { rateeId: ben.id, answer: 'partly', note: null },
    ]);
    expect(changed.json().answer.ratings).toEqual([
      { rateeId: ben.id, answer: 'partly', note: null },
    ]);
    const mine = (await request(`${ws}/checkins`, { actor: ada })).json();
    expect(mine.round.id).toBe(roundId);
    expect(mine.answer.ratings).toHaveLength(1);
    expect(mine.coversFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('only teammates in the team are rated, each once, and never yourself', async () => {
    const { ada, ben, gus, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    const tries: [Rating[], string][] = [
      [[{ rateeId: ada.id, answer: 'yes', note: null }], 'self'],
      [[{ rateeId: gus.id, answer: 'yes', note: null }], 'not_teammate'],
      [
        [
          { rateeId: ben.id, answer: 'yes', note: null },
          { rateeId: ben.id, answer: 'no', note: null },
        ],
        'twice',
      ],
    ];
    for (const [ratings, error] of tries) {
      const refused = await answer(ada, ws, roundId, ratings);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe(error);
    }
  });

  test('an answer sent twice with one Idempotency-Key lands once', async () => {
    const { ada, ben, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    const key = { 'idempotency-key': 'checkin-offline-1' };
    const rated: Rating[] = [{ rateeId: ben.id, answer: 'no', note: 'Missed the deadline' }];
    const first = await answer(ada, ws, roundId, rated, key);
    const again = await answer(ada, ws, roundId, rated, key);
    expect(first.statusCode).toBe(200);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(checkinRatings).where(eq(checkinRatings.roundId, roundId)),
    ).toHaveLength(1);
    const answered = await ownerDb
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.entityId, roundId), eq(auditEvents.eventType, 'checkin.answered')));
    expect(answered).toHaveLength(1);
    // The trail says someone answered, never what they said or about whom.
    expect(JSON.parse(answered[0]!.payload as unknown as string)).toEqual({});
  });

  test('a round that is over takes no answers', async () => {
    const { ada, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id, { over: true });
    const late = await answer(ada, ws, roundId);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('round_closed');
  });
});

describe('results', () => {
  test('no route returns a rater’s id or name to the person rated', async () => {
    const { ada, ben, cy, di, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    const raters = [ada, cy, di];
    const answers: Rating['answer'][] = ['yes', 'yes', 'partly'];
    for (const [at, rater] of raters.entries()) {
      const note = at === 0 ? null : `Note ${at}`;
      const rated = await answer(rater, ws, roundId, [
        { rateeId: ben.id, answer: answers[at]!, note },
      ]);
      expect(rated.statusCode).toBe(200);
    }

    // While the round is open, nothing about it is shown at all.
    const open = (await request(`${ws}/checkins/results`, { actor: ben })).json();
    expect(open).toEqual({ round: null, result: null, previous: null, moved: null, self: null });

    await closeRound(roundId);
    const results = await request(`${ws}/checkins/results`, { actor: ben });
    expect(results.json().result).toEqual({
      state: 'shown',
      counts: { yes: 2, partly: 1, no: 0 },
      notes: [
        { answer: 'yes', note: 'Note 1' },
        { answer: 'partly', note: 'Note 2' },
      ],
    });

    const seen = [
      results.body,
      (await request(`${ws}/checkins`, { actor: ben })).body,
      (await request('/notifications', { actor: ben })).body,
      (
        await request('/me/export', {
          method: 'POST',
          actor: ben,
          payload: { password: ACTOR_PASSWORD },
        })
      ).body,
    ];
    for (const body of seen) {
      for (const rater of raters) {
        expect(body).not.toContain(rater.id);
        expect(body).not.toContain(rater.name);
      }
    }
    const copy = JSON.parse(seen[3]!);
    expect(copy.checkinResults).toEqual([
      expect.objectContaining({ result: expect.objectContaining({ state: 'shown' }) }),
    ]);
  });

  test('fewer than three raters shows only that teammates answered; counts move between rounds', async () => {
    const { ada, ben, cy, di, workspace, ws } = await team();
    const first = await makeRound(workspace.id);
    for (const rater of [ada, cy, di]) {
      await answer(rater, ws, first, [{ rateeId: ben.id, answer: 'no', note: null }]);
    }
    await closeRound(first, 56);
    const second = await makeRound(workspace.id);
    for (const rater of [ada, cy, di]) {
      await answer(rater, ws, second, [{ rateeId: ben.id, answer: 'yes', note: null }]);
    }
    await closeRound(second, 28);
    const moved = (await request(`${ws}/checkins/results`, { actor: ben })).json();
    expect(moved.result.counts).toEqual({ yes: 3, partly: 0, no: 0 });
    expect(moved.moved).toEqual({ yes: 3, partly: 0, no: -3 });
    expect(moved.previous.opensOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const third = await makeRound(workspace.id);
    for (const rater of [ada, cy]) {
      await answer(rater, ws, third, [{ rateeId: ben.id, answer: 'no', note: 'Two only' }]);
    }
    await closeRound(third);
    const few = await request(`${ws}/checkins/results`, { actor: ben });
    expect(few.json().result).toEqual({ state: 'few' });
    expect(few.json().moved).toBeNull();
    expect(few.body).not.toContain('Two only');
  });
});

describe('keeping and clearing', () => {
  test('only an owner clears every answer; an admin cannot', async () => {
    const { owner, ada, ben, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    await answer(ada, ws, roundId, [{ rateeId: ben.id, answer: 'yes', note: null }]);
    const admin = await createActor('Adam Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');
    const byAdmin = await request(`${ws}/checkins/answers`, { method: 'DELETE', actor: admin });
    expect(byAdmin.statusCode).toBe(403);
    const cleared = await request(`${ws}/checkins/answers`, { method: 'DELETE', actor: owner });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json() as unknown).toEqual({ answers: 1, ratings: 1 });
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(checkinResponses)).toHaveLength(0);
    // The round stays open for new answers.
    expect((await answer(ada, ws, roundId)).statusCode).toBe(200);
  });

  test('deleting your account takes your answers and every rating you gave or were given', async () => {
    const { ada, ben, cy, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    await answer(ada, ws, roundId, [{ rateeId: ben.id, answer: 'yes', note: 'Kind words' }]);
    await answer(cy, ws, roundId, [{ rateeId: ada.id, answer: 'no', note: null }]);
    await answer(ben, ws, roundId, [{ rateeId: cy.id, answer: 'partly', note: null }]);
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: ada,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(checkinResponses).where(eq(checkinResponses.userId, ada.id)),
    ).toHaveLength(0);
    const left = await ownerDb.select().from(checkinRatings);
    expect(left.map((row) => [row.raterId, row.rateeId])).toEqual([[ben.id, cy.id]]);
  });
});
