import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { checkProofText, proofKeysFrom } from '@robis/api/proof-signing';
import { auditEvents, decisions, documentText, loadDocument, users } from '@robis/database';
import { minutesStatement, PROOF_KEYS_PATH, publicRecordPath } from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
import { say, startWith, turnOnDirect } from './direct-harness.ts';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_PROOF_SIGNING_KEY,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Public record (O6): an organization's owner may put its adopted
 * motions, approved minutes and decided decisions on a page anyone with
 * the address can read, each with a check of its own. Off for every
 * workspace until an owner turns it on; off again, the address answers
 * not found at once, and turning it on again makes a new one.
 *
 * The canary: words written only in a direct message, a room, a private
 * board's decision and document, draft minutes, a failed motion, a
 * withdrawn motion and a proposed decision never reach any public answer.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** Each written in exactly one place the public record must never show. */
const CANARY = {
  direct: 'zanzibarcanarydirect',
  room: 'zanzibarcanaryroom',
  privateDecision: 'zanzibarcanaryprivatedecision',
  privateDocument: 'zanzibarcanaryprivatedocument',
  draftMinutes: 'zanzibarcanarydraftminutes',
  failedMotion: 'zanzibarcanaryfailedmotion',
  withdrawnMotion: 'zanzibarcanarywithdrawnmotion',
  proposedDecision: 'zanzibarcanaryproposeddecision',
} as const;

/** People's names, unusual enough that finding one in a response means it is theirs. */
const NAMES = { ana: 'Anaxandra', ben: 'Benedikt', cy: 'Cyprianus', chair: 'Chairwoman Odile' };

type Response = Awaited<ReturnType<typeof request>>;

async function ok<T>(response: Response, status = 200): Promise<T> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.json() as T;
}

const call = (
  url: string,
  actor: Actor,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST',
  payload?: object,
) => request(url, { method, actor, ...(payload ? { payload } : {}) });

async function addSeat(ws: string, owner: Actor, name: string, holder: Actor) {
  const seat = (
    await ok<{ seat: { id: string } }>(
      await call(`${ws}/seats`, owner, 'POST', { name, voting: true }),
      201,
    )
  ).seat;
  await ok(await call(`${ws}/seats/${seat.id}/terms`, owner, 'POST', { userId: holder.id }), 201);
  return seat;
}

async function meeting(ws: string, chair: Actor, title: string, hoursAhead: number) {
  const made = await ok<{ meeting: { id: string } }>(
    await call(`${ws}/meetings`, chair, 'POST', {
      title,
      startsAt: new Date(Date.now() + hoursAhead * 3_600_000),
    }),
    201,
  );
  return `${ws}/meetings/${made.meeting.id}`;
}

/** A student senate: three voting seats, a chair, an admin, a guest and two meetings. */
async function senate() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Senate');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const chair = await createActor(NAMES.chair);
  const ana = await createActor(NAMES.ana);
  const ben = await createActor(NAMES.ben);
  const cy = await createActor(NAMES.cy);
  const admin = await createActor('Admin');
  const guest = await createActor('Guest');
  const stranger = await createActor('Stranger');
  for (const one of [chair, ana, ben, cy]) await addMember(owner, workspace.id, one, 'MEMBER');
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, guest, 'GUEST');
  await addSeat(ws, owner, 'President', ana);
  await addSeat(ws, owner, 'Treasurer', ben);
  await addSeat(ws, owner, 'Secretary', cy);
  const january = await meeting(ws, chair, 'Senate, 12 January', 1);
  const february = await meeting(ws, chair, 'Senate, 9 February', 24 * 28);
  return { owner, workspace, ws, chair, ana, ben, cy, admin, guest, stranger, january, february };
}

type Senate = Awaited<ReturnType<typeof senate>>;
type Board = { motions: { id: string; state: string }[] };

async function present(s: Senate, meetingUrl: string) {
  for (const person of [s.ana, s.ben, s.cy]) {
    await ok(
      await call(`${meetingUrl}/attendance`, s.chair, 'PUT', { userId: person.id, present: true }),
    );
  }
}

