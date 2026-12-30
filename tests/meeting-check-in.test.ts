import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, meetingCheckIns, meetingPresence, meetings } from '@robis/database';
import { CHECK_IN_CODE_LENGTH, CHECK_IN_WRONG_CODES_ALLOWED, isCheckInCode } from '@robis/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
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
 * Self check-in at a meeting (organization mode). The chair (the meeting's
 * organiser, or an admin) opens it and gets a short code, once, to show the
 * room; a person in the workspace types it and is marked present, as if the
 * chair had ticked them. Only a hash of the code is kept. A wrong code
 * says so, and five of them for one meeting stop that person trying; a
 * closed or run-out check-in, another meeting's code, an agent and another
 * workspace are all refused.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Board = {
  present: { userId: string; name: string }[];
  checkIn: { open: boolean; expiresAt: string | null };
  you: { chair: boolean; present: boolean };
};

/** A club: an owner, a member who organises (and so chairs) the meeting, two members and a guest. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Chess Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const chair = await createActor('Chair');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Guest');
  for (const member of [chair, ana, ben]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  const mtg = await meeting(ws, chair, 'Club night');
  return { owner, workspace, ws, chair, ana, ben, guest, agent, mtg };
}

async function meeting(ws: string, organiser: Actor, title: string) {
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser,
    payload: { title, startsAt: new Date(Date.now() + 3_600_000) },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  return { id, path: `${ws}/meetings/${id}` };
}

type Who = { actor?: Actor; headers?: Record<string, string> };

const as = (who: Actor | Who): Who => ('cookie' in who ? { actor: who as Actor } : who);

function openCheckIn(path: string, who: Actor | Who) {
  return request(`${path}/check-in/open`, { method: 'POST', ...as(who) });
}

function closeCheckIn(path: string, who: Actor | Who) {
  return request(`${path}/check-in/close`, { method: 'POST', ...as(who) });
}

function checkIn(path: string, who: Actor | Who, code: string) {
  return request(`${path}/check-in`, { method: 'POST', ...as(who), payload: { code } });
}

/** Open check-in as the chair, and the code it gave. */
async function opened(path: string, chair: Actor) {
  const response = await openCheckIn(path, chair);
  expect(response.statusCode).toBe(201);
  return response.json() as { code: string; expiresAt: string; board: Board };
}

async function presence(meetingId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ userId: meetingPresence.userId, markedBy: meetingPresence.markedBy })
    .from(meetingPresence)
    .where(eq(meetingPresence.meetingId, meetingId));
}

async function events(meetingId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      eventType: auditEvents.eventType,
      actorId: auditEvents.actorId,
      payload: auditEvents.payload,
      personal: auditEvents.personal,
      subjectId: auditEvents.personalSubjectId,
    })
    .from(auditEvents)
    .where(eq(auditEvents.entityId, meetingId))
    .orderBy(asc(auditEvents.seq));
}

