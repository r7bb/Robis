import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  meetings,
  motionBallots,
  motions,
  motionTotals,
  motionVotes,
  seatTerms,
  workspaceMembers,
} from '@robis/database';
import { seatToday } from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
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
 * Motions and votes (organization mode, O4). Holders of voting seats move,
 * second and vote; the meeting's organiser chairs it (or an admin), marks
 * who is present, opens debate, calls the vote and closes it. Without
 * quorum the vote is refused. A secret ballot keeps who has voted apart
 * from what was chosen, and with fewer than three votes shows no numbers.
 * An amendment adopted rewrites its motion; an adopted motion becomes a
 * decided decision owned by the seat that moved it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Board = {
  motions: Motion[];
  present: { userId: string; name: string }[];
  quorum: { votingSeats: number; present: number; needed: number; met: boolean };
  you: { chair: boolean; seats: { id: string; name: string }[]; present: boolean };
};

type Motion = {
  id: string;
  parentMotionId: string | null;
  text: string;
  originalText: string;
  state: string;
  method: string | null;
  movedBy: { seatId: string | null; seatName: string | null };
  secondedBy: { seatId: string | null } | null;
  result: {
    adopted: boolean;
    totals: { yes: number; no: number; abstain: number } | null;
    tooFew: boolean;
  } | null;
  rollCall: { seatId: string; seatName: string; vote: string }[] | null;
  votedCount: number | null;
  yourSeatsVoted: string[];
  decision: { id: string; key: string } | null;
};

