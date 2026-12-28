import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { checkinRatings, checkinResponses, checkinRounds, workspaceMembers } from '@robis/database';
import { and, eq, isNotNull } from 'drizzle-orm';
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
 * Your own view beside your teammates’, and rater practice. Each person
 * answers the check in question about themselves too: kept on their own
 * answer, apart from the ratings, never counted among them in results,
 * the observer’s team counts or the account copy, and shown back only to
 * them, beside their teammates’ counts once there are enough. Practice
 * keeps only whether a person did it, per workspace.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
type Answer = 'yes' | 'partly' | 'no';
type Rating = { rateeId: string; answer: Answer; note: string | null };

async function team() {
  const owner = await createActor('Olive Owner');
  const ada = await createActor('Adaline Raterone');
  const ben = await createActor('Benedict Ratee');
  const cy = await createActor('Cyrus Ratertwo');
  const di = await createActor('Dinah Raterthree');
  const gus = await createActor('Gustav Guest');
  const workspace = await createWorkspace(owner);
  for (const person of [ada, ben, cy, di]) await addMember(owner, workspace.id, person, 'MEMBER');
  await addMember(owner, workspace.id, gus, 'GUEST');
  return { owner, ada, ben, cy, di, gus, workspace, ws: `/workspaces/${workspace.id}` };
}

async function makeRound(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const opensAt = new Date(Date.now() - HOUR);
  const [round] = await ownerDb
    .insert(checkinRounds)
    .values({
      workspaceId,
      opensOn: opensAt.toISOString().slice(0, 10),
      opensAt,
      closesAt: new Date(Date.now() + 24 * HOUR),
    })
    .returning({ id: checkinRounds.id });
  return round!.id;
}

async function closeRound(roundId: string) {
  const { ownerDb } = await getHarness();
  const opensAt = new Date(Date.now() - 2 * HOUR);
  await ownerDb
    .update(checkinRounds)
    .set({ opensAt, closesAt: new Date(opensAt.getTime() + HOUR), closedAt: new Date() })
    .where(eq(checkinRounds.id, roundId));
}

function answer(
  actor: Actor,
  ws: string,
  roundId: string,
  ratings: Rating[],
  selfAnswer: Answer | null,
) {
  return request(`${ws}/checkins/${roundId}/answer`, {
    method: 'PUT',
    actor,
    payload: { did: 'Wrote the brief', blockedBy: '', ratings, selfAnswer },
  });
}

const results = async (actor: Actor, ws: string) =>
  request(`${ws}/checkins/results`, { actor }).then((reply) => reply.json());

