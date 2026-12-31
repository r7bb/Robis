import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  documentText,
  loadDocument,
  meetingProxies,
  meetings,
  motionBallots,
} from '@robis/database';
import { PROXY_INSTRUCTIONS_MAX } from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
import { closeHarness, getHarness, refusal, request, resetDatabase } from './harness.ts';
import {
  allowProxies,
  appoint,
  byProxy,
  call,
  inDebate,
  ok,
  ownVote,
  present,
  read,
  refused,
  type Trust,
  trust,
} from './proxies-fixture.ts';

/**
 * Proxies at meetings (organization mode): off until an owner or admin
 * allows them; a holder of a voting seat names another holder for one
 * meeting; the proxy casts the seat's vote apart from their own only
 * while the holder is not present; quorum never counts a proxy; a seat's
 * declared interest stops its proxy vote, the proxy's own does not; and
 * the instructions are read only by the holder, the proxy and owners and
 * admins.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const INSTRUCTIONS = 'Vote yes on the boathouse; abstain on anything about catering.';

/** Proxies allowed, and Ben (Treasurer) naming Cy his proxy, with instructions. */
async function benNamesCy(s: Trust) {
  await allowProxies(s);
  return ok(await appoint(s, s.ben, s.cy, { instructions: `  ${INSTRUCTIONS}  ` }), 201);
}

describe('allowing proxies', () => {
  test('is off by default, an owner’s or admin’s switch, and never a member’s or an agent’s', async () => {
    const s = await trust();
    const first = await read(s, s.ben);
    expect(first.proxies).toMatchObject({ allowed: false, open: false, seats: [], choices: [] });
    expect(refused(await appoint(s, s.ben, s.cy))).toEqual([409, 'proxies_off']);
    const workspace = await call(s.ws, s.ben, 'GET');
    expect(workspace.json().workspace.allowProxies).toBe(false);

    expect(
      (await call(`${s.ws}/organization/proxies`, s.ana, 'PUT', { allow: true })).statusCode,
    ).toBe(403);
    const byAgent = await request(`${s.ws}/organization/proxies`, {
      method: 'PUT',
      headers: s.agent,
      payload: { allow: true },
    });
    expect(byAgent.statusCode).toBe(403);
    await allowProxies(s);
    expect((await read(s, s.ben)).proxies).toMatchObject({
      allowed: true,
      open: true,
      appointable: [{ id: s.seats.treasurer.id, name: 'Treasurer' }],
      choices: [
        { userId: s.ana.id, name: 'Ana' },
        { userId: s.cy.id, name: 'Cy' },
      ],
    });
  });

  test('turned off, stops new appointments and proxy votes, and takes back nothing already cast', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Sell the old boathouse.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'));

    await allowProxies(s, false);
    const after = await read(s, s.cy);
    expect(after.motions[0]!.rollCall).toEqual([
      expect.objectContaining({ seatId: s.seats.treasurer.id, vote: 'yes' }),
    ]);
    expect(after.proxies).toMatchObject({ allowed: false, open: false });
    expect(after.proxies.seats).toHaveLength(1);
    expect(refused(await appoint(s, s.ana, s.cy))).toEqual([409, 'proxies_off']);
    // Revoking is still allowed, so none is left standing; this one has voted.
    expect(
      refused(await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'DELETE')),
    ).toEqual([409, 'proxy_locked']);
  });
});

