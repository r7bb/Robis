import {
  type Executor,
  reimbursementRequests,
  reimbursementSteps,
  seatHolders,
  users,
  workspaceMembers,
} from '@robis/database';
import { can, isUuid, requesterMayEdit, stepDecider } from '@robis/shared';
import { and, eq, inArray, ne, or, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Who may read and decide which reimbursement request (organization
 * mode). A request is read by its requester; once submitted, also by
 * whoever decided a step of it, whoever holds today a seat in its chain,
 * and the workspace's owners and admins. A draft is its requester's
 * alone. Nobody else learns it exists: a 404, as for a stranger. Every
 * query is held to the workspace.
 */

export type RequestRow = typeof reimbursementRequests.$inferSelect;
export type StepRow = typeof reimbursementSteps.$inferSelect;

/** Who is reading: their id, whether they manage reimbursements, and the seats they hold today. */
export type Reader = { userId: string; isAdmin: boolean; heldSeatIds: readonly string[] };

/** The seats `userId` holds on `today` here, as ids. */
export async function seatsHeldBy(
  db: Executor,
  workspaceId: string,
  userId: string,
  today: string,
): Promise<string[]> {
  const holders = await seatHolders(db, workspaceId, today);
  return [...holders].flatMap(([seatId, holder]) => (holder.userId === userId ? [seatId] : []));
}

/** The requests `reader` may read, as SQL over `reimbursement_requests`. */
export function readableBy(reader: Reader): SQL {
  const r = reimbursementRequests;
  const held = reader.heldSeatIds.filter(isUuid);
  const seatHeld =
    held.length > 0
      ? sql` or s.seat_id in (${sql.join(
          held.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql``;
  // Written against the table by name: in a one-table select, a column in a subquery renders bare.
  const inChain = sql`exists (select 1 from ${reimbursementSteps} s
    where s.request_id = ${r}.id and s.workspace_id = ${r}.workspace_id
      and (s.decided_by = ${reader.userId}::uuid${seatHeld}))`;
  return or(
    eq(r.requesterId, reader.userId),
    and(ne(r.state, 'draft'), reader.isAdmin ? sql`true` : inChain),
  )!;
}

/** This workspace's request, as `reader` may read it, or a 404; locked for a change when asked. */
export async function requestFor(
  db: Executor,
  workspaceId: string,
  requestId: string,
  reader: Reader,
  { lock = false }: { lock?: boolean } = {},
): Promise<RequestRow> {
  if (!isUuid(requestId)) throw ApiError.notFound('Request not found');
  const query = db
    .select()
    .from(reimbursementRequests)
    .where(
      and(
        eq(reimbursementRequests.id, requestId),
        eq(reimbursementRequests.workspaceId, workspaceId),
        readableBy(reader),
      ),
    );
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Request not found');
  return row;
}

/** A request's steps, every round, in order, held to the workspace. */
export async function stepsOf(db: Executor, workspaceId: string, requestIds: readonly string[]) {
  if (requestIds.length === 0) return [];
  return db
    .select()
    .from(reimbursementSteps)
    .where(
      and(
        eq(reimbursementSteps.workspaceId, workspaceId),
        inArray(reimbursementSteps.requestId, [...requestIds]),
      ),
    )
    .orderBy(reimbursementSteps.requestId, reimbursementSteps.round, reimbursementSteps.position);
}

/** The latest round's steps of one request, in order. */
export function latestRound(row: RequestRow, steps: readonly StepRow[]): StepRow[] {
  return steps.filter((step) => step.requestId === row.id && step.round === row.round);
}

/** Who approved the steps before `position` in this round. */
export function approversBefore(round: readonly StepRow[], position: number): string[] {
  return round.flatMap((step) =>
    step.position < position && step.decision === 'approved' && step.decidedBy
      ? [step.decidedBy]
      : [],
  );
}

/** Whoever holds a seat today, or null when nobody does or there is no seat. */
export function holderOf(
  holders: ReadonlyMap<string, { userId: string | null }>,
  seatId: string | null,
): string | null {
  return seatId ? (holders.get(seatId)?.userId ?? null) : null;
}

type Deciding = {
  row: RequestRow;
  round: readonly StepRow[];
  holders: ReadonlyMap<string, { userId: string | null }>;
  reader: Reader;
};

/** How `reader` may decide the step a submitted request waits on, if at all. */
export function mayDecide({ row, round, holders, reader }: Deciding) {
  if (row.state !== 'submitted' || row.step === null) return null;
  const step = round.find((s) => s.position === row.step);
  if (!step) return null;
  return stepDecider({
    holderId: holderOf(holders, step.seatId),
    requesterId: row.requesterId,
    earlierApprovers: approversBefore(round, step.position),
    actorId: reader.userId,
    actorIsAdmin: reader.isAdmin,
  });
}

/**
 * How `reader` may record an approved request paid: as the holder of the
 * paying seat (the first of its chain), or an admin where they may not.
 */
export function mayPay({ row, round, holders, reader }: Deciding) {
  if (row.state !== 'approved') return null;
  const paying = round.find((s) => s.position === 0);
  return stepDecider({
    holderId: holderOf(holders, paying?.seatId ?? null),
    requesterId: row.requesterId,
    earlierApprovers: [],
    actorId: reader.userId,
    actorIsAdmin: reader.isAdmin,
  });
}

/**
 * Whether `reader` may put a request on a budget line, or take it off: an
 * owner or admin, anyone in its chain (who decided a step of it, or holds
 * today a seat it goes through), at any time; its requester only while
 * they may still change it.
 */
export function mayPutOnLine(row: RequestRow, steps: readonly StepRow[], reader: Reader) {
  if (reader.isAdmin) return true;
  // A requester holding a seat in their own chain is still only its requester.
  if (row.requesterId === reader.userId) return requesterMayEdit(row.state);
  if (row.state === 'draft') return false;
  return steps.some(
    (step) =>
      step.requestId === row.id &&
      (step.decidedBy === reader.userId ||
        (step.seatId !== null && reader.heldSeatIds.includes(step.seatId))),
  );
}

/**
 * Of `ids`, the people who may file and decide requests here: human
 * members whose role allows `reimbursement:file`. Never a guest, an
 * observer (a guest) or an agent, whatever seat they were left holding.
 */
async function mayBeTold(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const members = await db
    .select({ id: workspaceMembers.userId, role: workspaceMembers.role })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...ids]),
        eq(users.kind, 'human'),
      ),
    );
  const allowed = new Set(
    members.filter((m) => can(m.role, 'reimbursement:file')).map((m) => m.id),
  );
  return ids.filter((id) => allowed.has(id));
}

/**
 * The people to tell that a step waits on them: its seat's holder, or,
 * where they may not decide it (or nobody holds it), the owners and admins
 * who may. Only human members who may file requests; never the requester.
 */
export async function deciderIds(
  db: Executor,
  workspaceId: string,
  asked: { holderId: string | null; requesterId: string | null; earlierApprovers: string[] },
): Promise<string[]> {
  const { holderId, requesterId, earlierApprovers } = asked;
  if (holderId && holderId !== requesterId && !earlierApprovers.includes(holderId)) {
    return mayBeTold(db, workspaceId, [holderId]);
  }
  const admins = await db
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.role, ['OWNER', 'ADMIN']),
      ),
    );
  const asking = admins
    .map((admin) => admin.id)
    .filter((id) => id !== requesterId && !earlierApprovers.includes(id));
  return mayBeTold(db, workspaceId, asking);
}
