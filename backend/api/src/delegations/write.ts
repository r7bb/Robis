import {
  type AuditActor,
  decisions,
  delegations,
  holdLock,
  memberNow,
  noticeWindow,
  notify,
  recordAudit,
  seatHolders,
  seats,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  DELEGATIONS_KEPT_MAX,
  DELEGATIONS_MAX,
  type NotificationChange,
  ROSTER_ROLES,
} from '@robis/shared';
import { and, count, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import { decisionOpenToAll } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';
import { type DelegationRow, lockDelegation } from './store.ts';

/**
 * Changes to the register of delegated authority (organization mode), each
 * inside the caller's transaction and in the trail. Owners and admins add,
 * change and end delegations, at most DELEGATIONS_MAX not yet ended in a
 * workspace and DELEGATIONS_KEPT_MAX in all: ending one marks the day and
 * keeps it, and frees its place among those not yet ended. The person named,
 * or a seat's holder today, is told when it is made to them by someone
 * else. The trail names what is delegated, never its limit or source.
 */

export type Writer = AuditActor & { id: string };

type To = { kind: 'seat'; seatId: string } | { kind: 'person'; userId: string };

export type DelegationFields = {
  what: string;
  limit?: string | null;
  to: To;
  mayPassOn?: boolean;
  decisionId?: string | null;
  sourceText?: string | null;
  startsOn: string;
  endsOn?: string | null;
  reviewOn: string;
};

export type DelegationChange = Readonly<Partial<DelegationFields>>;

/** Adds in one workspace wait for each other, so the limit holds. */
const registerLock = (workspaceId: string) => `delegations:${workspaceId}`;

/** A seat in use in this workspace, or a 400. */
async function checkSeat(tx: Tx, workspaceId: string, seatId: string) {
  const [seat] = await tx
    .select({ id: seats.id })
    .from(seats)
    .where(and(eq(seats.id, seatId), eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)));
  if (!seat) throw ApiError.badRequest('Choose a seat in use in this workspace', 'bad_seat');
}

/** A person on the roster here today (members and up, people only), or a 400. */
async function checkPerson(tx: Tx, workspaceId: string, userId: string) {
  const [person] = await tx
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
        inArray(workspaceMembers.role, ROSTER_ROLES),
        eq(users.kind, 'human'),
      ),
    );
  if (!person) {
    throw ApiError.badRequest('Choose a member of this workspace', 'bad_person');
  }
}

/** A decision of this workspace's record that every member may read, or a 400. */
async function checkDecision(tx: Tx, workspaceId: string, decisionId: string | null | undefined) {
  if (!decisionId) return;
  const [found] = await tx
    .select({ id: decisions.id })
    .from(decisions)
    .where(
      and(
        eq(decisions.id, decisionId),
        eq(decisions.workspaceId, workspaceId),
        decisionOpenToAll(),
      ),
    );
  if (!found) {
    throw ApiError.badRequest('Choose a decision in this workspace’s record', 'bad_decision');
  }
}

async function checkTo(tx: Tx, workspaceId: string, to: To | undefined) {
  if (!to) return;
  if (to.kind === 'seat') await checkSeat(tx, workspaceId, to.seatId);
  else await checkPerson(tx, workspaceId, to.userId);
}

/** The holder columns for `to`. */
const holderColumns = (to: To) =>
  to.kind === 'seat'
    ? { holderKind: 'seat' as const, seatId: to.seatId, personId: null }
    : { holderKind: 'person' as const, seatId: null, personId: to.userId };

/** Who to tell of a delegation made to `to` on `today`: the person, or the seat's holder. */
async function personFor(tx: Tx, workspaceId: string, to: To, today: string) {
  if (to.kind === 'person') return to.userId;
  const holders = await seatHolders(tx, workspaceId, today, [to.seatId]);
  return holders.get(to.seatId)?.userId ?? null;
}

/** Tell whoever a delegation is now made to; never the writer themselves. */
async function tellHolder(tx: Tx, writer: Writer, row: DelegationRow, to: To, today: string) {
  const userId = await personFor(tx, row.workspaceId, to, today);
  if (!userId || userId === writer.id) return;
  const change = 'delegation_to_you' satisfies NotificationChange;
  await notify(tx, [
    {
      userId,
      workspaceId: row.workspaceId,
      actorId: writer.id,
      kind: 'delegation',
      entityType: 'delegation',
      entityId: row.id,
      // Handed back and forth within minutes, one notice; made again later, another.
      dedupeKey: `delegation_to_you:${row.id}:${noticeWindow()}`,
      payload: { delegationId: row.id, title: row.what, change },
    },
  ]);
}

function trail(tx: Tx, writer: Writer, row: DelegationRow, eventType: string, extra = {}) {
  return recordAudit(tx, writer, {
    workspaceId: row.workspaceId,
    entityType: 'delegation',
    entityId: row.id,
    eventType,
    payload: { what: row.what, ...extra },
  });
}

const full = (most: number) =>
  ApiError.conflict(`The register holds at most ${most} delegations`, 'delegations_full');

/** Not ended by anyone, and its end day, if any, not yet gone by. */
const notEnded = (today: string) =>
  and(isNull(delegations.endedOn), or(isNull(delegations.endsOn), gte(delegations.endsOn, today)));

