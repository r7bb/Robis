import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { meetingCheckIns, meetingPresence, recordAudit, type Tx } from '@robis/database';
import {
  CHECK_IN_CODE_ALPHABET,
  CHECK_IN_CODE_LENGTH,
  CHECK_IN_OPEN_MS,
  isCheckInCode,
  normaliseCheckInCode,
} from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type Actor, assertChair, assertOpen, attendee, type Context } from './common.ts';
import { meetingIn } from './store.ts';

/**
 * Self check-in at a meeting (organization mode). The chair opens it and
 * gets a short code, once, to show the room; each person there types it
 * and is marked present, as if the chair had ticked them. Only a hash of
 * the code is kept, over the meeting and the code together, so a code
 * from one meeting never opens another, and the server cannot show it
 * again: the chair who lost it opens check-in again, for a new code that
 * replaces the old one. Wrong tries are counted by the route, outside the
 * transaction, so a refusal still counts.
 */

/** A fresh code: each character drawn evenly from the unambiguous alphabet. */
export function makeCheckInCode(): string {
  let code = '';
  for (let i = 0; i < CHECK_IN_CODE_LENGTH; i++) {
    code += CHECK_IN_CODE_ALPHABET[randomInt(CHECK_IN_CODE_ALPHABET.length)];
  }
  return code;
}

/** What is kept for a code: SHA-256 over the meeting and the code, in base64url. */
export function checkInCodeHash(meetingId: string, code: string): string {
  return createHash('sha256').update(`${meetingId}\n${code}`).digest('base64url');
}

/** Whether a typed code is the meeting's, compared in constant time. */
export function checkInCodeMatches(meetingId: string, typed: string, storedHash: string): boolean {
  const code = normaliseCheckInCode(typed);
  // A code of the wrong shape is still hashed and compared, so it costs the same.
  const given = Buffer.from(checkInCodeHash(meetingId, isCheckInCode(code) ? code : `!${code}`));
  const expected = Buffer.from(storedHash);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The meeting the chair runs, not called off. */
async function chairedMeeting(tx: Tx, ctx: Context & { meetingId: string }) {
  const meeting = await meetingIn(tx, ctx.workspaceId, ctx.meetingId);
  assertChair(meeting, ctx.viewer);
  assertOpen(meeting);
  return meeting;
}

/**
 * Open check-in, or open it again with a new code: the chair's. Returns
 * the code, the only time it is ever given out, and when it stops working.
 */
export async function openCheckIn(
  tx: Tx,
  actor: Actor,
  ctx: Context & { meetingId: string },
): Promise<{ meetingId: string; code: string; expiresAt: Date }> {
  const meeting = await chairedMeeting(tx, ctx);
  const code = makeCheckInCode();
  const values = {
    codeHash: checkInCodeHash(meeting.id, code),
    openedBy: actor.id,
    openedAt: sql`now()`,
    // Counted by the database's clock, as the check is, so instances never disagree.
    expiresAt: sql`now() + make_interval(secs => ${CHECK_IN_OPEN_MS / 1000})`,
    closedAt: null,
  };
  const [row] = await tx
    .insert(meetingCheckIns)
    .values({ meetingId: meeting.id, workspaceId: ctx.workspaceId, ...values })
    .onConflictDoUpdate({ target: meetingCheckIns.meetingId, set: values })
    .returning({ expiresAt: meetingCheckIns.expiresAt });
  await recordAudit(tx, actor, {
    workspaceId: ctx.workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.check_in_opened',
    // Never the code: the trail is read by more people than the room.
    payload: { title: meeting.title, expiresAt: row!.expiresAt.toISOString() },
  });
  return { meetingId: meeting.id, code, expiresAt: row!.expiresAt };
}

/** Close check-in: the chair's. Its code stops working; closing twice changes nothing. */
export async function closeCheckIn(
  tx: Tx,
  actor: Actor,
  ctx: Context & { meetingId: string },
): Promise<string> {
  const meeting = await chairedMeeting(tx, ctx);
  const closed = await tx
    .update(meetingCheckIns)
    .set({ closedAt: sql`now()` })
    .where(
      and(
        eq(meetingCheckIns.workspaceId, ctx.workspaceId),
        eq(meetingCheckIns.meetingId, meeting.id),
        sql`${meetingCheckIns.closedAt} is null`,
      ),
    )
    .returning({ meetingId: meetingCheckIns.meetingId });
  if (closed.length > 0) {
    await recordAudit(tx, actor, {
      workspaceId: ctx.workspaceId,
      entityType: 'meeting',
      entityId: meeting.id,
      eventType: 'meeting.check_in_closed',
      payload: { title: meeting.title },
    });
  }
  return meeting.id;
}

/**
 * Check yourself in with the code shown in the room: a person in the
 * workspace, never an agent, while check-in is open. A wrong code changes
 * nothing and says so (`matched: false`), for the route to count it.
 * Someone already marked present stays as they were.
 */
export async function checkInSelf(
  tx: Tx,
  actor: Actor,
  ctx: Context & { meetingId: string; code: string },
): Promise<{ meetingId: string; matched: boolean }> {
  const { workspaceId, viewer } = ctx;
  if (viewer.agent) throw ApiError.forbidden('People check in; an agent never does');
  const meeting = await meetingIn(tx, workspaceId, ctx.meetingId);
  assertOpen(meeting);
  const person = await attendee(tx, workspaceId, viewer.id);
  if (!person) throw ApiError.forbidden('People in this workspace check in');
  const [open] = await tx
    .select({ codeHash: meetingCheckIns.codeHash })
    .from(meetingCheckIns)
    .where(
      and(
        eq(meetingCheckIns.workspaceId, workspaceId),
        eq(meetingCheckIns.meetingId, meeting.id),
        sql`${meetingCheckIns.closedAt} is null`,
        sql`${meetingCheckIns.expiresAt} > now()`,
      ),
    );
  if (!open) {
    throw ApiError.conflict(
      'Check-in is not open for this meeting. Ask the chair to open it, or to mark you present.',
      'check_in_closed',
    );
  }
  if (!checkInCodeMatches(meeting.id, ctx.code, open.codeHash)) {
    return { meetingId: meeting.id, matched: false };
  }
  const added = await tx
    .insert(meetingPresence)
    .values({ meetingId: meeting.id, workspaceId, userId: person.id, markedBy: person.id })
    .onConflictDoNothing()
    .returning({ userId: meetingPresence.userId });
  if (added.length > 0) {
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'meeting',
      entityId: meeting.id,
      eventType: 'meeting.checked_in',
      payload: { title: meeting.title },
      personal: { subjectId: person.id, fields: { username: person.username } },
    });
  }
  return { meetingId: meeting.id, matched: true };
}
