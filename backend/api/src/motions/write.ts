import {
  type AuditActor,
  holdLock,
  meetingPresence,
  motionBallots,
  motions,
  motionTotals,
  motionVotes,
  quorumRules,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  castByHolders,
  type Locale,
  type MinutesAction,
  MOTIONS_PER_MEETING,
  type MotionMethod,
  type MotionTotals,
  type MotionVote,
  motionAdopted,
  motionClosed,
  type QuorumRule,
  showsBreakdown,
} from '@robis/shared';
import { and, count, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { assertMinutesMotion, type MinutesChanged, settleMinutes } from '../minutes/write.ts';
import type { ProofKeys } from '../proofs/signing.ts';
import { adoptAsDecision } from './adopt.ts';
import {
  isChair,
  type MeetingRow,
  type MotionRow,
  meetingIn,
  motionIn,
  quorumAt,
  type Viewer,
  type VotingSeat,
  votingSeats,
} from './store.ts';

/**
 * Motions' writes (O4), each inside the caller's transaction with its
 * audit event. The routes check who may be here at all; these keep the
 * rules: only holders of voting seats move, second and vote, the chair
 * runs the meeting, a seat votes once (a primary key, not a check first),
 * the vote waits for quorum and for open amendments, and a secret ballot
 * stores who voted apart from what they chose and never the two together.
 */

type Actor = AuditActor & { id: string };
type Context = { workspaceId: string; viewer: Viewer; today: string };

/** The words an event names a motion by: its opening, enough to find it. */
const EXCERPT_LENGTH = 120;
const excerpt = (text: string) => text.slice(0, EXCERPT_LENGTH);
const CLOSED = ['adopted', 'failed', 'withdrawn'] as const;

/** One step in a motion's trail: what happened, and what the entry says beside its words. */
function event(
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

/**
 * Which of the viewer's voting seats acts: the one named, or their only
 * one. Never `except` (the mover's seat, when seconding).
 */
function seatActing(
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
    if (!named) {
      throw asked === except
        ? ApiError.forbidden('Another voting seat seconds it, not the one that moved it')
        : notVoting();
    }
    return named;
  }
  if (may.length === 0) {
    throw ApiError.forbidden('Another voting seat seconds it, not the one that moved it');
  }
  if (may.length > 1) throw ApiError.badRequest('Say which of your seats acts', 'which_seat');
  return may[0]!;
}

function assertChair(meeting: MeetingRow, viewer: Viewer) {
  if (!isChair(meeting, viewer)) {
    throw ApiError.forbidden('Only the chair (the meeting’s organiser, or an admin) does that');
  }
}

function assertOpen(meeting: MeetingRow) {
  if (meeting.canceledAt) throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
}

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

/** Second a motion from a voting seat other than the mover's. */
export async function secondMotion(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; seatId?: string },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'update' });
  const held = await votingSeats(tx, workspaceId, ctx.today);
  const seat = seatActing(held, viewer, ctx.seatId, motion.movedBySeatId);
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

/** The motion and its meeting, the viewer its chair. */
async function chairing(tx: Tx, ctx: Context & { motionId: string }) {
  const motion = await motionIn(tx, ctx.workspaceId, ctx.motionId, { lock: 'update' });
  const meeting = await meetingIn(tx, ctx.workspaceId, motion.meetingId);
  assertChair(meeting, ctx.viewer);
  return { motion, meeting };
}

/** Open debate on a seconded motion: the chair's. */
export async function openDebate(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string },
): Promise<string> {
  const { motion, meeting } = await chairing(tx, ctx);
  assertOpen(meeting);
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
  assertOpen(meeting);
  if (motion.state !== 'debating') {
    throw ApiError.conflict('The vote is called on a motion in debate', 'not_in_debate');
  }
  if (!motion.parentMotionId && (await amendmentOpen(tx, workspaceId, motion.id))) {
    throw ApiError.conflict('Settle the open amendment first', 'amendment_open');
  }
  const quorum = await quorumAt(tx, workspaceId, meeting.id, ctx.today);
  if (!quorum.met) {
    throw ApiError.conflict(
      `No quorum: ${quorum.present} of ${quorum.votingSeats} voting seats are present, and ${quorum.needed} are needed.`,
      'no_quorum',
    );
  }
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

/** Add one vote to a motion's totals, as one statement, so two votes never race. */
function countIn(tx: Tx, workspaceId: string, motionId: string, vote: MotionVote) {
  const column = { yes: motionTotals.yes, no: motionTotals.no, abstain: motionTotals.abstain }[
    vote
  ];
  return tx
    .update(motionTotals)
    .set({ [vote]: sql`${column} + 1` })
    .where(and(eq(motionTotals.motionId, motionId), eq(motionTotals.workspaceId, workspaceId)));
}

const alreadyVoted = () => ApiError.conflict('That seat has voted on this motion', 'already_voted');

/**
 * Vote once for a voting seat, in a roll call or a secret ballot. The
 * motion is held shared, so votes go in side by side and closing waits.
 * A roll call stores the seat's vote; a secret ballot stores only that
 * the seat voted, and adds the vote to the totals in the same transaction.
 */
export async function castVote(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; vote: MotionVote; seatId?: string },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'share' });
  const seat = seatActing(await votingSeats(tx, workspaceId, ctx.today), viewer, ctx.seatId);
  if (motion.state !== 'voting' || !castByHolders(motion.method)) {
    throw ApiError.conflict('This motion is not taking votes', 'not_voting');
  }
  const about = { method: motion.method, seatId: seat.seatId, seat: seat.seatName };
  if (motion.method === 'roll_call') {
    const [cast] = await tx
      .insert(motionVotes)
      .values({
        motionId: motion.id,
        workspaceId,
        seatId: seat.seatId,
        userId: viewer.id,
        vote: ctx.vote,
      })
      .onConflictDoNothing()
      .returning({ seatId: motionVotes.seatId });
    if (!cast) throw alreadyVoted();
    await countIn(tx, workspaceId, motion.id, ctx.vote);
    await event(tx, actor, workspaceId, motion, {
      eventType: 'motion.vote_cast',
      ...about,
      vote: ctx.vote,
    });
    return motion.meetingId;
  }
  const [ballot] = await tx
    .insert(motionBallots)
    .values({ motionId: motion.id, workspaceId, seatId: seat.seatId })
    .onConflictDoNothing()
    .returning({ seatId: motionBallots.seatId });
  if (!ballot) throw alreadyVoted();
  await countIn(tx, workspaceId, motion.id, ctx.vote);
  // That the seat voted, never how.
  await event(tx, actor, workspaceId, motion, { eventType: 'motion.vote_cast', ...about });
  return motion.meetingId;
}