/** Move a motion, second it, debate it and call a voice vote; its id. */
async function toVote(s: Senate, meetingUrl: string, body: object) {
  await present(s, meetingUrl);
  const moved = await ok<Board>(await call(`${meetingUrl}/motions`, s.ana, 'POST', body), 201);
  const id = moved.motions.at(-1)!.id;
  await ok(await call(`${s.ws}/motions/${id}/second`, s.ben, 'POST', {}));
  await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
  await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'voice' }));
  return id;
}

async function settle(
  s: Senate,
  meetingUrl: string,
  body: object,
  totals: { yes: number; no: number; abstain: number },
) {
  const id = await toVote(s, meetingUrl, body);
  await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', { totals }));
  return id;
}

const turn = (s: Senate, enabled: boolean, actor: Actor = s.owner) =>
  call(`${s.ws}/public-record`, actor, 'PUT', { enabled });

/** Turn it on as the owner; the page's address and its token. */
async function turnOn(s: Senate) {
  const { path } = await ok<{ path: string | null }>(await turn(s, true));
  expect(path).not.toBeNull();
  const token = path!.split('/').at(-1)!;
  expect(path).toBe(publicRecordPath(token));
  return { path: path!, token };
}

const publicRead = (token: string) => request(`/public/record/${token}`);
const verify = (token: string, kind: string, id: string) =>
  request(`/public/record/${token}/verify/${kind}/${id}`);

type PublicMotion = {
  id: string;
  meeting: { title: string; startsAt: string };
  text: string;
  method: string;
  movedBy: { seatName: string | null };
  secondedBy: { seatName: string | null } | null;
  totals: { yes: number; no: number; abstain: number } | null;
  tooFew: boolean;
  rollCall: { seatName: string; vote: string }[] | null;
  decision: { id: string; key: string } | null;
};
type PublicMinutes = {
  id: string;
  meeting: { title: string; startsAt: string };
  version: number;
  approvedAt: string;
  text: string;
  contentHash: string;
  signature: { value: string; keyId: string } | null;
  statement: string;
};
type PublicDecision = {
  id: string;
  key: string;
  title: string;
  statement: string;
  status: string;
  contentHash: string;
  ownerSeat: string | null;
  options: { label: string; chosen: boolean }[];
};
type PublicRecord = {
  name: string;
  keysPath: string;
  notices: unknown[];
  motions: PublicMotion[];
  minutes: PublicMinutes[];
  decisions: PublicDecision[];
};

async function trail(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ eventType: auditEvents.eventType, actorId: auditEvents.actorId })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        like(auditEvents.eventType, 'workspace.public_record%'),
      ),
    )
    .orderBy(asc(auditEvents.seq));
  return rows;
}