describe('appointing a proxy', () => {
  test('names another holder of a voting seat for one seat, once, and is refused for anyone else', async () => {
    const s = await trust();
    const made = await benNamesCy(s);
    expect(made.proxies.seats).toEqual([
      {
        seatId: s.seats.treasurer.id,
        seatName: 'Treasurer',
        proxy: { userId: s.cy.id, name: 'Cy' },
        inUse: true,
        locked: false,
        yours: true,
        instructions: INSTRUCTIONS,
      },
    ]);

    // Never yourself, someone without a voting seat, a guest or a stranger.
    expect(refused(await appoint(s, s.ana, s.ana))).toEqual([400, 'proxy_self']);
    expect(refused(await appoint(s, s.ana, s.dee))).toEqual([400, 'bad_proxy']);
    expect(refused(await appoint(s, s.ana, s.chair))).toEqual([400, 'bad_proxy']);
    expect(refused(await appoint(s, s.ana, s.guest))).toEqual([400, 'bad_proxy']);
    expect(refused(await appoint(s, s.ana, s.stranger))).toEqual([400, 'bad_proxy']);
    // Someone holding a voting seat in another workspace is not one here.
    const other = await trust('Quay Club');
    expect(refused(await appoint(s, s.ana, other.ana))).toEqual([400, 'bad_proxy']);
    // A second proxy for the same seat: change it instead.
    expect(refused(await appoint(s, s.ben, s.ana))).toEqual([409, 'proxy_exists']);
    // Only a holder of a voting seat appoints; a guest or an agent never does.
    expect((await appoint(s, s.dee, s.cy)).statusCode).toBe(403);
    expect((await appoint(s, s.guest, s.cy)).statusCode).toBe(403);
    const byAgent = await request(`${s.mtg}/proxies`, {
      method: 'POST',
      headers: s.agent,
      payload: { proxyUserId: s.cy.id },
    });
    expect(byAgent.statusCode).toBe(403);
    expect((await appoint(s, s.stranger, s.cy)).statusCode).toBe(404);
    // An agent is never named: it holds no voting seat.
    const agentId = (await call(`${s.ws}/members`, s.owner, 'GET'))
      .json()
      .members.find((m: { kind: string }) => m.kind === 'agent').userId as string;
    expect(
      refused(await call(`${s.mtg}/proxies`, s.ana, 'POST', { proxyUserId: agentId })),
    ).toEqual([400, 'bad_proxy']);
  });

  test('keeps instructions to their length, without control characters', async () => {
    const s = await trust();
    await allowProxies(s);
    const long = await appoint(s, s.ben, s.cy, {
      instructions: 'x'.repeat(PROXY_INSTRUCTIONS_MAX + 1),
    });
    expect(long.statusCode).toBe(400);
    const control = await appoint(s, s.ben, s.cy, { instructions: 'Vote\u0007 yes' });
    expect(control.statusCode).toBe(400);
    const blank = await ok(await appoint(s, s.ben, s.cy, { instructions: '   ' }), 201);
    expect(blank.proxies.seats[0]!.instructions).toBeNull();
  });

  test('is refused once the meeting is over or called off', async () => {
    const s = await trust();
    await allowProxies(s);
    const { ownerDb } = await getHarness();
    const past = new Date(Date.now() - 4 * 3_600_000);
    await ownerDb
      .update(meetings)
      .set({ startsAt: past, lastStartsAt: past })
      .where(eq(meetings.id, s.meetingId));
    expect(refused(await appoint(s, s.ben, s.cy))).toEqual([409, 'meeting_over']);
    expect((await read(s, s.ben)).proxies.open).toBe(false);
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date(), startsAt: new Date(Date.now() + 3_600_000) })
      .where(eq(meetings.id, s.meetingId));
    expect(refused(await appoint(s, s.ben, s.cy))).toEqual([409, 'meeting_canceled']);
  });

  test('may be changed or revoked until the seat votes, then stays as it is', async () => {
    const s = await trust();
    await benNamesCy(s);
    const changed = await ok(
      await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'PUT', {
        proxyUserId: s.ana.id,
        instructions: 'Use your judgement.',
      }),
    );
    expect(changed.proxies.seats[0]).toMatchObject({
      proxy: { userId: s.ana.id, name: 'Ana' },
      instructions: 'Use your judgement.',
    });
    // Only the seat's holder changes or revokes it.
    expect(
      (await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ana, 'DELETE')).statusCode,
    ).toBe(403);
    const revoked = await ok(
      await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'DELETE'),
    );
    expect(revoked.proxies.seats).toEqual([]);
    expect(
      refused(await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'DELETE')),
    ).toEqual([404, 'not_found']);

    await ok(await appoint(s, s.ben, s.cy), 201);
    const id = await inDebate(s, 'Repaint the hall.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));
    const voted = await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'no'));
    expect(voted.proxies.seats[0]!.locked).toBe(true);
    const change = await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'PUT', {
      proxyUserId: s.ana.id,
    });
    expect(refused(change)).toEqual([409, 'proxy_locked']);
    expect(
      refused(await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'DELETE')),
    ).toEqual([409, 'proxy_locked']);
  });
});