/** The totals to settle a vote by: counted from the votes, or given by the chair. */
async function settledTotals(
  tx: Tx,
  ctx: Context & { motion: MotionRow; method: MotionMethod; given?: MotionTotals },
): Promise<MotionTotals> {
  const { workspaceId, motion, given } = ctx;
  if (castByHolders(ctx.method)) {
    if (given) {
      throw ApiError.badRequest('This vote is counted from the votes cast', 'counted_from_votes');
    }
    const [row] = await tx
      .select({ yes: motionTotals.yes, no: motionTotals.no, abstain: motionTotals.abstain })
      .from(motionTotals)
      .where(and(eq(motionTotals.motionId, motion.id), eq(motionTotals.workspaceId, workspaceId)));
    return row ?? { yes: 0, no: 0, abstain: 0 };
  }
  if (!given) throw ApiError.badRequest('Record the totals counted', 'totals_needed');
  const held = await votingSeats(tx, workspaceId, ctx.today);
  if (given.yes + given.no + given.abstain > held.length) {
    throw ApiError.badRequest(
      `More votes than the ${held.length} voting seats held`,
      'too_many_votes',
    );
  }
  await tx.insert(motionTotals).values({ motionId: motion.id, workspaceId, ...given });
  return given;
}

/** An adopted amendment's words become its motion's, the first words kept. */
async function amend(tx: Tx, actor: Actor, workspaceId: string, amendment: MotionRow) {
  const parent = await motionIn(tx, workspaceId, amendment.parentMotionId!, { lock: 'update' });
  await tx
    .update(motions)
    .set({ text: amendment.text })
    .where(and(eq(motions.id, parent.id), eq(motions.workspaceId, workspaceId)));
  await event(
    tx,
    actor,
    workspaceId,
    { ...parent, text: amendment.text },
    {
      eventType: 'motion.amended',
      amendmentId: amendment.id,
      from: parent.text,
      to: amendment.text,
    },
  );
}

/** The meeting a closed vote was in, and the minutes it approved or corrected, if any. */
export type VoteClosed = { meetingId: string; minutes: MinutesChanged | null };

/**
 * Close the vote: the chair's. A simple majority of the votes cast adopts
 * it. An adopted amendment rewrites its motion; an adopted motion becomes
 * a decided decision, and one about minutes approves or corrects them
 * (signed with `keys`). A failed one is kept as it is.
 */
export async function closeVote(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; totals?: MotionTotals; locale: Locale; keys: ProofKeys },
): Promise<VoteClosed> {
  const { workspaceId } = ctx;
  const { motion, meeting } = await chairing(tx, ctx);
  if (motion.state !== 'voting' || !motion.method) {
    throw ApiError.conflict('This motion is not being voted on', 'not_voting');
  }
  const method = motion.method;
  const totals = await settledTotals(tx, { ...ctx, motion, method, given: ctx.totals });
  const adopted = motionAdopted(totals);
  await tx
    .update(motions)
    .set({ state: adopted ? 'adopted' : 'failed', closedAt: new Date() })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  // The numbers go in the record only when they may be shown.
  const shown = showsBreakdown(method, totals) ? { totals } : {};
  if (!adopted) {
    await event(tx, actor, workspaceId, motion, { eventType: 'motion.failed', method, ...shown });
    return { meetingId: motion.meetingId, minutes: null };
  }
  if (motion.parentMotionId) {
    await amend(tx, actor, workspaceId, motion);
    await event(tx, actor, workspaceId, motion, { eventType: 'motion.adopted', method, ...shown });
    return { meetingId: motion.meetingId, minutes: null };
  }
  const minutesChanged = motion.minutesId
    ? await settleMinutes(tx, actor, { workspaceId, motion, meeting, keys: ctx.keys })
    : null;
  const decision = await adoptAsDecision(tx, actor, {
    workspaceId,
    motion,
    meeting,
    viewer: ctx.viewer,
    method,
    totals,
    locale: ctx.locale,
  });
  await tx
    .update(motions)
    .set({ decisionId: decision.id })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  await event(tx, actor, workspaceId, motion, {
    eventType: 'motion.adopted',
    method,
    ...shown,
    decisionId: decision.id,
    key: decision.key,
  });
  return { meetingId: motion.meetingId, minutes: minutesChanged };
}

/**
 * Withdraw a motion before its vote: by the holder of the seat that moved
 * it, or the chair. Its open amendments are withdrawn with it.
 */
export async function withdrawMotion(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'update' });
  const meeting = await meetingIn(tx, workspaceId, motion.meetingId);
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
