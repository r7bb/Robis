import {
  type AuditActor,
  meetingPresence,
  memberNow,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import {
  isChair,
  type MeetingRow,
  type MotionRow,
  meetingIn,
  motionFamily,
  type Viewer,
  type VotingSeat,
} from './store.ts';

/**
 * What the motion writes (O4) share: who acts, the checks every step
 * makes (the chair, a meeting not called off, a seat that votes, someone
 * marked present), and the audit event each step records.
 */

export type Actor = AuditActor & { id: string };
export type Context = { workspaceId: string; viewer: Viewer; today: string };

/** The words an event names a motion by: its opening, enough to find it. */
const EXCERPT_LENGTH = 120;
const excerpt = (text: string) => text.slice(0, EXCERPT_LENGTH);
export const CLOSED = ['adopted', 'failed', 'withdrawn'] as const;

/** One step in a motion's trail: what happened, and what the entry says beside its words. */
export function event(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  motion: Pick<MotionRow, 'id' | 'text' | 'meetingId'>,
  { eventType, ...payload }: { eventType: string } & Record<string, unknown>,
) {
  return recordAudit(tx, actor, {
    workspaceId,
    entityType: 'motion',
    entityId: motion.id,
    eventType,
    payload: { meetingId: motion.meetingId, excerpt: excerpt(motion.text), ...payload },
  });
}

const notVoting = () =>
  ApiError.forbidden('Only holders of voting seats move, second and vote on motions');

const notTheMoversSeat = () =>
  ApiError.forbidden('Another voting seat seconds it, not the one that moved it');

/**
 * Which of the viewer's voting seats acts: the one named, or their only
 * one. Never `except` (the mover's seat, when seconding).
 */
export function seatActing(
  held: readonly VotingSeat[],
  viewer: Viewer,
  asked: string | undefined,
  except: string | null = null,
): VotingSeat {
  if (viewer.agent) throw notVoting();
  const yours = held.filter((seat) => seat.userId === viewer.id);
  if (yours.length === 0) throw notVoting();
  const may = yours.filter((seat) => seat.seatId !== except);
  if (asked) {
    const named = may.find((seat) => seat.seatId === asked);
    if (!named) throw asked === except ? notTheMoversSeat() : notVoting();
    return named;
  }
  if (may.length === 0) throw notTheMoversSeat();
  if (may.length > 1) throw ApiError.badRequest('Say which of your seats acts', 'which_seat');
  return may[0]!;
}

export function assertChair(meeting: MeetingRow, viewer: Viewer) {
  if (!isChair(meeting, viewer)) {
    throw ApiError.forbidden('Only the chair (the meeting’s organiser, or an admin) does that');
  }
}

/** Nothing more happens at a meeting that was called off. */
export function assertOpen(meeting: MeetingRow) {
  if (meeting.canceledAt) throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
}

/**
 * Someone who may be marked present at the workspace's meetings, by the
 * chair or by checking in: a person in the workspace. Never an agent:
 * people attend. Null for anyone else.
 */
export async function attendee(
  tx: Tx,
  workspaceId: string,
  userId: string,
): Promise<{ id: string; username: string } | null> {
  const [person] = await tx
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  return person ?? null;
}

/** Only someone the chair marked present votes. */
export async function assertPresent(
  tx: Tx,
  workspaceId: string,
  meetingId: string,
  userId: string,
) {
  const [here] = await tx
    .select({ userId: meetingPresence.userId })
    .from(meetingPresence)
    .where(
      and(
        eq(meetingPresence.workspaceId, workspaceId),
        eq(meetingPresence.meetingId, meetingId),
        eq(meetingPresence.userId, userId),
      ),
    );
  if (!here) {
    throw ApiError.conflict('The chair marks you present before you vote', 'not_present');
  }
}

export function noQuorum(quorum: { present: number; votingSeats: number; needed: number }) {
  return ApiError.conflict(
    `No quorum: ${quorum.present} of ${quorum.votingSeats} voting seats are present, and ${quorum.needed} are needed.`,
    'no_quorum',
  );
}

/**
 * The motion (its parent locked first, when an amendment) and its
 * meeting, the viewer its chair, the meeting not called off.
 */
export async function chairing(tx: Tx, ctx: Context & { motionId: string }) {
  const { motion, parent } = await motionFamily(tx, ctx.workspaceId, ctx.motionId);
  const meeting = await meetingIn(tx, ctx.workspaceId, motion.meetingId);
  assertChair(meeting, ctx.viewer);
  assertOpen(meeting);
  return { motion, parent, meeting };
}