async function addSeat(ws: string, owner: Actor, name: string, voting: boolean, holder: Actor) {
  const made = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name, voting },
  });
  expect(made.statusCode).toBe(201);
  const seat = made.json().seat as { id: string; name: string };
  const term = await request(`${ws}/seats/${seat.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: holder.id },
  });
  expect(term.statusCode).toBe(201);
  return seat;
}

/**
 * A student senate: three voting seats (President, Treasurer, Secretary),
 * a seat that does not vote (Historian), a member with no seat who
 * organises the meeting, a guest, an observer, an agent and a stranger.
 */
async function senate() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Senate');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const chair = await createActor('Chair');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const cy = await createActor('Cy');
  const dee = await createActor('Dee');
  const guest = await createActor('Guest');
  const watcher = await createActor('Advisor');
  const stranger = await createActor('Stranger');
  for (const member of [chair, ana, ben, cy, dee]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  await addMember(owner, workspace.id, guest, 'GUEST');
  await addMember(owner, workspace.id, watcher, 'GUEST');
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(workspaceMembers)
    .set({ observerSince: new Date() })
    .where(
      and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, watcher.id)),
    );

  const president = await addSeat(ws, owner, 'President', true, ana);
  const treasurer = await addSeat(ws, owner, 'Treasurer', true, ben);
  const secretary = await addSeat(ws, owner, 'Secretary', true, cy);
  const historian = await addSeat(ws, owner, 'Historian', false, dee);

  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };

  const meetingMade = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: chair,
    payload: { title: 'Senate, 12 January', startsAt: new Date(Date.now() + 3_600_000) },
  });
  expect(meetingMade.statusCode).toBe(201);
  const meetingId = meetingMade.json().meeting.id as string;
  const mtg = `${ws}/meetings/${meetingId}`;

  return {
    owner,
    workspace,
    ws,
    mtg,
    meetingId,
    chair,
    ana,
    ben,
    cy,
    dee,
    guest,
    watcher,
    stranger,
    agent,
    seats: { president, treasurer, secretary, historian },
  };
}

type Senate = Awaited<ReturnType<typeof senate>>;

const call = (
  url: string,
  actor: Actor,
  method: 'GET' | 'POST' | 'PUT' = 'POST',
  payload?: object,
) => request(url, { method, actor, ...(payload ? { payload } : {}) });

async function ok(response: Awaited<ReturnType<typeof request>>, status = 200): Promise<Board> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.json() as Board;
}

const find = (board: Board, id: string) => board.motions.find((m) => m.id === id)!;

async function present(s: Senate, people: Actor[]) {
  let board: Board | undefined;
  for (const person of people) {
    board = await ok(
      await call(`${s.mtg}/attendance`, s.chair, 'PUT', { userId: person.id, present: true }),
    );
  }
  return board!;
}

/** A motion moved by `mover`, seconded by `seconder`, in debate. */
async function inDebate(s: Senate, text: string, mover: Actor, seconder: Actor, parent?: string) {
  const moved = await ok(
    await call(`${s.mtg}/motions`, mover, 'POST', {
      text,
      ...(parent ? { parentMotionId: parent } : {}),
    }),
    201,
  );
  const motion = moved.motions.at(-1)!;
  expect(motion.text).toBe(text);
  await ok(await call(`${s.ws}/motions/${motion.id}/second`, seconder, 'POST', {}));
  await ok(await call(`${s.ws}/motions/${motion.id}/debate`, s.chair));
  return motion.id;
}

/** The trail about these ids, oldest first, each payload as stored (JSON text) and read. */
async function eventsAbout(ids: readonly string[]) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({
      eventType: auditEvents.eventType,
      payload: auditEvents.payload,
      actorId: auditEvents.actorId,
    })
    .from(auditEvents)
    .where(inArray(auditEvents.entityId, [...ids]))
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => ({
    ...row,
    raw: row.payload,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
  }));
}

describe('quorum', () => {
  test('without quorum the vote is refused with the reason; with it, the vote opens', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Hold the spring fair on the lawn.', s.ana, s.ben);

    // One of three voting seats present: a majority needs two.
    const one = await present(s, [s.ana, s.dee]);
    expect(one.quorum).toMatchObject({ votingSeats: 3, present: 1, needed: 2, met: false });
    const refused = await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('no_quorum');
    expect(refused.json().message).toContain('1 of 3');
    expect(refused.json().message).toContain('2');

    const two = await present(s, [s.ben]);
    expect(two.quorum.met).toBe(true);
    const opened = await ok(
      await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }),
    );
    expect(find(opened, id)).toMatchObject({ state: 'voting', method: 'voice' });

    const trail = await eventsAbout([id]);
    expect(trail.map((e) => e.eventType)).toEqual([
      'motion.moved',
      'motion.seconded',
      'motion.debate_opened',
      'motion.vote_opened',
    ]);
  });

  test('an admin sets the rule to a number of seats; a member may not', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Adopt the new bylaws.', s.ana, s.ben);
    const refused = await call(`${s.ws}/quorum-rule`, s.ana, 'PUT', {
      rule: { kind: 'count', value: 3 },
    });
    expect(refused.statusCode).toBe(403);
    const set = await call(`${s.ws}/quorum-rule`, s.owner, 'PUT', {
      rule: { kind: 'count', value: 3 },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().rule).toEqual({ kind: 'count', value: 3 });

    const board = await present(s, [s.ana, s.ben]);
    expect(board.quorum).toMatchObject({ present: 2, needed: 3, met: false });
    const refusedVote = await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', {
      method: 'hands',
    });
    expect(refusedVote.statusCode).toBe(409);
    expect(refusedVote.json().error).toBe('no_quorum');

    await call(`${s.ws}/quorum-rule`, s.owner, 'PUT', { rule: { kind: 'share', value: 50 } });
    const after = await ok(await call(`${s.mtg}/motions`, s.ana, 'GET'));
    expect(after.quorum).toMatchObject({ present: 2, needed: 2, met: true });
  });

  test('only the chair marks who is present', async () => {
    const s = await senate();
    const refused = await call(`${s.mtg}/attendance`, s.ana, 'PUT', {
      userId: s.ana.id,
      present: true,
    });
    expect(refused.statusCode).toBe(403);
    // An admin chairs any meeting.
    const byAdmin = await ok(
      await call(`${s.mtg}/attendance`, s.owner, 'PUT', { userId: s.ana.id, present: true }),
    );
    expect(byAdmin.present.map((p) => p.name)).toEqual(['Ana']);
    const unmarked = await ok(
      await call(`${s.mtg}/attendance`, s.chair, 'PUT', { userId: s.ana.id, present: false }),
    );
    expect(unmarked.present).toEqual([]);
    const outsider = await call(`${s.mtg}/attendance`, s.chair, 'PUT', {
      userId: s.stranger.id,
      present: true,
    });
    expect(outsider.statusCode).toBe(400);
  });
});

describe('a secret ballot', () => {
  test('with one or two ballots is not closed but voided, which reveals nothing', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Elect a new events officer.', s.ana, s.ben);
    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));

    const first = await ok(
      await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'yes' }),
    );
    // While open: how many voted, never the running totals.
    expect(find(first, id)).toMatchObject({ votedCount: 1, result: null, rollCall: null });
    expect(find(first, id).yourSeatsVoted).toEqual([s.seats.president.id]);
    const afterOne = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {});
    expect(afterOne.statusCode).toBe(409);
    expect(afterOne.json().error).toBe('too_few_ballots');
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.ben, 'POST', { vote: 'yes' }));
    const afterTwo = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {});
    expect(afterTwo.statusCode).toBe(409);
    expect(afterTwo.json().error).toBe('too_few_ballots');
    expect(afterTwo.json().message).toContain('3');

    const { ownerDb } = await getHarness();
    // The ballot table has no column for a choice, a person or a time.
    const columns = (await ownerDb.execute(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'motion_ballots' order by column_name`)) as unknown as {
      column_name: string;
    }[];
    expect(columns.map((c) => c.column_name)).toEqual(['motion_id', 'seat_id', 'workspace_id']);
    const ballots = await ownerDb
      .select({ seatId: motionBallots.seatId })
      .from(motionBallots)
      .where(eq(motionBallots.motionId, id));
    expect(ballots.map((b) => b.seatId).sort()).toEqual(
      [s.seats.president.id, s.seats.treasurer.id].sort(),
    );
    expect(await ownerDb.select().from(motionVotes).where(eq(motionVotes.motionId, id))).toEqual(
      [],
    );

    // Only the chair voids it; then the motion is back in debate with nothing kept.
    expect((await call(`${s.ws}/motions/${id}/void`, s.ana)).statusCode).toBe(403);
    const voided = await ok(await call(`${s.ws}/motions/${id}/void`, s.chair));
    expect(find(voided, id)).toMatchObject({
      state: 'debating',
      method: null,
      result: null,
      votedCount: null,
      yourSeatsVoted: [],
      decision: null,
    });
    expect(JSON.stringify(voided)).not.toContain('"yes":');
    expect(await ownerDb.select().from(motionTotals).where(eq(motionTotals.motionId, id))).toEqual(
      [],
    );
    expect(
      await ownerDb.select().from(motionBallots).where(eq(motionBallots.motionId, id)),
    ).toEqual([]);

    // No event carries a choice or a total; none says how it came out.
    const trail = await eventsAbout([id]);
    const casts = trail.filter((e) => e.eventType === 'motion.vote_cast');
    expect(casts).toHaveLength(2);
    for (const cast of casts) {
      expect(cast.payload).toMatchObject({ method: 'secret', seat: expect.any(String) });
      expect(cast.payload).not.toHaveProperty('vote');
      expect(cast.raw).not.toMatch(/yes|abstain|"no"/);
    }
    const voidEvent = trail.find((e) => e.eventType === 'motion.vote_voided')!;
    expect(voidEvent.payload).toMatchObject({ method: 'secret', ballots: 2 });
    expect(voidEvent.raw).not.toMatch(/yes|abstain|"no"|totals/);
    const types = trail.map((e) => e.eventType);
    expect(types).not.toContain('motion.adopted');
    expect(types).not.toContain('motion.failed');

    // The vote may be called again, and every seat votes afresh.
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));
    for (const voter of [s.ana, s.ben, s.cy]) {
      await ok(await call(`${s.ws}/motions/${id}/votes`, voter, 'POST', { vote: 'yes' }));
    }
    const closed = await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));
    expect(find(closed, id).result).toEqual({
      adopted: true,
      totals: { yes: 3, no: 0, abstain: 0 },
      tooFew: false,
    });
  });

  test('with three voters or more shows the totals', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Join the regional council.', s.ana, s.ben);
    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'no' }));
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.ben, 'POST', { vote: 'no' }));
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.cy, 'POST', { vote: 'abstain' }));
    const closed = await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));
    expect(find(closed, id)).toMatchObject({
      state: 'failed',
      decision: null,
      result: { adopted: false, totals: { yes: 0, no: 2, abstain: 1 }, tooFew: false },
    });
  });

  test('a seat votes once, even when it sends two votes at once', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Buy a new banner.', s.ana, s.ben);
    await present(s, [s.ana, s.ben]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));
    const both = await Promise.all([
      call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'yes' }),
      call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'no' }),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.statusCode === 409)!.json().error).toBe('already_voted');
    const { ownerDb } = await getHarness();
    const [totals] = await ownerDb
      .select({ yes: motionTotals.yes, no: motionTotals.no })
      .from(motionTotals)
      .where(eq(motionTotals.motionId, id));
    expect(totals!.yes + totals!.no).toBe(1);
    const ballots = await ownerDb
      .select()
      .from(motionBallots)
      .where(eq(motionBallots.motionId, id));
    expect(ballots).toHaveLength(1);
  });
});