const stillOn = (endsOn: string | null, today: string) => endsOn === null || endsOn >= today;

/** How many the register holds not yet ended; under the register lock. */
async function countNotEnded(tx: Tx, workspaceId: string, today: string) {
  const [held] = await tx
    .select({ n: count() })
    .from(delegations)
    .where(and(eq(delegations.workspaceId, workspaceId), notEnded(today)));
  return held?.n ?? 0;
}

/** Add a delegation to the register. */
export async function addDelegation(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  input: DelegationFields,
  today: string,
): Promise<DelegationRow> {
  await holdLock(tx, registerLock(workspaceId));
  if ((await countNotEnded(tx, workspaceId, today)) >= DELEGATIONS_MAX) {
    throw full(DELEGATIONS_MAX);
  }
  // Ended ones count here too, so one added already over cannot slip past.
  const [kept] = await tx
    .select({ n: count() })
    .from(delegations)
    .where(eq(delegations.workspaceId, workspaceId));
  if ((kept?.n ?? 0) >= DELEGATIONS_KEPT_MAX) throw full(DELEGATIONS_KEPT_MAX);
  await checkTo(tx, workspaceId, input.to);
  await checkDecision(tx, workspaceId, input.decisionId);
  const [row] = await tx
    .insert(delegations)
    .values({
      workspaceId,
      what: input.what,
      limitText: input.limit ?? null,
      ...holderColumns(input.to),
      mayPassOn: input.mayPassOn ?? false,
      decisionId: input.decisionId ?? null,
      sourceText: input.sourceText ?? null,
      startsOn: input.startsOn,
      endsOn: input.endsOn ?? null,
      reviewOn: input.reviewOn,
      createdBy: writer.id,
    })
    .returning();
  if (!row) throw new Error('delegations insert returned no row');
  await trail(tx, writer, row, 'delegation.added');
  await tellHolder(tx, writer, row, input.to, today);
  return row;
}

const ended = () => ApiError.conflict('That delegation has ended', 'delegation_ended');

/** Whether `to` names someone other than the row does now. */
function madeAnew(before: DelegationRow, to: To | undefined): to is To {
  if (!to) return false;
  if (to.kind === 'seat') return before.holderKind !== 'seat' || before.seatId !== to.seatId;
  return before.holderKind !== 'person' || before.personId !== to.userId;
}

/** Change a delegation not yet ended; made to someone new, they are told. */
export async function changeDelegation(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  ctx: { delegationId: string; change: DelegationChange; today: string },
): Promise<void> {
  const before = await lockDelegation(tx, workspaceId, ctx.delegationId);
  if (before.endedOn !== null) throw ended();
  const { change } = ctx;
  const startsOn = change.startsOn ?? before.startsOn;
  const endsOn = change.endsOn === undefined ? before.endsOn : change.endsOn;
  if (endsOn !== null && endsOn < startsOn) {
    throw ApiError.badRequest('End it on or after its start', 'bad_days');
  }
  // One whose end day had gone by, moved on again, takes a place again.
  if (!stillOn(before.endsOn, ctx.today) && stillOn(endsOn, ctx.today)) {
    await holdLock(tx, registerLock(workspaceId));
    if ((await countNotEnded(tx, workspaceId, ctx.today)) >= DELEGATIONS_MAX) {
      throw full(DELEGATIONS_MAX);
    }
  }
  await checkTo(tx, workspaceId, change.to);
  await checkDecision(tx, workspaceId, change.decisionId);
  const [row] = await tx
    .update(delegations)
    .set({
      ...(change.what === undefined ? {} : { what: change.what }),
      ...(change.limit === undefined ? {} : { limitText: change.limit }),
      ...(change.to === undefined ? {} : holderColumns(change.to)),
      ...(change.mayPassOn === undefined ? {} : { mayPassOn: change.mayPassOn }),
      ...(change.decisionId === undefined ? {} : { decisionId: change.decisionId }),
      ...(change.sourceText === undefined ? {} : { sourceText: change.sourceText }),
      startsOn,
      endsOn,
      ...(change.reviewOn === undefined ? {} : { reviewOn: change.reviewOn }),
      updatedAt: new Date(),
    })
    .where(and(eq(delegations.id, before.id), eq(delegations.workspaceId, workspaceId)))
    .returning();
  if (!row) throw ApiError.notFound('Delegation not found');
  // Which fields, never the words themselves: those are on the delegation.
  await trail(tx, writer, row, 'delegation.changed', { fields: Object.keys(change).sort() });
  if (madeAnew(before, change.to)) await tellHolder(tx, writer, row, change.to, ctx.today);
}

/** End a delegation on `today`; it stays in the register, marked ended. */
export async function endDelegation(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  ctx: { delegationId: string; today: string },
): Promise<void> {
  const before = await lockDelegation(tx, workspaceId, ctx.delegationId);
  if (before.endedOn !== null) throw ended();
  const [row] = await tx
    .update(delegations)
    .set({ endedOn: ctx.today, endedBy: writer.id, updatedAt: new Date() })
    .where(and(eq(delegations.id, before.id), eq(delegations.workspaceId, workspaceId)))
    .returning();
  if (!row) throw ApiError.notFound('Delegation not found');
  await trail(tx, writer, row, 'delegation.ended', { on: ctx.today });
}
