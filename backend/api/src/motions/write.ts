import {
  holdLock,
  meetingPresence,
  motions,
  motionTotals,
  quorumRules,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  castByHolders,
  type MinutesAction,
  MOTIONS_PER_MEETING,
  type MotionMethod,
  motionClosed,
  type QuorumRule,
} from '@robis/shared';
import { and, count, eq, inArray, notInArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { assertMinutesMotion } from '../minutes/write.ts';
import {
  type Actor,
  assertChair,
  assertOpen,
  CLOSED,
  type Context,
  chairing,
  event,
  noQuorum,
  seatActing,
} from './common.ts';
import { isChair, meetingIn, motionFamily, motionIn, quorumAt, votingSeats } from './store.ts';

/**
 * Motions' writes (O4) up to the vote, each inside the caller's
 * transaction with its audit event: move, second, debate, call the vote,
 * withdraw, attendance and the quorum rule. The routes check who may be
 * here at all; these keep the rules: only holders of voting seats move
 * and second (one person never both), the chair runs the meeting, and the
 * vote waits for quorum and for open amendments. Votes are in `vote.ts`.
 */

/** Motions on a meeting, amendments included, one writer at a time for the count. */
const meetingLock = (meetingId: string) => `motions:${meetingId}`;

/** What a motion about minutes names (O5): them, and whether it approves or corrects them. */
type AboutMinutes = { id: string; action: MinutesAction; text?: string };

/**
 * Move a motion, an amendment of one in debate, or a motion to approve or
 * correct minutes of an earlier meeting. Returns the meeting.
 */
export async function moveMotion(
  tx: Tx,
  actor: Actor,
  ctx: Context & {
    meetingId: string;
    text: string;
    seatId?: string;
    parentMotionId?: string;
    minutes?: AboutMinutes;
  },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const meeting = await meetingIn(tx, workspaceId, ctx.meetingId);
  assertOpen(meeting);
  const seat = seatActing(await votingSeats(tx, workspaceId, ctx.today), viewer, ctx.seatId);
  await holdLock(tx, meetingLock(meeting.id));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(motions)
    .where(and(eq(motions.workspaceId, workspaceId), eq(motions.meetingId, meeting.id)));
  if (n >= MOTIONS_PER_MEETING) {
    throw ApiError.conflict(`A meeting holds at most ${MOTIONS_PER_MEETING} motions`, 'too_many');
  }
  if (ctx.parentMotionId && ctx.minutes) {
    throw ApiError.badRequest('An amendment amends words, not minutes', 'amendment_of_minutes');
  }
  if (ctx.minutes) await assertMinutesMotion(tx, workspaceId, meeting.id, ctx.minutes);
  if (ctx.parentMotionId) {
    const parent = await motionIn(tx, workspaceId, ctx.parentMotionId, { lock: 'update' });
    if (parent.meetingId !== meeting.id) throw ApiError.notFound('Motion not found');
    // To change a correction, withdraw it and move another with the words wanted.
    if (parent.minutesId) {
      throw ApiError.conflict(
        'A motion on minutes is not amended: withdraw it and move another',
        'minutes_motion_not_amended',
      );
    }
    if (parent.parentMotionId) {
      throw ApiError.conflict('An amendment is not amended again', 'amendment_of_amendment');
    }
    if (parent.state !== 'debating') {
      throw ApiError.conflict('A motion is amended while it is debated', 'not_in_debate');
    }
  }
  const [made] = await tx
    .insert(motions)
    .values({
      workspaceId,
      meetingId: meeting.id,
      text: ctx.text,
      originalText: ctx.text,
      movedBySeatId: seat.seatId,
      movedByUserId: viewer.id,
      parentMotionId: ctx.parentMotionId ?? null,
      ...(ctx.minutes
        ? {
            minutesId: ctx.minutes.id,
            minutesAction: ctx.minutes.action,
            minutesText: ctx.minutes.action === 'correct' ? (ctx.minutes.text ?? null) : null,
          }
        : {}),
    })
    .returning();
  await event(tx, actor, workspaceId, made!, {
    eventType: 'motion.moved',
    seatId: seat.seatId,
    seat: seat.seatName,
    ...(ctx.parentMotionId ? { amends: ctx.parentMotionId } : {}),
    ...(ctx.minutes ? { minutesId: ctx.minutes.id, minutesAction: ctx.minutes.action } : {}),
  });
  return meeting.id;
}

/** Second a motion: another person, from a voting seat other than the mover's. */
export async function secondMotion(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; seatId?: string },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'update' });
  assertOpen(await meetingIn(tx, workspaceId, motion.meetingId));
  const held = await votingSeats(tx, workspaceId, ctx.today);
  const seat = seatActing(held, viewer, ctx.seatId, motion.movedBySeatId);
  if (motion.movedByUserId === viewer.id) {
    throw ApiError.conflict(
      'Someone else seconds a motion, not the person who moved it, from any seat',
      'same_person',
    );
  }
  if (motion.state !== 'moved') {
    throw ApiError.conflict('Only a motion just moved is seconded', 'not_moved');
  }
  await tx
    .update(motions)
    .set({ state: 'seconded', secondedBySeatId: seat.seatId, secondedByUserId: viewer.id })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  await event(tx, actor, workspaceId, motion, {
    eventType: 'motion.seconded',
    seatId: seat.seatId,
    seat: seat.seatName,
  });
  return motion.meetingId;
}