describe('voting by proxy', () => {
  test('counts once per seat in a roll call, apart from the proxy’s own vote, and names who cast it', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Sell the old boathouse.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    // Only the proxy casts it, and only for the seat they hold the proxy of.
    expect(refused(await byProxy(s, id, s.ana, s.seats.treasurer.id, 'no'))).toEqual([
      403,
      'not_your_proxy',
    ]);
    expect(refused(await byProxy(s, id, s.cy, s.seats.president.id, 'no'))).toEqual([
      403,
      'not_your_proxy',
    ]);
    await ok(await ownVote(s, id, s.ana, 'yes'));
    await ok(await ownVote(s, id, s.cy, 'no'));
    const cast = await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'));
    expect(cast.motions[0]!.yourSeatsVoted.sort()).toEqual(
      [s.seats.secretary.id, s.seats.treasurer.id].sort(),
    );
    expect(refused(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'))).toEqual([
      409,
      'already_voted',
    ]);
    // Ben arriving now finds his seat's vote in.
    await present(s, [s.ben]);
    expect(refused(await ownVote(s, id, s.ben, 'no'))).toEqual([409, 'already_voted']);

    const closed = await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));
    expect(closed.motions[0]!.result).toMatchObject({
      adopted: true,
      totals: { yes: 2, no: 1, abstain: 0 },
    });
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ actorId: auditEvents.actorId, payload: auditEvents.payload })
      .from(auditEvents)
      .where(and(eq(auditEvents.entityId, id), eq(auditEvents.eventType, 'motion.vote_cast')))
      .orderBy(asc(auditEvents.seq));
    const proxied = trail.find((row) => JSON.parse(row.payload).byProxy === true)!;
    expect(proxied.actorId).toBe(s.cy.id);
    expect(JSON.parse(proxied.payload)).toMatchObject({ seat: 'Treasurer', vote: 'yes' });
  });

  test('in a secret ballot records only that the seat voted, never how', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Elect a new commodore.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'secret' }));
    await ok(await ownVote(s, id, s.ana, 'yes'));
    await ok(await ownVote(s, id, s.cy, 'yes'));
    const cast = await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'no'));
    expect(cast.motions[0]).toMatchObject({ rollCall: null, votedCount: 3 });
    // Another member reads only how many voted.
    const seen = await read(s, s.ana);
    expect(seen.motions[0]).toMatchObject({ rollCall: null, votedCount: 3 });

    const { ownerDb } = await getHarness();
    const ballots = await ownerDb
      .select()
      .from(motionBallots)
      .where(eq(motionBallots.motionId, id));
    expect(ballots).toHaveLength(3);
    expect(Object.keys(ballots[0]!).sort()).toEqual(['motionId', 'seatId', 'workspaceId']);
    const trail = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(and(eq(auditEvents.entityId, id), eq(auditEvents.eventType, 'motion.vote_cast')));
    for (const row of trail) expect(JSON.parse(row.payload).vote).toBeUndefined();
    expect(trail.filter((row) => JSON.parse(row.payload).byProxy === true)).toHaveLength(1);
  });

  test('is refused while the seat’s holder is present: they vote themselves', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Buy a new dinghy.');
    await present(s, [s.ana, s.ben, s.cy]);
    expect((await read(s, s.cy)).proxies.voteFor).toEqual([
      { seatId: s.seats.treasurer.id, seatName: 'Treasurer', inUse: false },
    ]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    expect(refused(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'))).toEqual([
      409,
      'holder_present',
    ]);
    await ok(await ownVote(s, id, s.ben, 'no'));
  });

  test('needs the proxy present', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Buy a new dinghy.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    await ok(
      await call(`${s.mtg}/attendance`, s.chair, 'PUT', { userId: s.cy.id, present: false }),
    );
    expect(refused(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'))).toEqual([
      409,
      'not_present',
    ]);
  });

  test('never counts toward quorum', async () => {
    const s = await trust();
    await benNamesCy(s);
    // Ana also names Cy: Cy alone present, holding two proxies, is still one seat of three.
    await ok(await appoint(s, s.ana, s.cy), 201);
    const id = await inDebate(s, 'Close the bar early.');
    await present(s, [s.cy]);
    const board = await read(s, s.chair);
    expect(board.quorum).toMatchObject({ votingSeats: 3, present: 1, met: false });
    const refusal = await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', {
      method: 'roll_call',
    });
    expect(refused(refusal)).toEqual([409, 'no_quorum']);
  });

  test('lets the chair’s count hold one vote for each seat present or voting by proxy', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Hold the regatta in June.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'hands' }));
    const four = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 3, no: 1, abstain: 0 },
    });
    expect(refused(four)).toEqual([400, 'too_many_votes']);
    expect(four.json().message).toContain('1 voting by proxy');
    // With proxies turned off, the proxy's seat is not counted.
    await allowProxies(s, false);
    const three = await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
      totals: { yes: 2, no: 1, abstain: 0 },
    });
    expect(refused(three)).toEqual([400, 'too_many_votes']);
    await allowProxies(s, true);
    const closed = await ok(
      await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {
        totals: { yes: 2, no: 1, abstain: 0 },
      }),
    );
    expect(closed.motions[0]!.state).toBe('adopted');
  });

  test('a seat that declared an interest does not vote by proxy, by hands or otherwise', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Award the catering contract to Quayside Kitchens.');
    // Ben declares for his seat, though he is not here.
    await ok(await call(`${s.ws}/motions/${id}/interests`, s.ben, 'POST', { note: null }));
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    expect(refused(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'))).toEqual([
      409,
      'declared_interest',
    ]);
    // By hands, the declared seat is left out of the count too.
    const other = await inDebate(s, 'Repaint the hall.');
    await ok(await call(`${s.ws}/motions/${other}/interests`, s.ben, 'POST', {}));
    await ok(await call(`${s.ws}/motions/${other}/vote`, s.chair, 'POST', { method: 'voice' }));
    const three = await call(`${s.ws}/motions/${other}/close`, s.chair, 'POST', {
      totals: { yes: 2, no: 1, abstain: 0 },
    });
    expect(refused(three)).toEqual([400, 'too_many_votes']);
    expect(three.json().message).toContain('declared an interest');
  });

  test('a proxy’s own declared interest does not stop them casting the other seat’s vote', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Hire Cy’s cousin as bosun.');
    await ok(await call(`${s.ws}/motions/${id}/interests`, s.cy, 'POST', {}));
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    expect(refused(await ownVote(s, id, s.cy, 'yes'))).toEqual([409, 'declared_interest']);
    const cast = await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'));
    expect(cast.motions[0]!.rollCall).toEqual([
      expect.objectContaining({ seatId: s.seats.treasurer.id, vote: 'yes' }),
    ]);
  });
});

