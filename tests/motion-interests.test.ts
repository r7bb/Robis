import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, motionInterests } from '@robis/database';
import { MOTION_INTEREST_NOTE_MAX } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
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
 * Interests declared on a motion (a conflict of interest): a holder of a
 * voting seat says the seat has a stake, with a note if wanted, before it
 * votes. The declaration is kept for good and read by everyone who reads
 * the meeting, the seat does not vote on that motion, and a chair's count
 * leaves out the seats present that declared, while quorum still counts
 * them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Interest = { seatId: string; seatName: string; note: string | null; declaredAt: string };
type Motion = { id: string; state: string; interests: Interest[] };
type Board = { motions: Motion[]; quorum: { present: number; met: boolean } };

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
 * A board of directors: three voting seats (President, Treasurer and
 * Secretary), a seat that does not vote (Archivist), the meeting's
 * organiser with no seat, a guest, an agent and a stranger.
 */
async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const cy = await createActor('Cy');
  const dee = await createActor('Dee');
  const guest = await createActor('Guest');
  const stranger = await createActor('Stranger');
  for (const member of [organiser, ana, ben, cy, dee]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  await addMember(owner, workspace.id, guest, 'GUEST');
  const president = await addSeat(ws, owner, 'President', true, ana);
  const treasurer = await addSeat(ws, owner, 'Treasurer', true, ben);
  const secretary = await addSeat(ws, owner, 'Secretary', true, cy);
  await addSeat(ws, owner, 'Archivist', false, dee);
  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  const meetingMade = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser!,
    payload: { title: 'Board, 14 January', startsAt: new Date(Date.now() + 3_600_000) },
  });
  expect(meetingMade.statusCode).toBe(201);
  const mtg = `${ws}/meetings/${meetingMade.json().meeting.id as string}`;
  return {
    ws,
    mtg,
    chair: organiser,
    ana,
    ben,
    cy,
    dee,
    guest,
    stranger,
    agent,
    seats: { president, treasurer, secretary },
  };
}

type Trust = Awaited<ReturnType<typeof board>>;

const call = (url: string, actor: Actor, method: 'GET' | 'POST' | 'PUT' = 'POST', payload = {}) =>
  request(url, { method, actor, ...(method === 'GET' ? {} : { payload }) });

async function ok(response: Awaited<ReturnType<typeof request>>, status = 200): Promise<Board> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.json() as Board;
}

const find = (read: Board, id: string) => read.motions.find((m) => m.id === id)!;

async function present(s: Trust, people: Actor[]) {
  for (const person of people) {
    await ok(
      await call(`${s.mtg}/attendance`, s.chair, 'PUT', { userId: person.id, present: true }),
    );
  }
}

/** A motion moved by Ben, seconded by Cy, in debate. */
async function inDebate(s: Trust, text: string) {
  const moved = await ok(await call(`${s.mtg}/motions`, s.ben, 'POST', { text }), 201);
  const id = moved.motions.at(-1)!.id;
  await ok(await call(`${s.ws}/motions/${id}/second`, s.cy));
  await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
  return id;
}

const declare = (s: Trust, id: string, actor: Actor, body: object = {}) =>
  call(`${s.ws}/motions/${id}/interests`, actor, 'POST', body);