describe('a roll call', () => {
  test('records each seat’s vote, once', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Publish the minutes online.', s.ana, s.ben);
    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'yes' }));
    const twice = await Promise.all([
      call(`${s.ws}/motions/${id}/votes`, s.ben, 'POST', { vote: 'no' }),
      call(`${s.ws}/motions/${id}/votes`, s.ben, 'POST', { vote: 'yes' }),
    ]);
    expect(twice.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const again = await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'no' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('already_voted');
    const open = await ok(await call(`${s.mtg}/motions`, s.cy, 'GET'));
    expect(find(open, id).rollCall).toHaveLength(2);

    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ seatId: motionVotes.seatId, vote: motionVotes.vote, userId: motionVotes.userId })
      .from(motionVotes)
      .where(eq(motionVotes.motionId, id));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.seatId === s.seats.president.id)).toMatchObject({
      vote: 'yes',
      userId: s.ana.id,
    });
    const trail = await eventsAbout([id]);
    const casts = trail.filter((e) => e.eventType === 'motion.vote_cast');
    expect(casts[0]!.payload).toMatchObject({
      method: 'roll_call',
      seatId: s.seats.president.id,
      seat: 'President',
      vote: 'yes',
    });
  });
});

describe('an amendment', () => {
  test('adopted, rewrites the motion, which adopted becomes a decision with the amended words', async () => {
    const s = await senate();
    await present(s, [s.ana, s.ben, s.cy]);
    const main = await inDebate(s, 'Spend 500 on the spring fair.', s.ana, s.ben);
    const amendment = await inDebate(s, 'Spend 300 on the spring fair.', s.cy, s.ana, main);

    // The motion waits while its amendment is open.
    const early = await call(`${s.ws}/motions/${main}/vote`, s.chair, 'POST', { method: 'voice' });
    expect(early.statusCode).toBe(409);
    expect(early.json().error).toBe('amendment_open');

    await ok(await call(`${s.ws}/motions/${amendment}/vote`, s.chair, 'POST', { method: 'voice' }));
    const amended = await ok(
      await call(`${s.ws}/motions/${amendment}/close`, s.chair, 'POST', {
        totals: { yes: 2, no: 1, abstain: 0 },
      }),
    );
    expect(find(amended, amendment)).toMatchObject({
      state: 'adopted',
      parentMotionId: main,
      decision: null,
      result: { adopted: true, totals: { yes: 2, no: 1, abstain: 0 }, tooFew: false },
    });
    expect(find(amended, main)).toMatchObject({
      state: 'debating',
      text: 'Spend 300 on the spring fair.',
      originalText: 'Spend 500 on the spring fair.',
    });

    await ok(await call(`${s.ws}/motions/${main}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    await ok(await call(`${s.ws}/motions/${main}/votes`, s.ana, 'POST', { vote: 'yes' }));
    await ok(await call(`${s.ws}/motions/${main}/votes`, s.ben, 'POST', { vote: 'yes' }));
    await ok(await call(`${s.ws}/motions/${main}/votes`, s.cy, 'POST', { vote: 'no' }));
    const done = await ok(await call(`${s.ws}/motions/${main}/close`, s.chair, 'POST', {}));
    const adopted = find(done, main);
    expect(adopted.state).toBe('adopted');
    expect(adopted.result).toEqual({
      adopted: true,
      totals: { yes: 2, no: 1, abstain: 0 },
      tooFew: false,
    });
    expect(adopted.rollCall?.map((r) => [r.seatName, r.vote])).toEqual([
      ['President', 'yes'],
      ['Secretary', 'no'],
      ['Treasurer', 'yes'],
    ]);
    expect(adopted.decision?.key).toMatch(/^DEC-\d+$/);

    const detail = await request(`${s.ws}/decisions/${adopted.decision!.id}`, { actor: s.dee });
    expect(detail.statusCode).toBe(200);
    const decision = detail.json();
    expect(decision.decision).toMatchObject({
      status: 'decided',
      statement: 'Spend 300 on the spring fair.',
      title: 'Spend 300 on the spring fair.',
      ownerSeatId: s.seats.president.id,
      ownerId: s.ana.id,
    });
    expect(decision.decision.rationale).toBe(
      'Motion adopted by roll call at Senate, 12 January: 2 yes, 1 no, 0 abstaining.',
    );
    // Decided and signed: its words still match the hash in the trail.
    expect(decision.verification.state).toBe('intact');
    expect(decision.sources).toEqual([
      expect.objectContaining({ kind: 'meeting', refId: s.meetingId, state: 'shown' }),
    ]);

    const trail = await eventsAbout([main]);
    const amendedEvent = trail.find((e) => e.eventType === 'motion.amended')!;
    expect(amendedEvent.payload).toMatchObject({
      amendmentId: amendment,
      from: 'Spend 500 on the spring fair.',
      to: 'Spend 300 on the spring fair.',
    });
    expect(trail.map((e) => e.eventType)).toContain('motion.adopted');
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ decisionId: motions.decisionId })
      .from(motions)
      .where(and(eq(motions.id, main), eq(motions.workspaceId, s.workspace.id)));
    expect(row?.decisionId).toBe(adopted.decision!.id);
  });
});

describe('a failed or withdrawn motion', () => {
  test('a failed motion is kept and listed, and makes no decision', async () => {
    const s = await senate();
    await present(s, [s.ana, s.ben, s.cy]);
    const id = await inDebate(s, 'Cancel the winter formal.', s.ben, s.cy);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'hands' }));
    const tooMany = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 3, no: 3, abstain: 0 },
    });
    expect(tooMany.statusCode).toBe(400);
    const missing = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {});
    expect(missing.statusCode).toBe(400);
    const closed = await ok(
      await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
        totals: { yes: 1, no: 1, abstain: 1 },
      }),
    );
    // A tie fails.
    expect(find(closed, id)).toMatchObject({ state: 'failed', decision: null });
    const later = await ok(await call(`${s.mtg}/motions`, s.guest, 'GET'));
    expect(find(later, id).state).toBe('failed');
    const trail = await eventsAbout([id]);
    expect(trail.at(-1)?.eventType).toBe('motion.failed');
  });

  test('the mover withdraws it before the vote, with its open amendments', async () => {
    const s = await senate();
    const id = await inDebate(s, 'Rename the society.', s.ana, s.ben);
    const amendment = (
      await ok(
        await call(`${s.mtg}/motions`, s.cy, 'POST', {
          text: 'Rename it later.',
          parentMotionId: id,
        }),
        201,
      )
    ).motions.at(-1)!.id;
    const byOther = await call(`${s.ws}/motions/${id}/withdraw`, s.ben);
    expect(byOther.statusCode).toBe(403);
    const withdrawn = await ok(await call(`${s.ws}/motions/${id}/withdraw`, s.ana));
    expect(find(withdrawn, id).state).toBe('withdrawn');
    expect(find(withdrawn, amendment).state).toBe('withdrawn');
    expect((await eventsAbout([id])).at(-1)?.eventType).toBe('motion.withdrawn');
  });
});

describe('who may take part', () => {
  test('only holders of voting seats move, second and vote; the chair runs the meeting', async () => {
    const s = await senate();
    const move = (headers: { actor?: Actor; headers?: Record<string, string> }) =>
      request(`${s.mtg}/motions`, { method: 'POST', ...headers, payload: { text: 'Mine' } });

    // A seat that does not vote, a member with no seat, a guest, an agent.
    for (const actor of [s.dee, s.chair]) {
      const refused = await move({ actor });
      expect(refused.statusCode).toBe(403);
    }
    expect((await move({ actor: s.guest })).statusCode).toBe(403);
    expect((await move({ headers: s.agent })).statusCode).toBe(403);
    // A stranger finds nothing at all, nor does a seat still marked as a
    // course's observer.
    expect((await move({ actor: s.stranger })).statusCode).toBe(404);
    expect((await move({ actor: s.watcher })).statusCode).toBe(404);
    expect((await request(`${s.mtg}/motions`, { actor: s.stranger })).statusCode).toBe(404);

    // Everyone in the workspace reads them.
    for (const actor of [s.guest, s.dee]) {
      expect((await request(`${s.mtg}/motions`, { actor })).statusCode).toBe(200);
    }

    const moved = await ok(
      await call(`${s.mtg}/motions`, s.ana, 'POST', { text: 'A motion' }),
      201,
    );
    const id = moved.motions[0]!.id;
    expect(moved.you).toEqual({
      chair: false,
      seats: [{ id: s.seats.president.id, name: 'President' }],
      present: false,
    });
    // Not the mover's own seat, and not a seat that does not vote.
    expect((await call(`${s.ws}/motions/${id}/second`, s.ana, 'POST', {})).statusCode).toBe(403);
    expect((await call(`${s.ws}/motions/${id}/second`, s.dee, 'POST', {})).statusCode).toBe(403);
    expect((await call(`${s.ws}/motions/${id}/second`, s.guest, 'POST', {})).statusCode).toBe(403);
    expect(
      (
        await request(`${s.ws}/motions/${id}/second`, {
          method: 'POST',
          headers: s.agent,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    expect((await call(`${s.ws}/motions/${id}/second`, s.stranger, 'POST', {})).statusCode).toBe(
      404,
    );
    // Only the chair opens debate, and only once seconded.
    expect((await call(`${s.ws}/motions/${id}/debate`, s.chair)).statusCode).toBe(409);
    await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    expect((await call(`${s.ws}/motions/${id}/debate`, s.ana)).statusCode).toBe(403);
    await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));
    for (const actor of [s.dee, s.chair, s.guest]) {
      const refused = await call(`${s.ws}/motions/${id}/votes`, actor, 'POST', { vote: 'yes' });
      expect(refused.statusCode).toBe(403);
    }
    expect(
      (
        await request(`${s.ws}/motions/${id}/votes`, {
          method: 'POST',
          headers: s.agent,
          payload: { vote: 'yes' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await call(`${s.ws}/motions/${id}/votes`, s.stranger, 'POST', { vote: 'yes' })).statusCode,
    ).toBe(404);
    expect((await call(`${s.ws}/motions/${id}/close`, s.ana, 'POST', {})).statusCode).toBe(403);
    // The organiser is the chair, and says so.
    const board = await ok(await call(`${s.mtg}/motions`, s.chair, 'GET'));
    expect(board.you).toEqual({ chair: true, seats: [], present: false });
  });

  test('a motion in another workspace is not found', async () => {
    const s = await senate();
    const moved = await ok(await call(`${s.mtg}/motions`, s.ana, 'POST', { text: 'Ours' }), 201);
    const id = moved.motions[0]!.id;
    const other = await createWorkspace(s.ana, 'Elsewhere');
    const across = await call(`/workspaces/${other.id}/motions/${id}/second`, s.ana, 'POST', {});
    expect(across.statusCode).toBe(404);
  });
});

describe('one person, and the chair’s count', () => {
  test('a person holding two voting seats does not second their own motion', async () => {
    const s = await senate();
    const vice = await addSeat(s.ws, s.owner, 'Vice President', true, s.ana);
    const moved = await ok(
      await call(`${s.mtg}/motions`, s.ana, 'POST', {
        text: 'Meet weekly.',
        seatId: s.seats.president.id,
      }),
      201,
    );
    const id = moved.motions[0]!.id;
    const self = await call(`${s.ws}/motions/${id}/second`, s.ana, 'POST', { seatId: vice.id });
    expect(self.statusCode).toBe(409);
    expect(self.json().error).toBe('same_person');
    const seconded = await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
    expect(find(seconded, id).state).toBe('seconded');
  });

  test('a show of hands counts no more than the voting seats present, and says the chair counted', async () => {
    const s = await senate();
    await present(s, [s.ana, s.ben]);
    const id = await inDebate(s, 'Paint the common room.', s.ana, s.ben);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'hands' }));
    // Three seats are held, but two are present.
    const tooMany = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 2, no: 0, abstain: 1 },
    });
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('too_many_votes');
    const closed = await ok(
      await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
        totals: { yes: 2, no: 0, abstain: 0 },
      }),
    );
    const motion = find(closed, id);
    expect(motion.state).toBe('adopted');
    const decision = await request(`${s.ws}/decisions/${motion.decision!.id}`, { actor: s.cy });
    expect(decision.json().decision.rationale).toContain('as counted by the chair');
    const adopted = (await eventsAbout([id])).find((e) => e.eventType === 'motion.adopted')!;
    expect(adopted.payload).toMatchObject({ method: 'hands', countedBy: 'chair' });
  });
});

describe('presence and quorum while voting', () => {
  test('only those marked present vote, and the vote closes only with quorum', async () => {
    const s = await senate();
    await present(s, [s.ana, s.ben]);
    const id = await inDebate(s, 'Open the library on Sundays.', s.ana, s.ben);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    const absent = await call(`${s.ws}/motions/${id}/votes`, s.cy, 'POST', { vote: 'no' });
    expect(absent.statusCode).toBe(409);
    expect(absent.json().error).toBe('not_present');
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'yes' }));
    await ok(await call(`${s.ws}/motions/${id}/votes`, s.ben, 'POST', { vote: 'yes' }));

    // Ben leaves: one of three present, and a majority needs two.
    await ok(
      await call(`${s.mtg}/attendance`, s.chair, 'PUT', { userId: s.ben.id, present: false }),
    );
    const noQuorum = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {});
    expect(noQuorum.statusCode).toBe(409);
    expect(noQuorum.json().error).toBe('no_quorum');
    await present(s, [s.ben]);
    const closed = await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));
    expect(find(closed, id).state).toBe('adopted');
  });

  test('a seat held by an agent is not counted toward quorum', async () => {
    const s = await senate();
    const auditor = await request(`${s.ws}/seats`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Auditor', voting: true },
    });
    const agents = await request(`${s.ws}/agents`, { actor: s.owner });
    const agentId = (agents.json().agents as { id: string }[])[0]!.id;
    const { ownerDb } = await getHarness();
    // The API gives seats to people only; written straight in, as a bad import might.
    await ownerDb.insert(seatTerms).values({
      workspaceId: s.workspace.id,
      seatId: auditor.json().seat.id,
      userId: agentId,
      startsOn: seatToday(),
      endsOn: '2999-12-31',
    });
    const board = await ok(await call(`${s.mtg}/motions`, s.ana, 'GET'));
    expect(board.quorum.votingSeats).toBe(3);
  });
});

describe('amendments and withdrawal', () => {
  test('a motion is not withdrawn while an amendment of it is being voted on', async () => {
    const s = await senate();
    await present(s, [s.ana, s.ben, s.cy]);
    const main = await inDebate(s, 'Hire a coach.', s.ana, s.ben);
    const amendment = await inDebate(s, 'Hire two coaches.', s.cy, s.ana, main);
    await ok(await call(`${s.ws}/motions/${amendment}/vote`, s.chair, 'POST', { method: 'voice' }));
    const refused = await call(`${s.ws}/motions/${main}/withdraw`, s.ana);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('amendment_voting');

    // Withdrawing the motion and closing its amendment at once: both settle, neither stalls.
    const both = await Promise.all([
      call(`${s.ws}/motions/${main}/withdraw`, s.chair),
      call(`${s.ws}/motions/${amendment}/close`, s.chair, 'POST', {
        totals: { yes: 2, no: 1, abstain: 0 },
      }),
    ]);
    for (const response of both) expect([200, 409]).toContain(response.statusCode);
    expect(both[1]!.statusCode).toBe(200);
  });
});

describe('a cancelled meeting', () => {
  test('takes no second, vote, close or withdrawal', async () => {
    const s = await senate();
    await present(s, [s.ana, s.ben, s.cy]);
    const voting = await inDebate(s, 'Buy chairs.', s.ana, s.ben);
    await ok(
      await call(`${s.ws}/motions/${voting}/vote`, s.chair, 'POST', { method: 'roll_call' }),
    );
    await ok(await call(`${s.ws}/motions/${voting}/votes`, s.ana, 'POST', { vote: 'yes' }));
    const moved = (
      await ok(await call(`${s.mtg}/motions`, s.ben, 'POST', { text: 'Buy tables.' }), 201)
    ).motions.at(-1)!.id;

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(and(eq(meetings.id, s.meetingId), eq(meetings.workspaceId, s.workspace.id)));

    const refusals = [
      await call(`${s.ws}/motions/${moved}/second`, s.cy, 'POST', {}),
      await call(`${s.ws}/motions/${voting}/votes`, s.ben, 'POST', { vote: 'no' }),
      await call(`${s.ws}/motions/${voting}/close`, s.chair, 'POST', {}),
      await call(`${s.ws}/motions/${voting}/void`, s.chair),
      await call(`${s.ws}/motions/${moved}/withdraw`, s.ben),
    ];
    for (const refused of refusals) {
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('meeting_canceled');
    }
  });
});