describe('who reads a proxy', () => {
  test('everyone who reads the meeting sees the seat and the proxy; the instructions only the holder, the proxy and owners', async () => {
    const s = await trust();
    await benNamesCy(s);
    for (const reader of [s.ben, s.cy, s.owner]) {
      expect((await read(s, reader)).proxies.seats[0]!.instructions).toBe(INSTRUCTIONS);
    }
    for (const reader of [s.ana, s.dee, s.chair, s.guest]) {
      const seen = (await read(s, reader)).proxies.seats[0]!;
      expect(seen).toMatchObject({
        seatName: 'Treasurer',
        proxy: { name: 'Cy' },
        instructions: null,
      });
    }
    const byAgent = await request(`${s.mtg}/motions`, { headers: s.agent });
    expect(byAgent.json().proxies.seats[0].instructions).toBeNull();
    expect((await read(s, s.cy)).proxies.voteFor).toEqual([
      { seatId: s.seats.treasurer.id, seatName: 'Treasurer', inUse: true },
    ]);
  });
});

describe('the trail', () => {
  test('names the seat and the proxy for each step, never the instructions', async () => {
    const s = await trust();
    await benNamesCy(s);
    await ok(
      await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'PUT', {
        proxyUserId: s.ana.id,
        instructions: 'Secret plan',
      }),
    );
    await ok(await call(`${s.mtg}/proxies/${s.seats.treasurer.id}`, s.ben, 'DELETE'));
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, s.meetingId), like(auditEvents.eventType, 'meeting.proxy%')),
      )
      .orderBy(asc(auditEvents.seq));
    expect(rows.map((row) => row.eventType)).toEqual([
      'meeting.proxy_appointed',
      'meeting.proxy_changed',
      'meeting.proxy_revoked',
    ]);
    expect(rows.map((row) => JSON.parse(row.payload))).toMatchObject([
      { seat: 'Treasurer', proxyId: s.cy.id, withInstructions: true },
      { seat: 'Treasurer', proxyId: s.ana.id, withInstructions: true },
      { seat: 'Treasurer', proxyId: s.ana.id },
    ]);
    for (const row of rows) {
      expect(row.payload).not.toContain('boathouse');
      expect(row.payload).not.toContain('Secret plan');
    }
    const setting = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.eventType, 'workspace.proxies_set'));
    expect(setting.map((row) => JSON.parse(row.payload))).toEqual([{ allow: true }]);
  });
});

