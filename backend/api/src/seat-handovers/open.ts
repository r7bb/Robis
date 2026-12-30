import {
  type AuditActor,
  closedStatusList,
  decisions,
  documents,
  type Executor,
  handoverItems,
  handovers,
  holdLock,
  holdProofs,
  issues,
  projectRowVisibleTo,
  projects,
  recordAudit,
  seats,
  seatTerms,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  binderSections,
  decisionKey,
  handoverChecklist,
  handoverClosesOn,
  isLocale,
  SEAT_HANDOVER_WORK_MAX,
} from '@robis/shared';
import { and, asc, count, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import { budgetsToHandOn } from '../budgets/store.ts';
import { decisionVisibleTo } from '../decisions/store.ts';
import { duesToHandOn } from '../dues/store.ts';
import type { SeatRow } from '../seats/store.ts';
import { termsLock } from '../seats/write.ts';
import { writeRoleChange } from '../workspaces/role-change.ts';
import type { HandoverRow } from './store.ts';

/**
 * Opening and completing a seat's handover (O3), each inside the caller's
 * transaction with its trail event. Both the scheduled look and an admin
 * open one through `openHandover`, under the seat's term lock so a term
 * starting meanwhile waits; completing freezes the checklist and, only
 * when an admin chose so, makes the outgoing holder a guest.
 */

/** Robis acting of its own: the scheduled look opens and completes handovers. */
export const ROBIS: AuditActor = { id: null, kind: 'system' };

/**
 * Nobody: a viewer on no private board. What it may read, everyone in the
 * workspace may, so a checklist names only work everyone reading the seat
 * may see.
 */
const NOBODY = '00000000-0000-0000-0000-000000000000';

/** A term as a handover reads it. */
export type HandoverTerm = { id: string; userId: string | null; startsOn: string; endsOn: string };

const TERM = {
  id: seatTerms.id,
  userId: seatTerms.userId,
  startsOn: seatTerms.startsOn,
  endsOn: seatTerms.endsOn,
};

/** Hold one seat's handovers and terms still for the rest of the transaction. */
export const holdSeat = (tx: Tx, seatId: string) => holdLock(tx, termsLock(seatId));

/** A term's holder still a member above guest: who a seat may be held by. */
const heldByMember = and(
  eq(workspaceMembers.workspaceId, seatTerms.workspaceId),
  eq(workspaceMembers.userId, seatTerms.userId),
  ne(workspaceMembers.role, 'GUEST'),
);

/** The seat's next term after `from`, held by a member above guest; null when none is set. */
export async function nextTermOf(
  db: Executor,
  workspaceId: string,
  seatId: string,
  from: { endsOn: string },
): Promise<HandoverTerm | null> {
  const [next] = await db
    .select(TERM)
    .from(seatTerms)
    .innerJoin(workspaceMembers, heldByMember)
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        eq(seatTerms.seatId, seatId),
        gt(seatTerms.startsOn, from.endsOn),
      ),
    )
    .orderBy(asc(seatTerms.startsOn), asc(seatTerms.id))
    .limit(1);
  return next ?? null;
}

/** Whether this term already has a handover not cancelled, or the seat one open. */
export async function handoverTaken(
  tx: Executor,
  workspaceId: string,
  seatId: string,
  termId: string,
) {
  const [taken] = await tx
    .select({ id: handovers.id })
    .from(handovers)
    .where(
      and(
        eq(handovers.workspaceId, workspaceId),
        or(
          and(eq(handovers.fromTermId, termId), ne(handovers.state, 'cancelled')),
          and(eq(handovers.seatId, seatId), eq(handovers.state, 'open')),
        ),
      ),
    )
    .limit(1);
  return Boolean(taken);
}

/** The outgoing holder's language, for the checklist's words. */
async function localeOf(tx: Executor, userId: string | null) {
  if (!userId) return 'en';
  const [row] = await tx.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
  return isLocale(row?.locale) ? row.locale : 'en';
}

