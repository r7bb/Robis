import { type AuditActor, holdLock, orgDates, recordAudit, type Tx } from '@robis/database';
import { ORG_DATES_PER_WORKSPACE, type OrgDateRule, rowOfRule } from '@robis/shared';
import { and, count, eq, isNull } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { seatIn } from '../seats/store.ts';
import { orgDateIn } from './store.ts';

/**
 * The organization calendar's writes (O7), each inside the caller's
 * transaction with its audit event. The routes check who may act; these
 * keep the rules: at most so many dates in use per workspace, a seat
 * only of this workspace and in use, and an archived date left as it was.
 */

/** Changes to a workspace's dates, one at a time: the count. */
const datesLock = (workspaceId: string) => `org-dates:${workspaceId}`;

const about = (workspaceId: string, dateId: string) => ({
  workspaceId,
  entityType: 'org_date',
  entityId: dateId,
});

export type OrgDateInput = {
  name: string;
  rule: OrgDateRule;
  leadDays?: number;
  seatId?: string | null;
  notes?: string | null;
};

/** A seat a date may belong to: this workspace's, and in use. */
async function assertSeat(tx: Tx, workspaceId: string, seatId: string | null | undefined) {
  if (!seatId) return;
  const seat = await seatIn(tx, workspaceId, seatId);
  if (seat.archivedAt) {
    throw ApiError.conflict('An archived seat takes no new dates', 'seat_archived');
  }
}

/** Add a yearly date, for a seat or for the whole workspace. */
export async function createOrgDate(
  tx: Tx,
  actor: AuditActor & { id: string },
  { workspaceId, input }: { workspaceId: string; input: OrgDateInput },
) {
  await holdLock(tx, datesLock(workspaceId));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(orgDates)
    .where(and(eq(orgDates.workspaceId, workspaceId), isNull(orgDates.archivedAt)));
  if (n >= ORG_DATES_PER_WORKSPACE) {
    throw ApiError.conflict(
      `A workspace keeps at most ${ORG_DATES_PER_WORKSPACE} dates`,
      'too_many',
    );
  }
  await assertSeat(tx, workspaceId, input.seatId);
  const [made] = await tx
    .insert(orgDates)
    .values({
      workspaceId,
      name: input.name,
      ...rowOfRule(input.rule),
      leadDays: input.leadDays ?? 0,
      seatId: input.seatId ?? null,
      notes: input.notes ?? null,
      createdBy: actor.id,
    })
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, made!.id),
    eventType: 'org_date.created',
    payload: { name: made!.name, seatId: made!.seatId, leadDays: made!.leadDays },
  });
  return made!;
}

/** Change a date's name, rule, heads up, seat or notes. */
export async function updateOrgDate(
  tx: Tx,
  actor: AuditActor,
  {
    workspaceId,
    dateId,
    input,
  }: { workspaceId: string; dateId: string; input: Partial<OrgDateInput> },
) {
  const before = await orgDateIn(tx, workspaceId, dateId, { lock: true });
  if (before.archivedAt) throw ApiError.conflict('An archived date stays as it was', 'archived');
  if (input.seatId !== undefined && input.seatId !== before.seatId) {
    await assertSeat(tx, workspaceId, input.seatId);
  }
  const { rule, ...rest } = input;
  const [after] = await tx
    .update(orgDates)
    .set({ ...rest, ...(rule ? rowOfRule(rule) : {}), updatedAt: new Date() })
    .where(and(eq(orgDates.id, before.id), eq(orgDates.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, before.id),
    eventType: 'org_date.updated',
    payload: {
      name: after!.name,
      ...(after!.name !== before.name ? { from: before.name } : {}),
      fields: Object.keys(input).sort(),
    },
  });
  return after!;
}

/** Archive a date: it is kept, and lands on nobody's day from now on. */
export async function archiveOrgDate(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, dateId }: { workspaceId: string; dateId: string },
) {
  const before = await orgDateIn(tx, workspaceId, dateId, { lock: true });
  if (before.archivedAt) return before;
  const now = new Date();
  const [after] = await tx
    .update(orgDates)
    .set({ archivedAt: now, updatedAt: now })
    .where(and(eq(orgDates.id, before.id), eq(orgDates.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, before.id),
    eventType: 'org_date.archived',
    payload: { name: before.name },
  });
  return after!;
}