/** Draft the meeting's minutes as its chair, and read the attendance part. */
async function minutesAttendance(s: Trust) {
  const made = await call(`${s.mtg}/minutes`, s.chair, 'POST');
  expect(made.statusCode).toBe(201);
  const { db } = await getHarness();
  const text = documentText(await loadDocument(db, made.json().minutes.document.id));
  const start = text.indexOf('## Attendance\n\n') + '## Attendance\n\n'.length;
  return text.slice(start, text.indexOf('\n\n## Agenda'));
}

describe('the minutes', () => {
  test('name a seat a proxy voted for, even once its holder came or proxies were turned off', async () => {
    const s = await trust();
    await benNamesCy(s);
    const id = await inDebate(s, 'Sell the old boathouse.');
    await present(s, [s.ana, s.cy]);
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'));
    await present(s, [s.ben]);
    await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));
    await allowProxies(s, false);

    expect(await minutesAttendance(s)).toContain('Treasurer, by proxy (Cy).');
  });

  test('leave out a proxy who never voted', async () => {
    const s = await trust();
    await benNamesCy(s);
    await present(s, [s.ana, s.cy]);

    expect(await minutesAttendance(s)).not.toContain('by proxy');
  });
});

describe('the database', () => {
  test('refuses a proxy row that points into another workspace', async () => {
    const s = await trust();
    const other = await trust('Quay Club');
    const { db } = await getHarness();
    const crossing = db.insert(meetingProxies).values({
      workspaceId: s.workspace.id,
      meetingId: other.meetingId,
      seatId: s.seats.treasurer.id,
      appointedBy: s.ben.id,
      proxyUserId: s.cy.id,
    });
    expect(await refusal(Promise.resolve(crossing))).toContain('meeting_proxies_meeting_id_ws_fk');
    const seatCrossing = db.insert(meetingProxies).values({
      workspaceId: s.workspace.id,
      meetingId: s.meetingId,
      seatId: other.seats.treasurer.id,
      appointedBy: s.ben.id,
      proxyUserId: s.cy.id,
    });
    expect(await refusal(Promise.resolve(seatCrossing))).toContain('meeting_proxies_seat_id_ws_fk');
    const self = db.insert(meetingProxies).values({
      workspaceId: s.workspace.id,
      meetingId: s.meetingId,
      seatId: s.seats.treasurer.id,
      appointedBy: s.ben.id,
      proxyUserId: s.ben.id,
    });
    expect(await refusal(Promise.resolve(self))).toContain('meeting_proxies_not_self');
  });
});