/** A code that is not `code`, of the right shape. */
const otherThan = (code: string) => (code === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA');

describe('opening and closing check-in', () => {
  test('the chair opens it and gets a code once; the database keeps only a hash of it', async () => {
    const s = await club();
    const { code, expiresAt, board } = await opened(s.mtg.path, s.chair);
    expect(code).toHaveLength(CHECK_IN_CODE_LENGTH);
    expect(isCheckInCode(code)).toBe(true);
    expect(board.checkIn.open).toBe(true);
    expect(new Date(board.checkIn.expiresAt!).getTime()).toBe(new Date(expiresAt).getTime());
    const hours = (new Date(expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(2.9);
    expect(hours).toBeLessThanOrEqual(3);

    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select()
      .from(meetingCheckIns)
      .where(eq(meetingCheckIns.meetingId, s.mtg.id));
    expect(row!.openedBy).toBe(s.chair.id);
    expect(row!.closedAt).toBeNull();
    expect(row!.codeHash).not.toContain(code);
    // Nowhere in the trail either.
    const trail = await events(s.mtg.id);
    expect(trail.map((one) => one.eventType)).toContain('meeting.check_in_opened');
    expect(JSON.stringify(trail)).not.toContain(code);

    // Everyone reading the meeting sees that it is open, and never the code.
    const read = await request(`${s.mtg.path}/motions`, { actor: s.ana });
    expect(read.statusCode).toBe(200);
    expect((read.json() as Board).checkIn.open).toBe(true);
    expect(read.body).not.toContain(code);
  });

  test('an admin opens it too; a member, a guest and an agent are refused', async () => {
    const s = await club();
    expect((await openCheckIn(s.mtg.path, s.ana)).statusCode).toBe(403);
    expect((await openCheckIn(s.mtg.path, s.guest)).statusCode).toBe(403);
    expect((await openCheckIn(s.mtg.path, { headers: s.agent })).statusCode).toBe(403);
    expect((await closeCheckIn(s.mtg.path, s.ana)).statusCode).toBe(403);
    expect((await closeCheckIn(s.mtg.path, { headers: s.agent })).statusCode).toBe(403);
    expect((await openCheckIn(s.mtg.path, s.owner)).statusCode).toBe(201);
  });

  test('a meeting called off cannot open check-in', async () => {
    const s = await club();
    const { ownerDb } = await getHarness();
    await ownerDb.update(meetings).set({ canceledAt: new Date() }).where(eq(meetings.id, s.mtg.id));
    const refused = await openCheckIn(s.mtg.path, s.chair);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('meeting_canceled');
  });

  test('closing stops the code; those already checked in stay present', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    expect((await checkIn(s.mtg.path, s.ana, code)).statusCode).toBe(200);
    const closed = await closeCheckIn(s.mtg.path, s.chair);
    expect(closed.statusCode).toBe(200);
    expect((closed.json() as Board).checkIn).toEqual({ open: false, expiresAt: null });
    const late = await checkIn(s.mtg.path, s.ben, code);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('check_in_closed');
    expect((await presence(s.mtg.id)).map((row) => row.userId)).toEqual([s.ana.id]);
    // Closing again changes nothing and writes nothing more.
    expect((await closeCheckIn(s.mtg.path, s.chair)).statusCode).toBe(200);
    const closings = (await events(s.mtg.id)).filter(
      (one) => one.eventType === 'meeting.check_in_closed',
    );
    expect(closings).toHaveLength(1);
  });

  test('opening again makes a new code, and the old one stops working', async () => {
    const s = await club();
    const first = await opened(s.mtg.path, s.chair);
    let second = await opened(s.mtg.path, s.chair);
    // One in about a billion draws the same code twice; draw again then.
    while (second.code === first.code) second = await opened(s.mtg.path, s.chair);
    const old = await checkIn(s.mtg.path, s.ana, first.code);
    expect(old.statusCode).toBe(400);
    expect(old.json().error).toBe('wrong_code');
    expect((await checkIn(s.mtg.path, s.ana, second.code)).statusCode).toBe(200);
  });

  test('a closed check-in opens again with a new code', async () => {
    const s = await club();
    await opened(s.mtg.path, s.chair);
    await closeCheckIn(s.mtg.path, s.chair);
    const again = await opened(s.mtg.path, s.chair);
    expect(again.board.checkIn.open).toBe(true);
    expect((await checkIn(s.mtg.path, s.ben, again.code)).statusCode).toBe(200);
  });
});

describe('checking in', () => {
  test('the right code marks you present, by yourself, with an entry in the trail', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    // Typed loosely: small letters, a space and a dash are all fine.
    const loose = `${code.slice(0, 3).toLowerCase()} -${code.slice(3)} `;
    const done = await checkIn(s.mtg.path, s.ana, loose);
    expect(done.statusCode).toBe(200);
    const board = done.json() as Board;
    expect(board.you.present).toBe(true);
    expect(board.present.map((person) => person.userId)).toEqual([s.ana.id]);
    expect(await presence(s.mtg.id)).toEqual([{ userId: s.ana.id, markedBy: s.ana.id }]);

    const entry = (await events(s.mtg.id)).find((one) => one.eventType === 'meeting.checked_in');
    expect(entry).toBeDefined();
    expect(entry!.actorId).toBe(s.ana.id);
    expect(entry!.subjectId).toBe(s.ana.id);
    expect(JSON.parse(entry!.payload)).toEqual({ title: 'Club night' });
    expect(JSON.parse(entry!.personal!)).toEqual({ username: s.ana.username });

    // The chair's view shows them present.
    const chairView = await request(`${s.mtg.path}/motions`, { actor: s.chair });
    expect((chairView.json() as Board).present.map((person) => person.userId)).toEqual([s.ana.id]);
  });

  test('checking in twice, or after the chair marked you, changes nothing', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const marked = await request(`${s.mtg.path}/attendance`, {
      method: 'PUT',
      actor: s.chair,
      payload: { userId: s.ben.id, present: true },
    });
    expect(marked.statusCode).toBe(200);
    expect((await checkIn(s.mtg.path, s.ben, code)).statusCode).toBe(200);
    expect((await checkIn(s.mtg.path, s.ana, code)).statusCode).toBe(200);
    expect((await checkIn(s.mtg.path, s.ana, code)).statusCode).toBe(200);
    const rows = await presence(s.mtg.id);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.userId === s.ben.id)!.markedBy).toBe(s.chair.id);
    const checkedIn = (await events(s.mtg.id)).filter(
      (one) => one.eventType === 'meeting.checked_in',
    );
    expect(checkedIn).toHaveLength(1);
  });

  test('a guest in the workspace checks in as well', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    expect((await checkIn(s.mtg.path, s.guest, code)).statusCode).toBe(200);
    expect((await presence(s.mtg.id)).map((row) => row.userId)).toEqual([s.guest.id]);
  });

  test('a wrong code is refused and marks nobody', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    for (const wrong of [otherThan(code), 'ABC', '0O1IL0', '!!!!!!']) {
      const refused = await checkIn(s.mtg.path, s.ana, wrong);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('wrong_code');
    }
    expect(await presence(s.mtg.id)).toEqual([]);
  });

  test('a blank code is refused before it is checked', async () => {
    const s = await club();
    await opened(s.mtg.path, s.chair);
    expect((await checkIn(s.mtg.path, s.ana, '   ')).statusCode).toBe(400);
    expect((await checkIn(s.mtg.path, s.ana, 'A'.repeat(21))).statusCode).toBe(400);
  });

  test('before check-in opens, a code is refused', async () => {
    const s = await club();
    const refused = await checkIn(s.mtg.path, s.ana, 'ABCDEF');
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('check_in_closed');
  });

  test('a code that has run out is refused, and the board says check-in is shut', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetingCheckIns)
      .set({
        openedAt: sql`now() - interval '4 hours'`,
        expiresAt: sql`now() - interval '1 hour'`,
      })
      .where(eq(meetingCheckIns.meetingId, s.mtg.id));
    const refused = await checkIn(s.mtg.path, s.ana, code);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('check_in_closed');
    const read = await request(`${s.mtg.path}/motions`, { actor: s.ana });
    expect((read.json() as Board).checkIn).toEqual({ open: false, expiresAt: null });
    expect(await presence(s.mtg.id)).toEqual([]);
  });

  test('a meeting called off takes no check-ins', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const { ownerDb } = await getHarness();
    await ownerDb.update(meetings).set({ canceledAt: new Date() }).where(eq(meetings.id, s.mtg.id));
    const refused = await checkIn(s.mtg.path, s.ana, code);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('meeting_canceled');
  });

  test('one meeting’s code does not check anyone in to another', async () => {
    const s = await club();
    const other = await meeting(s.ws, s.chair, 'Committee');
    const { code } = await opened(s.mtg.path, s.chair);
    // Not open there at all.
    expect((await checkIn(other.path, s.ana, code)).statusCode).toBe(409);
    // Open there with its own code: this one is still wrong.
    const theirs = await opened(other.path, s.chair);
    if (theirs.code !== code) {
      const refused = await checkIn(other.path, s.ana, code);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('wrong_code');
    }
    // Even a hash copied across does not carry the code with it: it is bound to its meeting.
    const { ownerDb } = await getHarness();
    const [first] = await ownerDb
      .select({ codeHash: meetingCheckIns.codeHash })
      .from(meetingCheckIns)
      .where(eq(meetingCheckIns.meetingId, s.mtg.id));
    await ownerDb
      .update(meetingCheckIns)
      .set({ codeHash: first!.codeHash })
      .where(eq(meetingCheckIns.meetingId, other.id));
    const copied = await checkIn(other.path, s.ana, code);
    expect(copied.statusCode).toBe(400);
    expect(await presence(other.id)).toEqual([]);
  });

  test('another workspace cannot use the code, nor see the meeting', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const outsider = await createActor('Outsider');
    const theirs = await createWorkspace(outsider, 'Other Club');
    await turnOnOrganizationMode(outsider, theirs.id);
    // Not a member here: the workspace is not found.
    expect((await checkIn(s.mtg.path, outsider, code)).statusCode).toBe(404);
    // Through their own workspace, the meeting is not found.
    const through = await checkIn(`/workspaces/${theirs.id}/meetings/${s.mtg.id}`, outsider, code);
    expect(through.statusCode).toBe(404);
    expect(await presence(s.mtg.id)).toEqual([]);
  });

  test('an agent never checks in, even with the right code', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const refused = await checkIn(s.mtg.path, { headers: s.agent }, code);
    expect(refused.statusCode).toBe(403);
    expect(await presence(s.mtg.id)).toEqual([]);
  });

  test('after five wrong codes for a meeting, even the right one is refused for that person', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    for (let i = 0; i < CHECK_IN_WRONG_CODES_ALLOWED; i++) {
      expect((await checkIn(s.mtg.path, s.ana, otherThan(code))).statusCode).toBe(400);
    }
    const stopped = await checkIn(s.mtg.path, s.ana, code);
    expect(stopped.statusCode).toBe(429);
    expect(stopped.json().error).toBe('too_many_codes');
    // A new code does not reset the count for them.
    const again = await opened(s.mtg.path, s.chair);
    expect((await checkIn(s.mtg.path, s.ana, again.code)).statusCode).toBe(429);
    // Someone else still checks in, and the chair can still mark Ana.
    expect((await checkIn(s.mtg.path, s.ben, again.code)).statusCode).toBe(200);
    const marked = await request(`${s.mtg.path}/attendance`, {
      method: 'PUT',
      actor: s.chair,
      payload: { userId: s.ana.id, present: true },
    });
    expect(marked.statusCode).toBe(200);
    const rows = await presence(s.mtg.id);
    expect(rows.map((row) => row.userId).sort()).toEqual([s.ana.id, s.ben.id].sort());
  });

  test('a burst of wrong codes at once gets no more than five tries', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const burst = await Promise.all(
      Array.from({ length: 12 }, () => checkIn(s.mtg.path, s.ana, otherThan(code))),
    );
    const statuses = burst.map((response) => response.statusCode);
    expect(statuses.filter((status) => status === 400)).toHaveLength(CHECK_IN_WRONG_CODES_ALLOWED);
    expect(statuses.filter((status) => status === 429)).toHaveLength(
      12 - CHECK_IN_WRONG_CODES_ALLOWED,
    );
    expect((await checkIn(s.mtg.path, s.ana, code)).statusCode).toBe(429);
  });

  test('spelling the meeting id in capitals does not start a fresh count', async () => {
    const s = await club();
    const { code } = await opened(s.mtg.path, s.chair);
    const shouted = s.mtg.path.replace(s.mtg.id, s.mtg.id.toUpperCase());
    for (let i = 0; i < CHECK_IN_WRONG_CODES_ALLOWED; i++) {
      expect((await checkIn(s.mtg.path, s.ana, otherThan(code))).statusCode).toBe(400);
    }
    expect((await checkIn(shouted, s.ana, otherThan(code))).statusCode).toBe(429);
    expect((await checkIn(shouted, s.ana, code)).statusCode).toBe(429);
  });

  test('wrong codes for one meeting do not count against another', async () => {
    const s = await club();
    const other = await meeting(s.ws, s.chair, 'Committee');
    const here = await opened(s.mtg.path, s.chair);
    const there = await opened(other.path, s.chair);
    for (let i = 0; i < CHECK_IN_WRONG_CODES_ALLOWED; i++) {
      await checkIn(s.mtg.path, s.ana, otherThan(here.code));
    }
    expect((await checkIn(s.mtg.path, s.ana, here.code)).statusCode).toBe(429);
    expect((await checkIn(other.path, s.ana, there.code)).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ userId: meetingPresence.userId })
      .from(meetingPresence)
      .where(and(eq(meetingPresence.meetingId, other.id), eq(meetingPresence.userId, s.ana.id)));
    expect(rows).toHaveLength(1);
  });

  test('the meetings list says which meetings have check-in open, never the code', async () => {
    const s = await club();
    const listed = async () => {
      const response = await request(`${s.ws}/meetings`, { actor: s.ana });
      expect(response.statusCode).toBe(200);
      return response.json().meetings.find((m: { id: string }) => m.id === s.mtg.id);
    };
    expect((await listed()).checkInOpen).toBe(false);
    const { code } = await opened(s.mtg.path, s.chair);
    const open = await listed();
    expect(open.checkInOpen).toBe(true);
    expect(JSON.stringify(open)).not.toContain(code);
    expect((await closeCheckIn(s.mtg.path, s.chair)).statusCode).toBe(200);
    expect((await listed()).checkInOpen).toBe(false);
  });
});