/** The binder's words as last saved, for its section headings. */
async function binderWords(tx: Executor, seat: SeatRow) {
  if (!seat.binderDocumentId) return null;
  const [row] = await tx
    .select({ text: documents.searchText })
    .from(documents)
    .where(
      and(eq(documents.id, seat.binderDocumentId), eq(documents.workspaceId, seat.workspaceId)),
    );
  return row?.text ?? null;
}

/**
 * The seat's open work that everyone reading the seat may see: issues not
 * done or cancelled and out of triage on boards that are not private, and
 * decisions still proposed and not kept on a private board, oldest first.
 */
async function openWork(tx: Executor, seat: SeatRow) {
  const [issueRows, decisionRows] = await Promise.all([
    tx
      .select({ number: issues.number, boardKey: projects.key, title: issues.title })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          eq(issues.workspaceId, seat.workspaceId),
          eq(issues.ownerSeatId, seat.id),
          isNull(issues.triageEnteredAt),
          sql`${issues.status} not in ${closedStatusList}`,
          projectRowVisibleTo(NOBODY),
        ),
      )
      .orderBy(asc(issues.createdAt), asc(issues.id))
      .limit(SEAT_HANDOVER_WORK_MAX),
    tx
      .select({ number: decisions.number, title: decisions.title })
      .from(decisions)
      .where(
        and(
          eq(decisions.workspaceId, seat.workspaceId),
          eq(decisions.ownerSeatId, seat.id),
          eq(decisions.status, 'proposed'),
          decisionVisibleTo(NOBODY),
        ),
      )
      .orderBy(asc(decisions.createdAt), asc(decisions.id))
      .limit(SEAT_HANDOVER_WORK_MAX),
  ]);
  return [
    ...issueRows.map((row) => ({ key: `${row.boardKey}-${row.number}`, title: row.title })),
    ...decisionRows.map((row) => ({ key: decisionKey(row.number), title: row.title })),
  ];
}

/**
 * Open a handover from `from` to `to` (null while nobody is named),
 * opening `today`, with its checklist: the binder's sections, then the
 * seat's open work, then for the paying seat its dues records and
 * budgets in use.
 * The caller holds the seat (`holdSeat`) and has checked that the term
 * has no handover yet (`handoverTaken`).
 */
export async function openHandover(
  tx: Tx,
  actor: AuditActor,
  opening: {
    seat: SeatRow;
    from: HandoverTerm;
    to: HandoverTerm | null;
    today: string;
    removeAccess?: boolean;
  },
): Promise<HandoverRow> {
  const { seat, from, to, today } = opening;
  const [locale, binder, work, dues, budgets] = await Promise.all([
    localeOf(tx, from.userId),
    binderWords(tx, seat),
    openWork(tx, seat),
    duesToHandOn(tx, seat.workspaceId, seat.id),
    budgetsToHandOn(tx, seat.workspaceId, seat.id),
  ]);
  const closesOn = handoverClosesOn(from, to);
  const [made] = await tx
    .insert(handovers)
    .values({
      workspaceId: seat.workspaceId,
      seatId: seat.id,
      fromTermId: from.id,
      toTermId: to?.id ?? null,
      opensOn: today < closesOn ? today : closesOn,
      closesOn,
      removeAccess: opening.removeAccess ?? false,
      createdBy: actor.id,
    })
    .returning();
  const labels = handoverChecklist(
    { sections: binderSections(binder, locale), work, dues, budgets },
    locale,
  );
  if (labels.length > 0) {
    await tx.insert(handoverItems).values(
      labels.map((label, position) => ({
        workspaceId: seat.workspaceId,
        handoverId: made!.id,
        position,
        label,
      })),
    );
  }
  await recordAudit(tx, actor, {
    workspaceId: seat.workspaceId,
    entityType: 'handover',
    entityId: made!.id,
    eventType: 'handover.opened',
    payload: {
      name: seat.name,
      seatId: seat.id,
      fromTermId: from.id,
      toTermId: to?.id ?? null,
      opensOn: made!.opensOn,
      closesOn,
      items: labels.length,
      removeAccess: made!.removeAccess,
    },
  });
  return made!;
}

