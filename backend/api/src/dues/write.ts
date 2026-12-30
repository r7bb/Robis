import {
  type AuditActor,
  duesMarks,
  duesPeriods,
  holdLock,
  recordAudit,
  type Tx,
  users,
} from '@robis/database';
import { DUES_PERIODS_MAX, type DuesMark, type ReimbursementCurrency } from '@robis/shared';
import { and, count, eq, isNull } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type PeriodRow, periodIn, rosterMember } from './store.ts';

/**
 * The dues record's writes (organization mode), each inside the caller's
 * transaction with its audit event (`dues.*`). The routes check who keeps
 * the record; these keep the rules: at most DUES_PERIODS_MAX periods in
 * use, an archived period left as it was, and a mark only for someone on
 * the roster today. A mark's event names the period; the member is in the
 * event's personal fields, erased with their account, and the keeper's
 * note stays out of the trail.
 */

type Actor = AuditActor & { id: string };

export type PeriodInput = {
  name: string;
  amountMinor: number;
  currency: ReimbursementCurrency;
  dueOn: string | null;
};

/** Changes to a workspace's periods, one at a time: the count. */
const periodsLock = (workspaceId: string) => `dues-periods:${workspaceId}`;

const about = (workspaceId: string, periodId: string) => ({
  workspaceId,
  entityType: 'dues_period',
  entityId: periodId,
});

function assertInUse(period: PeriodRow) {
  if (period.archivedAt) {
    throw ApiError.conflict('An archived dues period stays as it was', 'archived');
  }
}

/** Add a period, within the workspace's limit of periods in use. */
export async function createPeriod(
  tx: Tx,
  actor: Actor,
  { workspaceId, input }: { workspaceId: string; input: PeriodInput },
) {
  await holdLock(tx, periodsLock(workspaceId));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(duesPeriods)
    .where(and(eq(duesPeriods.workspaceId, workspaceId), isNull(duesPeriods.archivedAt)));
  if (n >= DUES_PERIODS_MAX) {
    throw ApiError.conflict(
      `A workspace keeps at most ${DUES_PERIODS_MAX} dues periods in use: archive one first`,
      'too_many',
    );
  }
  const [made] = await tx
    .insert(duesPeriods)
    .values({ workspaceId, ...input, createdBy: actor.id })
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, made!.id),
    eventType: 'dues.period_created',
    payload: {
      name: made!.name,
      amountMinor: made!.amountMinor,
      currency: made!.currency,
      dueOn: made!.dueOn,
    },
  });
  return made!;
}

/** Change a period's name, amount, currency or due day, while it is in use. */
export async function updatePeriod(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; periodId: string; input: Partial<PeriodInput> },
) {
  const { workspaceId, input } = asked;
  const before = await periodIn(tx, workspaceId, asked.periodId, { lock: true });
  assertInUse(before);
  const [after] = await tx
    .update(duesPeriods)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(duesPeriods.id, before.id), eq(duesPeriods.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, before.id),
    eventType: 'dues.period_updated',
    payload: {
      name: after!.name,
      ...(after!.name !== before.name ? { from: before.name } : {}),
      fields: Object.keys(input).sort(),
    },
  });
  return after!;
}

/** Archive a period: kept, with every mark, and read only from now on. */
export async function archivePeriod(
  tx: Tx,
  actor: Actor,
  { workspaceId, periodId }: { workspaceId: string; periodId: string },
) {
  const before = await periodIn(tx, workspaceId, periodId, { lock: true });
  if (before.archivedAt) return before;
  const now = new Date();
  const [after] = await tx
    .update(duesPeriods)
    .set({ archivedAt: now, updatedAt: now })
    .where(and(eq(duesPeriods.id, before.id), eq(duesPeriods.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, before.id),
    eventType: 'dues.period_archived',
    payload: { name: before.name },
  });
  return after!;
}

type Marking = { workspaceId: string; periodId: string; memberId: string };

/** The period, locked and in use, and the member on its roster today. */
async function forMark(tx: Tx, asked: Marking) {
  const period = await periodIn(tx, asked.workspaceId, asked.periodId, { lock: true });
  assertInUse(period);
  const member = await rosterMember(tx, asked.workspaceId, asked.memberId);
  return { period, member };
}

const markOf = (tx: Tx, workspaceId: string, periodId: string, memberId: string) =>
  tx
    .select()
    .from(duesMarks)
    .where(
      and(
        eq(duesMarks.workspaceId, workspaceId),
        eq(duesMarks.periodId, periodId),
        eq(duesMarks.memberId, memberId),
      ),
    );

/**
 * Mark a member paid or waived, with a note if given; marking again
 * changes it. The same mark again changes nothing and records nothing.
 */
export async function markMember(
  tx: Tx,
  actor: Actor,
  asked: Marking & { status: DuesMark; note: string | null },
) {
  const { workspaceId, status, note } = asked;
  const { period, member } = await forMark(tx, asked);
  const [before] = await markOf(tx, workspaceId, period.id, member.id);
  if (before && before.status === status && before.note === note) return;
  const values = { status, note, markedBy: actor.id, markedAt: new Date() };
  await tx
    .insert(duesMarks)
    .values({ workspaceId, periodId: period.id, memberId: member.id, ...values })
    .onConflictDoUpdate({ target: [duesMarks.periodId, duesMarks.memberId], set: values });
  await recordAudit(tx, actor, {
    ...about(workspaceId, period.id),
    eventType: 'dues.marked',
    payload: { name: period.name, status, ...(before ? { from: before.status } : {}) },
    personal: { subjectId: member.id, fields: { username: member.username } },
  });
}

/**
 * Undo a member's mark: not marked yet again. Undoing no mark records
 * nothing. Works for anyone with a mark here, on the roster or not (made a
 * guest since, say), so a keeper can always take a mark and its note away.
 */
export async function unmarkMember(tx: Tx, actor: Actor, asked: Marking) {
  const period = await periodIn(tx, asked.workspaceId, asked.periodId, { lock: true });
  assertInUse(period);
  const [gone] = await tx
    .delete(duesMarks)
    .where(
      and(
        eq(duesMarks.workspaceId, asked.workspaceId),
        eq(duesMarks.periodId, period.id),
        eq(duesMarks.memberId, asked.memberId),
      ),
    )
    .returning();
  if (!gone) return;
  const [member] = await tx
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, gone.memberId));
  await recordAudit(tx, actor, {
    ...about(asked.workspaceId, period.id),
    eventType: 'dues.unmarked',
    payload: { name: period.name, from: gone.status },
    personal: { subjectId: gone.memberId, fields: { username: member?.username ?? null } },
  });
}

/**
 * Someone leaving a workspace, or removed from it, takes their dues marks
 * there with them: nobody keeps whether a former member paid.
 */
export async function forgetDuesMarks(tx: Tx, workspaceId: string, userId: string) {
  await tx
    .delete(duesMarks)
    .where(and(eq(duesMarks.workspaceId, workspaceId), eq(duesMarks.memberId, userId)));
}