describe('the switch', () => {
  test('is off for a new workspace: no address, and no token reads anything', async () => {
    const s = await senate();
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path: null,
    });
    const { ownerDb } = await getHarness();
    const made = await ownerDb.execute(
      `select public_record_token from workspaces where id = '${s.workspace.id}'`,
    );
    expect((made as unknown as { public_record_token: string | null }[])[0]).toEqual({
      public_record_token: null,
    });
    expect((await publicRead('A'.repeat(43))).statusCode).toBe(404);
    expect((await publicRead('not-a-token')).statusCode).toBe(404);
  });

  test('only an owner turns it on or reads its address; an admin, member, guest or agent is refused', async () => {
    const s = await senate();
    for (const actor of [s.admin, s.chair, s.guest]) {
      expect((await turn(s, true, actor)).statusCode).toBe(403);
      expect((await call(`${s.ws}/public-record`, actor, 'GET')).statusCode).toBe(403);
    }
    expect((await turn(s, true, s.stranger)).statusCode).toBe(404);
    const agent = await ok<{ token: { secret: string } }>(
      await call(`${s.ws}/agents`, s.owner, 'POST', { name: 'Record bot', role: 'MEMBER' }),
      201,
    );
    const byAgent = await request(`${s.ws}/public-record`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${agent.token.secret}` },
      payload: { enabled: true },
    });
    expect(byAgent.statusCode).toBe(403);
    expect((await request(`/public/record/${'A'.repeat(43)}`)).statusCode).toBe(404);
  });

  test('an owner who has not confirmed their email address cannot turn it on', async () => {
    const s = await senate();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, s.owner.id));
    expect((await turn(s, true)).statusCode).toBe(403);
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path: null,
    });
  });

  test('on gives an address; off removes the page at once; on again gives a new address; both audited', async () => {
    const s = await senate();
    const first = await turnOn(s);
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path: first.path,
    });
    const read = await publicRead(first.token);
    expect(read.statusCode).toBe(200);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(read.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(read.headers['referrer-policy']).toBe('no-referrer');
    const record = read.json() as PublicRecord;
    expect(record).toEqual({
      name: 'Student Senate',
      keysPath: PROOF_KEYS_PATH,
      notices: [],
      motions: [],
      minutes: [],
      decisions: [],
    });

    // On again while on: the same address.
    expect(await ok<unknown>(await turn(s, true))).toEqual({ path: first.path });

    expect(await ok<unknown>(await turn(s, false))).toEqual({ path: null });
    expect((await publicRead(first.token)).statusCode).toBe(404);
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path: null,
    });

    const second = await turnOn(s);
    expect(second.token).not.toBe(first.token);
    expect((await publicRead(first.token)).statusCode).toBe(404);
    expect((await publicRead(second.token)).statusCode).toBe(200);

    expect(await trail(s.workspace.id)).toEqual([
      { eventType: 'workspace.public_record_on', actorId: s.owner.id },
      { eventType: 'workspace.public_record_off', actorId: s.owner.id },
      { eventType: 'workspace.public_record_on', actorId: s.owner.id },
    ]);
  });

  test('off while already off changes nothing and records nothing', async () => {
    const s = await senate();
    expect(await ok<unknown>(await turn(s, false))).toEqual({ path: null });
    expect(await trail(s.workspace.id)).toEqual([]);
  });
});

const renew = (s: Senate, actor: Actor = s.owner) =>
  call(`${s.ws}/public-record/renew`, actor, 'POST', {});

describe('a new address', () => {
  test('the owner moves the page: the old address and its checks are not found at once, the new one works; audited without either address', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const first = await turnOn(s);
    const { path } = await ok<{ path: string }>(await renew(s));
    const token = path.split('/').at(-1)!;
    expect(path).toBe(publicRecordPath(token));
    expect(token).not.toBe(first.token);
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path,
    });

    expect((await publicRead(first.token)).statusCode).toBe(404);
    expect((await verify(first.token, 'minutes', year.minutes.january)).statusCode).toBe(404);
    expect((await ok<PublicRecord>(await publicRead(token))).name).toBe('Student Senate');
    expect(await ok<unknown>(await verify(token, 'minutes', year.minutes.january))).toMatchObject({
      kind: 'minutes',
      result: 'intact',
    });

    expect(await trail(s.workspace.id)).toEqual([
      { eventType: 'workspace.public_record_on', actorId: s.owner.id },
      { eventType: 'workspace.public_record_rotated', actorId: s.owner.id },
    ]);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, s.workspace.id));
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain(first.token);
    expect(everything).not.toContain(token);
  });

  test('only an owner who may publish asks; an admin or agent is refused, and while off there is nothing to move', async () => {
    const s = await senate();
    const { path } = await turnOn(s);
    for (const actor of [s.admin, s.chair, s.guest]) {
      expect((await renew(s, actor)).statusCode).toBe(403);
    }
    expect((await renew(s, s.stranger)).statusCode).toBe(404);
    const agent = await ok<{ token: { secret: string } }>(
      await call(`${s.ws}/agents`, s.owner, 'POST', { name: 'Record bot', role: 'MEMBER' }),
      201,
    );
    const byAgent = await request(`${s.ws}/public-record/renew`, {
      method: 'POST',
      headers: { authorization: `Bearer ${agent.token.secret}` },
      payload: {},
    });
    expect(byAgent.statusCode).toBe(403);
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, s.owner.id));
    expect((await renew(s)).statusCode).toBe(403);
    await ownerDb
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(eq(users.id, s.owner.id));
    // Nothing moved for any of them.
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path,
    });

    await ok(await turn(s, false));
    expect((await renew(s)).statusCode).toBe(409);
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path: null,
    });
    expect((await trail(s.workspace.id)).map((row) => row.eventType)).toEqual([
      'workspace.public_record_on',
      'workspace.public_record_off',
    ]);
  });

  test('counts against the same hourly limit as the switch', async () => {
    const s = await senate();
    await turnOn(s);
    let last = 0;
    for (let i = 0; i < 20; i += 1) last = (await renew(s)).statusCode;
    expect(last).toBe(429);
  });
});

describe('addresses that are no page', () => {
  /** A read of the page from one network. */
  const readFrom = async (remoteAddress: string, token: string) => {
    const { app } = await getHarness();
    return app.inject({ method: 'GET', url: `/public/record/${token}`, remoteAddress });
  };

  test('are counted per network: one network’s misses never block another’s, nor its own reads of a live page', async () => {
    const s = await senate();
    const { token } = await turnOn(s);
    const guess = 'A'.repeat(43);
    let last = 0;
    for (let i = 0; i < 31; i += 1) last = (await readFrom('203.0.113.9', guess)).statusCode;
    expect(last).toBe(429);
    expect((await readFrom('198.51.100.7', guess)).statusCode).toBe(404);
    expect((await readFrom('203.0.113.9', token)).statusCode).toBe(200);
  });
});

/**
 * A senate's year so far: adopted, failed and withdrawn motions; January's
 * minutes approved in February and February's left as a draft (holding
 * February's failed and withdrawn motions and its agenda); decisions
 * decided, proposed and on a private board; a private document; a room
 * message and a direct message. Every canary written once.
 */
async function yearSoFar(s: Senate) {
  const fair = await settle(
    s,
    s.january,
    { text: 'Hold the spring fair on the lawn.' },
    { yes: 3, no: 0, abstain: 0 },
  );
  const paint = await settle(
    s,
    s.january,
    { text: 'Paint the common room green.' },
    { yes: 2, no: 0, abstain: 0 },
  );
  // Failed at January's meeting: recorded in January's minutes, which are approved.
  const rejected = await settle(
    s,
    s.january,
    { text: 'Rename the senate the Assembly.' },
    { yes: 0, no: 3, abstain: 0 },
  );

  // January's minutes, drafted, submitted and approved at February's meeting.
  const drafted = await ok<{ minutes: { id: string } }>(
    await call(`${s.january}/minutes`, s.chair),
    201,
  );
  const januaryMinutes = drafted.minutes.id;
  await ok(await call(`${s.ws}/minutes/${januaryMinutes}/submit`, s.chair));
  const approval = await settle(
    s,
    s.february,
    { minutes: { id: januaryMinutes, action: 'approve' } },
    { yes: 3, no: 0, abstain: 0 },
  );

  // Failed and withdrawn at February's meeting, whose minutes stay a draft.
  const failed = await settle(
    s,
    s.february,
    { text: `Rename the senate ${CANARY.failedMotion}.` },
    { yes: 0, no: 3, abstain: 0 },
  );
  const moved = await ok<Board>(
    await call(`${s.february}/motions`, s.ana, 'POST', {
      text: `Buy a ${CANARY.withdrawnMotion} for the office.`,
    }),
    201,
  );
  const withdrawn = moved.motions.at(-1)!.id;
  await ok(await call(`${s.ws}/motions/${withdrawn}/withdraw`, s.ana));

  // February's minutes: a draft, holding February's agenda and motions.
  await ok(await call(s.february, s.chair, 'PATCH', { agenda: `1. ${CANARY.draftMinutes}` }));
  const februaryDraft = await ok<{ minutes: { id: string } }>(
    await call(`${s.february}/minutes`, s.chair),
    201,
  );

  // Decisions: one decided on an open board, one only proposed, one decided on a private board.
  const open = await createProject(s.owner, s.workspace.id, 'Events');
  const fridays = await ok<{ decision: { id: string } }>(
    await call(`${s.ws}/decisions`, s.owner, 'POST', {
      title: 'Meet on Fridays',
      statement: 'The senate meets on Fridays',
      rationale: 'Fewer clashes with lectures',
      projectId: open.id,
      options: [
        { label: 'Friday', chosen: true, reason: 'Quiet day' },
        { label: 'Monday', chosen: false, reason: 'Too busy' },
      ],
    }),
    201,
  );
  await ok(await call(`${s.ws}/decisions/${fridays.decision.id}/decide`, s.owner));
  const proposed = await ok<{ decision: { id: string } }>(
    await call(`${s.ws}/decisions`, s.owner, 'POST', {
      title: 'Not yet decided',
      statement: `We might ${CANARY.proposedDecision}`,
    }),
    201,
  );
  const hidden = await ok<{ project: { id: string } }>(
    await call(`${s.ws}/projects`, s.owner, 'POST', {
      name: 'Discipline',
      key: 'DISC',
      private: true,
    }),
    201,
  );
  const secret = await ok<{ decision: { id: string } }>(
    await call(`${s.ws}/decisions`, s.owner, 'POST', {
      title: 'A private matter',
      statement: `We settled ${CANARY.privateDecision}`,
      projectId: hidden.project.id,
    }),
    201,
  );
  await ok(await call(`${s.ws}/decisions/${secret.decision.id}/decide`, s.owner));
  await ok(
    await call(`${s.ws}/documents`, s.owner, 'POST', {
      title: `Notes ${CANARY.privateDocument}`,
      projectId: hidden.project.id,
    }),
    201,
  );

  // A room and a direct message.
  const room = await ok<{ channel: { id: string } }>(
    await call(`${s.ws}/channels`, s.owner, 'POST', { name: 'senate' }),
    201,
  );
  await ok(
    await call(`${s.ws}/channels/${room.channel.id}/messages`, s.ana, 'POST', {
      body: `In the room: ${CANARY.room}`,
    }),
    201,
  );
  await turnOnDirect(s.owner, s.workspace.id);
  const conversation = await startWith(s.ana, s.workspace.id, s.ben);
  await say(s.ana, s.workspace.id, conversation, `Just between us: ${CANARY.direct}`);

  return {
    motions: { fair, paint, rejected, failed, withdrawn, approval },
    minutes: { january: januaryMinutes, februaryDraft: februaryDraft.minutes.id },
    decisions: { fridays: fridays.decision.id, proposed: proposed.decision.id },
    secretDecision: secret.decision.id,
  };
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

describe('what the page shows', () => {
  test('adopted main motions only, by seat, never by person, with totals only where they may show', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const record = await ok<PublicRecord>(await publicRead(token));

    const ids = record.motions.map((m) => m.id);
    expect(new Set(ids)).toEqual(
      new Set([year.motions.fair, year.motions.paint, year.motions.approval]),
    );
    const fair = record.motions.find((m) => m.id === year.motions.fair)!;
    expect(fair.text).toBe('Hold the spring fair on the lawn.');
    expect(fair.meeting.title).toBe('Senate, 12 January');
    expect(fair.method).toBe('voice');
    expect(fair.movedBy).toEqual({ seatName: 'President' });
    expect(fair.secondedBy).toEqual({ seatName: 'Treasurer' });
    expect(fair.totals).toEqual({ yes: 3, no: 0, abstain: 0 });
    expect(fair.tooFew).toBe(false);
    expect(fair.decision?.key).toMatch(/^DEC-\d+$/);

    // Two votes: adopted, with no breakdown.
    const paint = record.motions.find((m) => m.id === year.motions.paint)!;
    expect(paint.totals).toBeNull();
    expect(paint.tooFew).toBe(true);

    // No person's name in any motion or decision, only seats.
    const structured = JSON.stringify({ motions: record.motions, decisions: record.decisions });
    for (const name of Object.values(NAMES)) expect(structured).not.toContain(name);
    expect(structured).not.toContain('@robis.test');
  });

  test('approved minutes as approved, with their hash, signature and the statement it covers; never a draft', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const record = await ok<PublicRecord>(await publicRead(token));

    expect(record.minutes.map((m) => m.id)).toEqual([year.minutes.january]);
    const [january] = record.minutes;
    expect(january!.version).toBe(1);
    expect(january!.meeting.title).toBe('Senate, 12 January');
    expect(january!.text).toStartWith('# Minutes: Senate, 12 January');
    expect(january!.contentHash).toBe(sha256(january!.text));
    expect(january!.statement).toBe(
      minutesStatement({
        minutesId: january!.id,
        version: 1,
        contentHash: january!.contentHash,
        approvedAt: january!.approvedAt,
      }),
    );
    // Anyone with the listed keys can check it, without asking Robis.
    const keys = proofKeysFrom(TEST_PROOF_SIGNING_KEY, '');
    expect(january!.signature).not.toBeNull();
    expect(
      checkProofText(
        keys,
        january!.statement,
        january!.signature!.keyId,
        january!.signature!.value,
        january!.approvedAt,
      ).ok,
    ).toBe(true);
  });

  test('approved minutes are shown word for word, so what they record (a failed motion, who was present) is on the page; the motions list leaves a failed one out', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const record = await ok<PublicRecord>(await publicRead(token));
    expect(record.motions.map((m) => m.id)).not.toContain(year.motions.rejected);
    const [january] = record.minutes;
    expect(january!.text).toContain('> Rename the senate the Assembly.');
    expect(january!.text).toContain(`Present: ${NAMES.ana}, ${NAMES.ben}, ${NAMES.cy}.`);
    expect(january!.text).not.toContain('@robis.test');
  });

  test('decided decisions on open boards and from motions; never a proposed one or a private board’s', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const record = await ok<PublicRecord>(await publicRead(token));

    const ids = new Set(record.decisions.map((d) => d.id));
    expect(ids.has(year.decisions.fridays)).toBe(true);
    expect(ids.has(year.decisions.proposed)).toBe(false);
    expect(ids.has(year.secretDecision)).toBe(false);
    const fair = record.motions.find((m) => m.id === year.motions.fair)!;
    expect(ids.has(fair.decision!.id)).toBe(true);

    const fridays = record.decisions.find((d) => d.id === year.decisions.fridays)!;
    expect(fridays.title).toBe('Meet on Fridays');
    expect(fridays.status).toBe('decided');
    expect(fridays.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(fridays.options.map((o) => [o.label, o.chosen])).toEqual([
      ['Friday', true],
      ['Monday', false],
    ]);
    // The motion's decision is owned by the seat that moved it, shown by the seat.
    expect(record.decisions.find((d) => d.id === fair.decision!.id)!.ownerSeat).toBe('President');
  });

  test('the canary: no word from a DM, a room, a private board, draft minutes, a failed or withdrawn motion or a proposed decision appears', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const read = await publicRead(token);
    expect(read.statusCode).toBe(200);
    const record = read.json() as PublicRecord;
    const answers = [read.body];
    for (const minutes of record.minutes) {
      answers.push((await verify(token, 'minutes', minutes.id)).body);
    }
    for (const decision of record.decisions) {
      answers.push((await verify(token, 'decision', decision.id)).body);
    }
    for (const id of [year.decisions.proposed, year.secretDecision]) {
      answers.push((await verify(token, 'decision', id)).body);
    }
    answers.push((await verify(token, 'minutes', year.minutes.februaryDraft)).body);

    // Each canary is really there, in the workspace, for the record to leave out.
    const { ownerDb } = await getHarness();
    const [direct] = (await ownerDb.execute(
      `select count(*)::int as n from direct_messages where body like '%${CANARY.direct}%'`,
    )) as unknown as { n: number }[];
    expect(direct!.n).toBe(1);

    for (const answer of answers) {
      for (const word of Object.values(CANARY)) expect(answer).not.toContain(word);
    }
  });
});

describe('verify', () => {
  test('each approved minutes and decided decision checks out as intact', async () => {
    const s = await senate();
    await yearSoFar(s);
    const { token } = await turnOn(s);
    const record = await ok<PublicRecord>(await publicRead(token));
    expect(record.minutes.length).toBeGreaterThan(0);
    for (const minutes of record.minutes) {
      expect(await ok<unknown>(await verify(token, 'minutes', minutes.id))).toEqual({
        kind: 'minutes',
        result: 'intact',
      });
    }
    for (const decision of record.decisions) {
      expect(await ok<unknown>(await verify(token, 'decision', decision.id))).toEqual({
        kind: 'decision',
        result: 'intact',
      });
    }
  });

  test('a decision changed behind the app’s back shows as changed', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(decisions)
      .set({ statement: 'The senate meets on Mondays' })
      .where(eq(decisions.id, year.decisions.fridays));
    expect(await ok<unknown>(await verify(token, 'decision', year.decisions.fridays))).toEqual({
      kind: 'decision',
      result: 'changed',
    });
  });

  test('anything not on the page is not found, as is every check once the page is off', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const { token } = await turnOn(s);
    const missing = [
      ['decision', year.decisions.proposed],
      ['decision', year.secretDecision],
      ['minutes', year.minutes.februaryDraft],
      ['minutes', year.decisions.fridays],
      ['decision', year.minutes.january],
      ['motion', year.motions.fair],
      ['decision', 'not-an-id'],
    ] as const;
    for (const [kind, id] of missing) {
      expect([kind, id, (await verify(token, kind, id)).statusCode]).toEqual([kind, id, 404]);
    }
    await ok(await turn(s, false));
    expect((await verify(token, 'minutes', year.minutes.january)).statusCode).toBe(404);
    expect((await verify(token, 'decision', year.decisions.fridays)).statusCode).toBe(404);
  });

  test('one workspace’s address never checks another’s items', async () => {
    const s = await senate();
    const year = await yearSoFar(s);
    const otherOwner = await createActor('Other Owner');
    const other = await createWorkspace(otherOwner, 'Chess Club');
    const on = await ok<{ path: string }>(
      await call(`/workspaces/${other.id}/public-record`, otherOwner, 'PUT', { enabled: true }),
    );
    const otherToken = on.path.split('/').at(-1)!;
    expect((await verify(otherToken, 'minutes', year.minutes.january)).statusCode).toBe(404);
    expect((await verify(otherToken, 'decision', year.decisions.fridays)).statusCode).toBe(404);
    const otherRecord = await ok<PublicRecord>(await publicRead(otherToken));
    expect(otherRecord.motions).toEqual([]);
    expect(otherRecord.minutes).toEqual([]);
    expect(otherRecord.decisions).toEqual([]);
  });
});

describe('minutes drafted from the record', () => {
  test('never name a decision kept by a private board, even after the board is deleted', async () => {
    const s = await senate();
    const meetingId = s.january.split('/').at(-1)!;
    const hidden = await ok<{ project: { id: string } }>(
      await call(`${s.ws}/projects`, s.owner, 'POST', {
        name: 'Discipline',
        key: 'DISC',
        private: true,
      }),
      201,
    );
    const decide = async (title: string, projectId?: string) => {
      const made = await ok<{ decision: { id: string } }>(
        await call(`${s.ws}/decisions`, s.owner, 'POST', {
          title,
          statement: title,
          ...(projectId ? { projectId } : {}),
          sources: [{ kind: 'meeting', refId: meetingId }],
        }),
        201,
      );
      await ok(await call(`${s.ws}/decisions/${made.decision.id}/decide`, s.owner));
    };
    await decide(`Expel ${CANARY.privateDecision}`, hidden.project.id);
    await decide('Order new chairs');
    const gone = await call(`${s.ws}/projects/${hidden.project.id}`, s.owner, 'DELETE');
    expect(gone.statusCode).toBeLessThan(300);

    const drafted = await ok<{ minutes: { document: { id: string } } }>(
      await call(`${s.january}/minutes`, s.chair),
      201,
    );
    const { db } = await getHarness();
    const text = documentText(await loadDocument(db, drafted.minutes.document.id));
    expect(text).toContain('Order new chairs');
    expect(text).not.toContain(CANARY.privateDecision);
  });
});

describe('what turning it on would publish', () => {
  test('the owner sees how many of each the page would list, the same as it then lists', async () => {
    const s = await senate();
    await yearSoFar(s);
    const preview = await ok<{
      motions: number;
      minutes: number;
      decisions: number;
      notices: number;
    }>(await call(`${s.ws}/public-record/preview`, s.owner, 'GET'));
    expect(preview).toEqual({ motions: 3, minutes: 1, decisions: 4, notices: 0 });
    // Asking changes nothing: still off.
    expect(await ok<unknown>(await call(`${s.ws}/public-record`, s.owner, 'GET'))).toEqual({
      path: null,
    });

    const { token } = await turnOn(s);
    const record = await ok<PublicRecord>(await publicRead(token));
    expect(preview).toEqual({
      motions: record.motions.length,
      minutes: record.minutes.length,
      decisions: record.decisions.length,
      notices: record.notices.length,
    });
  });

  test('only an owner may ask; an admin or member is refused and a stranger finds nothing', async () => {
    const s = await senate();
    for (const actor of [s.admin, s.chair, s.guest]) {
      expect((await call(`${s.ws}/public-record/preview`, actor, 'GET')).statusCode).toBe(403);
    }
    expect((await call(`${s.ws}/public-record/preview`, s.stranger, 'GET')).statusCode).toBe(404);
  });
});
