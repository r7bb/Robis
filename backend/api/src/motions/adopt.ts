import {
  type AuditActor,
  decisions,
  memberNow,
  recordAudit,
  seats,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  DECISION_TITLE_MAX,
  decisionKey,
  type Locale,
  type MotionMethod,
  type MotionTotals,
  motionDecisionTitle,
  motionResultLine,
} from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { decideDecision, proposeDecision } from '../decisions/write.ts';
import type { MeetingRow, MotionRow, Viewer } from './store.ts';

/**
 * An adopted motion becomes a decision (O4), through the same writes as
 * any decision: proposed with the meeting as its source, given to the
 * seat that moved it, and decided at once, its words (the motion's, and
 * the line saying how it was voted on) hashed into the trail. The vote is
 * the authority, so whoever closed it decides it whatever their role.
 */

/** The person who moved it, while still a person in the workspace; else nobody. */
export async function moverStill(tx: Tx, workspaceId: string, userId: string | null) {
  if (!userId) return null;
  const [person] = await tx
    .select({ id: users.id })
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
  return person?.id ?? null;
}

/** The seat that moved it, while in use. */
async function moverSeat(tx: Tx, workspaceId: string, seatId: string | null) {
  if (!seatId) return null;
  const [seat] = await tx
    .select({ id: seats.id, name: seats.name })
    .from(seats)
    .where(and(eq(seats.id, seatId), eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)));
  return seat ?? null;
}

export async function adoptAsDecision(
  tx: Tx,
  actor: AuditActor & { id: string },
  ask: {
    workspaceId: string;
    motion: MotionRow;
    meeting: MeetingRow;
    viewer: Viewer;
    method: MotionMethod;
    totals: MotionTotals;
    locale: Locale;
  },
): Promise<{ id: string; key: string }> {
  const { workspaceId, motion, meeting, viewer } = ask;
  const reader = { id: viewer.id, role: viewer.role, agent: false };
  const id = await proposeDecision(
    tx,
    workspaceId,
    { actor, reader, agent: false },
    {
      title: motionDecisionTitle(motion.text, DECISION_TITLE_MAX),
      statement: motion.text,
      rationale: motionResultLine(
        { method: ask.method, totals: ask.totals, meetingTitle: meeting.title },
        ask.locale,
      ),
      ownerId: await moverStill(tx, workspaceId, motion.movedByUserId),
      sources: [{ kind: 'meeting', refId: meeting.id }],
    },
  );
  const seat = await moverSeat(tx, workspaceId, motion.movedBySeatId);
  const [row] = await tx
    .update(decisions)
    .set({ ownerSeatId: seat?.id ?? null })
    .where(and(eq(decisions.id, id), eq(decisions.workspaceId, workspaceId)))
    .returning({ number: decisions.number, title: decisions.title });
  const key = decisionKey(row!.number);
  if (seat) {
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'decision',
      entityId: id,
      eventType: 'seat.owner_set',
      payload: {
        key,
        title: row!.title,
        projectId: null,
        seatId: seat.id,
        seat: seat.name,
        fromSeatId: null,
      },
    });
  }
  await decideDecision(tx, workspaceId, id, actor, reader, { byVote: true });
  return { id, key };
}