/** Name the incoming term on an open handover that had none, and close on its first day. */
export async function linkNextTerm(tx: Tx, row: HandoverRow, to: HandoverTerm) {
  await tx
    .update(handovers)
    .set({ toTermId: to.id, closesOn: to.startsOn })
    .where(and(eq(handovers.id, row.id), eq(handovers.workspaceId, row.workspaceId)));
}

/** Whether someone holds a term of any seat in use, other than `termId`, now or later. */
async function holdsAnotherSeat(
  tx: Executor,
  workspaceId: string,
  userId: string,
  termId: string,
  today: string,
) {
  const [other] = await tx
    .select({ id: seatTerms.id })
    .from(seatTerms)
    .innerJoin(seats, and(eq(seats.id, seatTerms.seatId), isNull(seats.archivedAt)))
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        eq(seatTerms.userId, userId),
        ne(seatTerms.id, termId),
        sql`${seatTerms.endsOn} >= ${today}::date`,
      ),
    )
    .limit(1);
  return Boolean(other);
}

/**
 * Make the outgoing holder a guest, when the handover asked for it and
 * nothing stands in the way: never someone who also comes in, holds
 * another seat now or later, or is an admin or owner (their role is a
 * person's call). True when they were made a guest.
 */
async function removeAccess(
  tx: Tx,
  row: HandoverRow,
  from: HandoverTerm,
  to: HandoverTerm,
  today: string,
) {
  if (!row.removeAccess || !from.userId || from.userId === to.userId) return false;
  // Their pages' lock before the membership row's, as a publish takes them.
  await holdProofs(tx, row.workspaceId, from.userId);
  const [member] = await tx
    .select({ role: workspaceMembers.role, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, row.workspaceId),
        eq(workspaceMembers.userId, from.userId),
      ),
    )
    .for('update', { of: workspaceMembers });
  if (member?.role !== 'MEMBER') return false;
  if (await holdsAnotherSeat(tx, row.workspaceId, from.userId, from.id, today)) return false;
  const changed = await writeRoleChange(tx, ROBIS, {
    workspaceId: row.workspaceId,
    userId: from.userId,
    username: member.username,
    from: 'MEMBER',
    to: 'GUEST',
  });
  return changed !== null;
}

/**
 * Complete an open handover on the incoming term's first day: its
 * checklist stays as it was, the trail records how far it got, and the
 * outgoing holder is made a guest only if an admin chose so. The caller
 * holds the seat and has read the row locked. What the seat owns already
 * follows the new holder by date (O1).
 */
export async function completeHandover(
  tx: Tx,
  row: HandoverRow,
  { seat, from, to, today }: { seat: SeatRow; from: HandoverTerm; to: HandoverTerm; today: string },
): Promise<void> {
  const [tally] = await tx
    .select({ total: count(), done: count(handoverItems.doneAt) })
    .from(handoverItems)
    .where(
      and(eq(handoverItems.workspaceId, row.workspaceId), eq(handoverItems.handoverId, row.id)),
    );
  const accessRemoved = await removeAccess(tx, row, from, to, today);
  await tx
    .update(handovers)
    .set({ state: 'completed', completedAt: new Date() })
    .where(and(eq(handovers.id, row.id), eq(handovers.workspaceId, row.workspaceId)));
  await recordAudit(tx, ROBIS, {
    workspaceId: row.workspaceId,
    entityType: 'handover',
    entityId: row.id,
    eventType: 'handover.completed',
    payload: {
      name: seat.name,
      seatId: seat.id,
      fromTermId: from.id,
      toTermId: to.id,
      done: tally?.done ?? 0,
      total: tally?.total ?? 0,
      letter: row.letterDocumentId !== null,
      removeAccess: row.removeAccess,
      accessRemoved,
    },
  });
}

/** A term of this workspace by id, as a handover reads it. */
export async function termById(tx: Executor, workspaceId: string, termId: string | null) {
  if (!termId) return null;
  const [term] = await tx
    .select(TERM)
    .from(seatTerms)
    .where(and(eq(seatTerms.id, termId), eq(seatTerms.workspaceId, workspaceId)));
  return term ?? null;
}