/** Open debate on a seconded motion: the chair's. */
export async function openDebate(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string },
): Promise<string> {
  const { motion } = await chairing(tx, ctx);
  if (motion.state !== 'seconded') {
    throw ApiError.conflict('Debate opens on a seconded motion', 'not_seconded');
  }
  await tx
    .update(motions)
    .set({ state: 'debating' })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, ctx.workspaceId)));
  await event(tx, actor, ctx.workspaceId, motion, { eventType: 'motion.debate_opened' });
  return motion.meetingId;
}

/** Whether an amendment on the motion is still open. */
async function amendmentOpen(tx: Tx, workspaceId: string, motionId: string) {
  const [open] = await tx
    .select({ id: motions.id })
    .from(motions)
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.parentMotionId, motionId),
        notInArray(motions.state, [...CLOSED]),
      ),
    )
    .limit(1);
  return Boolean(open);
}

/** Call the vote on a motion in debate, by a method: the chair's, and only with quorum. */
export async function openVote(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; method: MotionMethod },
): Promise<string> {
  const { workspaceId } = ctx;
  const { motion, meeting } = await chairing(tx, ctx);
  if (motion.state !== 'debating') {
    throw ApiError.conflict('The vote is called on a motion in debate', 'not_in_debate');
  }
  if (!motion.parentMotionId && (await amendmentOpen(tx, workspaceId, motion.id))) {
    throw ApiError.conflict('Settle the open amendment first', 'amendment_open');
  }
  const quorum = await quorumAt(tx, workspaceId, meeting.id, ctx.today);
  if (!quorum.met) throw noQuorum(quorum);
  await tx
    .update(motions)
    .set({ state: 'voting', method: ctx.method, openedAt: new Date() })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  if (castByHolders(ctx.method)) {
    // Counted up as votes are cast; a voice vote's totals come when it closes.
    await tx.insert(motionTotals).values({ motionId: motion.id, workspaceId });
  }
  await event(tx, actor, workspaceId, motion, {
    eventType: 'motion.vote_opened',
    method: ctx.method,
    present: quorum.present,
    needed: quorum.needed,
  });
  return motion.meetingId;
}

/**
 * Withdraw a motion before its vote: by the holder of the seat that moved
 * it, or the chair. Its open amendments are withdrawn with it, but not
 * while one of them is being voted on. Locks go parent, then children.
 */
export async function withdrawMotion(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const { motion } = await motionFamily(tx, workspaceId, ctx.motionId);
  const meeting = await meetingIn(tx, workspaceId, motion.meetingId);
  assertOpen(meeting);
  const held = await votingSeats(tx, workspaceId, ctx.today);
  const holdsMover =
    !viewer.agent &&
    held.some((seat) => seat.seatId === motion.movedBySeatId && seat.userId === viewer.id);
  if (!holdsMover && !isChair(meeting, viewer)) {
    throw ApiError.forbidden('Only its mover or the chair withdraws a motion');
  }
  if (motion.state === 'voting' || motionClosed(motion.state)) {
    throw ApiError.conflict('A motion is withdrawn before its vote', 'too_late');
  }
  const now = new Date();
  const open = await tx
    .select()
    .from(motions)
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.parentMotionId, motion.id),
        notInArray(motions.state, [...CLOSED]),
      ),
    )
    .for('update');
  if (open.some((one) => one.state === 'voting')) {
    throw ApiError.conflict('An amendment of it is being voted on', 'amendment_voting');
  }
  const gone = [motion, ...open];
  await tx
    .update(motions)
    .set({ state: 'withdrawn', closedAt: now })
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        inArray(
          motions.id,
          gone.map((one) => one.id),
        ),
      ),
    );
  for (const one of [...open, motion]) {
    await event(tx, actor, workspaceId, one, { eventType: 'motion.withdrawn' });
  }
  return motion.meetingId;
}

/** Mark a member present at the meeting, or not: the chair's. */
export async function setPresence(
  tx: Tx,
  actor: Actor,
  ctx: Context & { meetingId: string; userId: string; present: boolean },
): Promise<string> {
  const { workspaceId } = ctx;
  const meeting = await meetingIn(tx, workspaceId, ctx.meetingId);
  assertChair(meeting, ctx.viewer);
  assertOpen(meeting);
  const [person] = await tx
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, ctx.userId),
        // People attend; an agent is never marked present.
        eq(users.kind, 'human'),
      ),
    );
  if (!person) throw ApiError.badRequest('Mark a person in this workspace', 'not_a_member');
  const where = and(
    eq(meetingPresence.workspaceId, workspaceId),
    eq(meetingPresence.meetingId, meeting.id),
    eq(meetingPresence.userId, person.id),
  );
  const changed = ctx.present
    ? await tx
        .insert(meetingPresence)
        .values({ meetingId: meeting.id, workspaceId, userId: person.id, markedBy: actor.id })
        .onConflictDoNothing()
        .returning({ userId: meetingPresence.userId })
    : await tx.delete(meetingPresence).where(where).returning({ userId: meetingPresence.userId });
  if (changed.length === 0) return meeting.id;
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.attendance_set',
    payload: { title: meeting.title, present: ctx.present },
    personal: { subjectId: person.id, fields: { username: person.username } },
  });
  return meeting.id;
}

/** Set the workspace's quorum rule. */
export async function setQuorumRule(
  tx: Tx,
  actor: Actor,
  { workspaceId, rule }: { workspaceId: string; rule: QuorumRule },
) {
  const value = rule.kind === 'majority' ? null : rule.value;
  await tx
    .insert(quorumRules)
    .values({ workspaceId, kind: rule.kind, value, updatedBy: actor.id })
    .onConflictDoUpdate({
      target: quorumRules.workspaceId,
      set: { kind: rule.kind, value, updatedBy: actor.id, updatedAt: new Date() },
    });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.quorum_rule_set',
    payload: { kind: rule.kind, value },
  });
}