describe('declaring an interest', () => {
  test('is open to every reader, written without its note in the trail, and the seat no longer votes', async () => {
    const s = await board();
    const id = await inDebate(s, 'Award the catering contract to Quayside Kitchens.');

    // Ana is not marked present, and need not be to declare.
    const declared = await ok(
      await declare(s, id, s.ana, { note: '  My sister owns Quayside Kitchens.  ' }),
    );
    expect(find(declared, id).interests).toEqual([
      {
        seatId: s.seats.president.id,
        seatName: 'President',
        note: 'My sister owns Quayside Kitchens.',
        declaredAt: expect.any(String),
      },
    ]);
    // A guest and a member without a vote read it as well.
    for (const reader of [s.guest, s.dee]) {
      const read = await ok(await call(`${s.mtg}/motions`, reader, 'GET'));
      expect(find(read, id).interests.map((one) => one.note)).toEqual([
        'My sister owns Quayside Kitchens.',
      ]);
    }

    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    const refused = await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'yes' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('declared_interest');

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, id), eq(auditEvents.eventType, 'motion.interest_declared')),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail).toHaveLength(1);
    expect(JSON.parse(trail[0]!.payload)).toMatchObject({
      seatId: s.seats.president.id,
      seat: 'President',
      withNote: true,
    });
    expect(trail[0]!.payload).not.toContain('sister');
  });

  test.each(['roll_call', 'secret'])(
    'is refused for a seat that has voted (%s), and once a seat has declared',
    async (method) => {
      const s = await board();
      const id = await inDebate(s, 'Sell the old boathouse.');
      await present(s, [s.ana, s.ben, s.cy]);
      await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method }));
      await ok(await call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'no' }));
      const late = await declare(s, id, s.ana);
      expect(late.statusCode).toBe(409);
      expect(late.json().error).toBe('already_voted');

      // A blank note is no note.
      const first = await ok(await declare(s, id, s.ben, { note: '   ' }));
      expect(find(first, id).interests.map((one) => [one.seatName, one.note])).toEqual([
        ['Treasurer', null],
      ]);
      const twice = await declare(s, id, s.ben, { note: 'Again' });
      expect(twice.statusCode).toBe(409);
      expect(twice.json().error).toBe('already_declared');
    },
  );

  test('a declaration and a vote sent at once from one seat: only one goes in', async () => {
    const s = await board();
    const id = await inDebate(s, 'Renew the mooring lease.');
    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    const both = await Promise.all([
      declare(s, id, s.ana),
      call(`${s.ws}/motions/${id}/votes`, s.ana, 'POST', { vote: 'yes' }),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const read = await ok(await call(`${s.mtg}/motions`, s.ana, 'GET'));
    const motion = find(read, id) as Motion & { rollCall: unknown[] };
    expect(motion.interests.length + motion.rollCall.length).toBe(1);
  });

  test('only a holder of a voting seat declares; a stranger finds nothing', async () => {
    const s = await board();
    const id = await inDebate(s, 'Hire a harbour manager.');
    for (const actor of [s.dee, s.chair, s.guest]) {
      expect((await declare(s, id, actor)).statusCode).toBe(403);
    }
    const byAgent = await request(`${s.ws}/motions/${id}/interests`, {
      method: 'POST',
      headers: s.agent,
      payload: {},
    });
    expect(byAgent.statusCode).toBe(403);
    expect((await declare(s, id, s.stranger)).statusCode).toBe(404);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(motionInterests).where(eq(motionInterests.motionId, id)),
    ).toEqual([]);
  });

  test('a note over the limit is refused, and a settled motion takes no declaration', async () => {
    const s = await board();
    const id = await inDebate(s, 'Paint the slipway.');
    const long = await declare(s, id, s.ana, { note: 'x'.repeat(MOTION_INTEREST_NOTE_MAX + 1) });
    expect(long.statusCode).toBe(400);
    await ok(await call(`${s.ws}/motions/${id}/withdraw`, s.ben));
    const settled = await declare(s, id, s.ana);
    expect(settled.statusCode).toBe(409);
    expect(settled.json().error).toBe('not_open');
  });
});

describe('a chair’s count', () => {
  test('holds no more votes than the seats present that did not declare; quorum still counts them', async () => {
    const s = await board();
    const id = await inDebate(s, 'Accept the gift of a sailing dinghy.');
    await present(s, [s.ana, s.ben, s.cy]);
    await ok(await declare(s, id, s.ana));
    const opened = await ok(
      await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'hands' }),
    );
    expect(opened.quorum).toMatchObject({ present: 3, met: true });
    const tooMany = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 2, no: 0, abstain: 1 },
    });
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('too_many_votes');
    expect(tooMany.json().message).toContain('2 voting seats present that may vote');
    expect(tooMany.json().message).toContain('declared an interest');
    const closed = await ok(
      await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
        totals: { yes: 2, no: 0, abstain: 0 },
      }),
    );
    expect(find(closed, id).state).toBe('adopted');
  });
});