describe('your own answer', () => {
  test('is kept on your answer, apart from the ratings, and is never counted among them', async () => {
    const { ada, ben, cy, di, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    const sent = await answer(
      ben,
      ws,
      roundId,
      [{ rateeId: ada.id, answer: 'no', note: null }],
      'partly',
    );
    expect(sent.statusCode).toBe(200);
    expect(sent.json().answer.selfAnswer).toBe('partly');
    const given: Answer[] = ['yes', 'yes', 'partly'];
    for (const [at, rater] of [ada, cy, di].entries()) {
      const rated = [{ rateeId: ben.id, answer: given[at]!, note: null }];
      expect((await answer(rater, ws, roundId, rated, 'yes')).statusCode).toBe(200);
    }

    const { ownerDb } = await getHarness();
    // Not a rating: nobody rates themselves, even through their own answer.
    const ratings = await ownerDb
      .select()
      .from(checkinRatings)
      .where(eq(checkinRatings.roundId, roundId));
    expect(ratings).toHaveLength(4);
    expect(ratings.some((row) => row.raterId === row.rateeId)).toBe(false);
    const [mine] = await ownerDb
      .select({ selfAnswer: checkinResponses.selfAnswer })
      .from(checkinResponses)
      .where(and(eq(checkinResponses.roundId, roundId), eq(checkinResponses.userId, ben.id)));
    expect(mine?.selfAnswer).toBe('partly');

    const open = (await request(`${ws}/checkins`, { actor: ben })).json();
    expect(open.answer.selfAnswer).toBe('partly');

    await closeRound(roundId);
    const seen = await results(ben, ws);
    // Three teammates’ ratings, not four: their own answer is beside the counts, not in them.
    expect(seen.result.counts).toEqual({ yes: 2, partly: 1, no: 0 });
    expect(seen.self).toEqual({ answer: 'partly', verdict: 'higher' });

    // The account copy: your own answer with your answers, never in what teammates said.
    const copy = (
      await request('/me/export', {
        method: 'POST',
        actor: ben,
        payload: { password: ACTOR_PASSWORD },
      })
    ).json();
    expect(copy.checkinAnswers).toEqual([expect.objectContaining({ selfAnswer: 'partly' })]);
    expect(copy.checkinResults).toEqual([
      expect.objectContaining({
        result: expect.objectContaining({ counts: { yes: 2, partly: 1, no: 0 } }),
      }),
    ]);
  });

  /** An answer sent with no self answer at all, as an older client or a queued answer sends it. */
  const withoutSelf = (actor: Actor, ws: string, roundId: string, did: string) =>
    request(`${ws}/checkins/${roundId}/answer`, {
      method: 'PUT',
      actor,
      payload: { did, blockedBy: '', ratings: [] },
    });

  test('a value sets it, and a new value replaces it', async () => {
    const { ben, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    expect((await answer(ben, ws, roundId, [], 'yes')).json().answer.selfAnswer).toBe('yes');
    expect((await answer(ben, ws, roundId, [], 'no')).json().answer.selfAnswer).toBe('no');
  });

  test('null clears it', async () => {
    const { ben, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    await answer(ben, ws, roundId, [], 'partly');
    const cleared = await answer(ben, ws, roundId, [], null);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().answer.selfAnswer).toBeNull();
  });

  test('left out, it is kept as stored, and a first answer without it has none', async () => {
    const { ben, cy, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    await answer(ben, ws, roundId, [], 'partly');
    const edited = await withoutSelf(ben, ws, roundId, 'Edited from an older tab');
    expect(edited.statusCode).toBe(200);
    expect(edited.json().answer).toMatchObject({
      did: 'Edited from an older tab',
      selfAnswer: 'partly',
    });
    const first = await withoutSelf(cy, ws, roundId, 'First answer');
    expect(first.json().answer.selfAnswer).toBeNull();
  });

  test('only yes, partly or no', async () => {
    const { ben, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    const refused = await request(`${ws}/checkins/${roundId}/answer`, {
      method: 'PUT',
      actor: ben,
      payload: { did: 'x', blockedBy: '', ratings: [], selfAnswer: 'brilliant' },
    });
    expect(refused.statusCode).toBe(400);
  });
});

describe('the comparison', () => {
  test('each person sees only their own answer beside their own counts', async () => {
    const { ada, ben, cy, di, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    const everyone = [ada, ben, cy, di];
    const own: Record<string, Answer> = {
      [ada.id]: 'no',
      [ben.id]: 'partly',
      [cy.id]: 'yes',
      [di.id]: 'yes',
    };
    for (const rater of everyone) {
      const ratings = everyone
        .filter((ratee) => ratee.id !== rater.id)
        .map((ratee) => ({ rateeId: ratee.id, answer: 'yes' as const, note: null }));
      await answer(rater, ws, roundId, ratings, own[rater.id]!);
    }
    await closeRound(roundId);
    for (const person of everyone) {
      const seen = await results(person, ws);
      expect(seen.result.counts).toEqual({ yes: 3, partly: 0, no: 0 });
      expect(seen.self.answer).toBe(own[person.id]);
    }
    expect((await results(ada, ws)).self.verdict).toBe('higher');
    expect((await results(cy, ws)).self.verdict).toBe('same');
  });

  test('a guest sees no results at all, and so no one’s comparison', async () => {
    const { gus, ws } = await team();
    const refused = await request(`${ws}/checkins/results`, { actor: gus });
    expect(refused.statusCode).toBe(403);
  });

  test('below the minimum, only your own answer: no counts and no line', async () => {
    const { ada, ben, cy, workspace, ws } = await team();
    const roundId = await makeRound(workspace.id);
    await answer(ben, ws, roundId, [], 'yes');
    for (const rater of [ada, cy]) {
      await answer(rater, ws, roundId, [{ rateeId: ben.id, answer: 'no', note: 'Two only' }], null);
    }
    await closeRound(roundId);
    const reply = await request(`${ws}/checkins/results`, { actor: ben });
    expect(reply.json().result).toEqual({ state: 'few' });
    expect(reply.json().self).toEqual({ answer: 'yes', verdict: null });
    expect(reply.body).not.toContain('Two only');
    expect(reply.body).not.toContain('lower');
  });

  test('no round over yet: nothing to compare', async () => {
    const { ben, ws } = await team();
    expect(await results(ben, ws)).toEqual({
      round: null,
      result: null,
      previous: null,
      moved: null,
      self: null,
    });
  });

  test('another workspace’s rounds never show here', async () => {
    const { owner, ada, ben, cy, di, workspace, ws } = await team();
    const other = await createWorkspace(owner);
    await addMember(owner, other.id, ben, 'MEMBER');
    const roundId = await makeRound(workspace.id);
    await answer(ben, ws, roundId, [], 'no');
    for (const rater of [ada, cy, di]) {
      await answer(rater, ws, roundId, [{ rateeId: ben.id, answer: 'yes', note: null }], null);
    }
    await closeRound(roundId);
    const elsewhere = `/workspaces/${other.id}`;
    expect((await results(ben, elsewhere)).self).toBeNull();
    // A round is answered only through its own workspace.
    const crossed = await answer(ben, elsewhere, roundId, [], 'yes');
    expect(crossed.statusCode).toBe(404);
    expect((await results(ben, ws)).self).toEqual({ answer: 'no', verdict: 'higher' });
  });
});

describe('rater practice', () => {
  test('done is kept per person and per workspace, and can be done again', async () => {
    const { owner, ada, ben, ws } = await team();
    const other = await createWorkspace(owner);
    await addMember(owner, other.id, ada, 'MEMBER');
    expect((await request(`${ws}/checkins`, { actor: ada })).json().practised).toBe(false);

    const done = await request(`${ws}/checkins/practice`, {
      method: 'PUT',
      actor: ada,
      payload: {},
    });
    expect(done.statusCode).toBe(200);
    expect(done.json() as unknown).toEqual({ practised: true });
    const again = await request(`${ws}/checkins/practice`, {
      method: 'PUT',
      actor: ada,
      payload: {},
    });
    expect(again.statusCode).toBe(200);

    expect((await request(`${ws}/checkins`, { actor: ada })).json().practised).toBe(true);
    expect((await request(`${ws}/checkins`, { actor: ben })).json().practised).toBe(false);
    const elsewhere = await request(`/workspaces/${other.id}/checkins`, { actor: ada });
    expect(elsewhere.json().practised).toBe(false);

    const { ownerDb } = await getHarness();
    const marked = await ownerDb
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(isNotNull(workspaceMembers.checkinPractisedAt));
    // Only that it was done, for that person in that workspace.
    expect(marked).toEqual([{ userId: ada.id }]);
    // Practice answers are never sent, so none become ratings.
    expect(await ownerDb.select().from(checkinRatings)).toHaveLength(0);
  });

  test('guests and agents do not practise', async () => {
    const { owner, gus, workspace, ws } = await team();
    const byGuest = await request(`${ws}/checkins/practice`, {
      method: 'PUT',
      actor: gus,
      payload: {},
    });
    expect(byGuest.statusCode).toBe(403);
    const made = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Note taker', role: 'MEMBER' },
    });
    const secret = made.json().token.secret as string;
    const byAgent = await request(`${ws}/checkins/practice`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${secret}` },
      payload: {},
    });
    expect(byAgent.statusCode).toBe(403);
  });
});
