import {
  type AuditActor,
  recordAudit,
  serviceHours,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { hoursOfQuarters, SERVICE_PENDING_MAX } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type EntryRow, entryIn } from './store.ts';

/**
 * The service hours record's writes (organization mode), each inside the
 * caller's transaction. The routes check who may (a member logs and
 * withdraws their own; an owner or admin decides); these keep the rules: a
 * day no later than tomorrow in UTC, a decision only on someone else's
 * entry and only from waiting, and a withdrawal only while it waits (or,
 * for a keeper, of one they logged themselves). Each approval, decline,
 * undo and withdrawal of counted hours is an audit event (`service_hours.*`)
 * with the day and the hours only: the member is in the event's personal
 * fields, erased with their account, and what they wrote stays out.
 */

type Actor = AuditActor & { id: string };

export type EntryInput = {
  servedOn: string;
  quarters: number;
  what: string;
  note: string | null;
};

const DAY_MS = 86_400_000;

/** A day no later than tomorrow (UTC), wherever the member's day begins. */
function assertServedBy(servedOn: string, today: string) {
  const latest = new Date(Date.parse(`${today}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
  if (servedOn > latest) {
    throw ApiError.badRequest('That day has not come yet', 'served_in_future');
  }
}

/** Write an entry's audit event: the day and hours, the member in its personal fields. */
export async function auditEntry(
  tx: Tx,
  actor: Actor,
  entry: EntryRow,
  { eventType, extra = {} }: { eventType: string; extra?: Record<string, unknown> },
) {
  const [member] = await tx
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, entry.memberId));
  await recordAudit(tx, actor, {
    workspaceId: entry.workspaceId,
    entityType: 'service_hours',
    entityId: entry.id,
    eventType,
    payload: { servedOn: entry.servedOn, hours: hoursOfQuarters(entry.quarters), ...extra },
    personal: { subjectId: entry.memberId, fields: { username: member?.username ?? null } },
  });
}

/**
 * Log the actor's own entry. It waits for a keeper; a keeper's own is
 * approved on entry, by them, and that approval is recorded.
 */
export async function logEntry(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; input: EntryInput; keeper: boolean; today: string },
) {
  const { workspaceId, input, keeper } = asked;
  assertServedBy(input.servedOn, asked.today);
  if (!(await holdMembership(tx, workspaceId, actor.id, 'share'))) {
    throw ApiError.notFound('Workspace not found');
  }
  if (!keeper) await assertRoomToWait(tx, workspaceId, actor.id);
  const decision = keeper
    ? { status: 'approved' as const, decidedBy: actor.id, decidedAt: new Date() }
    : { status: 'pending' as const };
  const [made] = await tx
    .insert(serviceHours)
    .values({ workspaceId, memberId: actor.id, ...input, ...decision })
    .returning();
  if (keeper) {
    await auditEntry(tx, actor, made!, {
      eventType: 'service_hours.approved',
      extra: { onEntry: true },
    });
  }
  return made!;
}

/**
 * Lock the member's place in the workspace; whether they have one.
 * Logging takes it shared and forgetting a leaver takes it for update, so a
 * log racing a removal either lands before the leaver's hours are deleted
 * (and goes with them) or finds the member gone.
 */
export async function holdMembership(
  tx: Tx,
  workspaceId: string,
  userId: string,
  strength: 'share' | 'update',
) {
  const [held] = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .for(strength);
  return held !== undefined;
}

/**
 * A member keeps at most SERVICE_PENDING_MAX entries waiting at once, so
 * one person cannot bury everyone else's in the keepers' queue. Counted
 * under the membership lock, so two logs at once cannot both slip past.
 */
async function assertRoomToWait(tx: Tx, workspaceId: string, memberId: string) {
  const [row] = await tx
    .select({ waiting: sql<number>`count(*)::int` })
    .from(serviceHours)
    .where(
      and(
        eq(serviceHours.workspaceId, workspaceId),
        eq(serviceHours.memberId, memberId),
        eq(serviceHours.status, 'pending'),
      ),
    );
  if ((row?.waiting ?? 0) >= SERVICE_PENDING_MAX) {
    throw ApiError.conflict(
      `You have ${SERVICE_PENDING_MAX} entries waiting: ask an owner or admin to decide on them first`,
      'too_many_waiting',
    );
  }
}

type Deciding = { workspaceId: string; entryId: string };

/** The entry, locked, and someone else's: nobody decides on their own. */
async function othersEntry(tx: Tx, actor: Actor, asked: Deciding) {
  const entry = await entryIn(tx, asked.workspaceId, asked.entryId, { lock: true });
  if (entry.memberId === actor.id) {
    throw ApiError.forbidden('Another owner or admin decides on your own hours');
  }
  return entry;
}

/**
 * Approve or decline a waiting entry, a decline with a reason if given.
 * The same decision again changes nothing; a different one is refused
 * until the first is undone.
 */
export async function decideEntry(
  tx: Tx,
  actor: Actor,
  asked: Deciding & { status: 'approved' | 'declined'; reason: string | null },
) {
  const entry = await othersEntry(tx, actor, asked);
  if (entry.status === asked.status) return entry;
  if (entry.status !== 'pending') {
    throw ApiError.conflict('Undo the decision on these hours first', 'decided');
  }
  const now = new Date();
  const [after] = await tx
    .update(serviceHours)
    .set({
      status: asked.status,
      decidedBy: actor.id,
      decidedAt: now,
      declineReason: asked.status === 'declined' ? asked.reason : null,
      updatedAt: now,
    })
    .where(and(eq(serviceHours.id, entry.id), eq(serviceHours.workspaceId, asked.workspaceId)))
    .returning();
  const approved = asked.status === 'approved';
  await auditEntry(tx, actor, after!, {
    eventType: approved ? 'service_hours.approved' : 'service_hours.declined',
  });
  return after!;
}

/** Take back the decision on someone else's entry, so it waits again. Undoing none changes nothing. */
export async function undoDecision(tx: Tx, actor: Actor, asked: Deciding) {
  const entry = await othersEntry(tx, actor, asked);
  if (entry.status === 'pending') return entry;
  const [after] = await tx
    .update(serviceHours)
    .set({
      status: 'pending',
      decidedBy: null,
      decidedAt: null,
      declineReason: null,
      updatedAt: new Date(),
    })
    .where(and(eq(serviceHours.id, entry.id), eq(serviceHours.workspaceId, asked.workspaceId)))
    .returning();
  await auditEntry(tx, actor, after!, {
    eventType: 'service_hours.undone',
    extra: { from: entry.status },
  });
  return after!;
}

/** Whether a keeper logged this entry for themselves, and so approved it on entry. */
const loggedByKeeper = (entry: EntryRow) =>
  entry.status === 'approved' && entry.decidedBy === entry.memberId;

/**
 * Withdraw the actor's own entry: while it waits, or, for a keeper, one
 * they logged themselves. Someone else's is not found; a decided one stays.
 */
export async function withdrawEntry(tx: Tx, actor: Actor, asked: Deciding & { keeper: boolean }) {
  const entry = await entryIn(tx, asked.workspaceId, asked.entryId, { lock: true });
  if (entry.memberId !== actor.id) throw ApiError.notFound('Entry not found');
  const mayGo = entry.status === 'pending' || (asked.keeper && loggedByKeeper(entry));
  if (!mayGo) {
    throw ApiError.conflict('Decided hours stay: ask an owner or admin to undo it', 'decided');
  }
  await tx
    .delete(serviceHours)
    .where(and(eq(serviceHours.id, entry.id), eq(serviceHours.workspaceId, asked.workspaceId)));
  if (entry.status === 'approved') {
    await auditEntry(tx, actor, entry, { eventType: 'service_hours.withdrawn' });
  }
}

/**
 * Someone leaving a workspace, or removed from it, takes their service
 * hours there with them.
 */
export async function forgetServiceHours(tx: Tx, workspaceId: string, userId: string) {
  // The membership row first (see holdMembership): a log in flight finishes
  // before these are deleted, or waits and then finds the member gone. A
  // leaver with no membership row has nothing to forget here either way.
  await holdMembership(tx, workspaceId, userId, 'update');
  await tx
    .delete(serviceHours)
    .where(and(eq(serviceHours.workspaceId, workspaceId), eq(serviceHours.memberId, userId)));
}
