import {
  boardVisibleTo,
  cycles,
  documents,
  documentVisibleTo,
  type Executor,
  handoverItems,
  handovers,
  milestones,
  projectRowVisibleTo,
  projects,
  retros,
  seatTerms,
  users,
} from '@robis/database';
import {
  type HandoverActor,
  isUuid,
  mayManageHandover,
  mayTickHandover,
  SEAT_PAGE_ITEMS_MAX,
} from '@robis/shared';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiError } from '../errors.ts';
import { limitOfTerm, termsByPerson } from '../seats/limits.ts';
import { seatIn } from '../seats/store.ts';

/**
 * Seat handovers read for the API (O3): one with its checklist, letter and
 * retrospective as the reader may see them, and a seat's list. Every query
 * is held to the workspace; a letter the reader may not open and a
 * retrospective on a board they are not on are left out, as everywhere.
 */

export type HandoverRow = typeof handovers.$inferSelect;

/** The most cycles, milestones and retrospectives offered to link, newest first. */
const RETRO_CHOICES_MAX = 20;

const cycleRetro = alias(retros, 'cycle_retro');
const milestoneRetro = alias(retros, 'milestone_retro');
const fromTerm = alias(seatTerms, 'from_term');
const toTerm = alias(seatTerms, 'to_term');
const fromUser = alias(users, 'from_user');
const toUser = alias(users, 'to_user');

/** This workspace's handover of this seat, or a 404 for any other; locked for a change when asked. */
export async function handoverIn(
  db: Executor,
  workspaceId: string,
  seatId: string,
  handoverId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<HandoverRow> {
  if (!isUuid(handoverId)) throw ApiError.notFound('Handover not found');
  const query = db
    .select()
    .from(handovers)
    .where(
      and(
        eq(handovers.id, handoverId),
        eq(handovers.seatId, seatId),
        eq(handovers.workspaceId, workspaceId),
      ),
    );
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Handover not found');
  return row;
}

/** A term as either side of a handover shows it, with its holder's name. */
async function sideOf(db: Executor, workspaceId: string, termId: string | null) {
  if (!termId) return null;
  const [row] = await db
    .select({
      termId: seatTerms.id,
      userId: seatTerms.userId,
      name: users.name,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .leftJoin(users, eq(users.id, seatTerms.userId))
    .where(and(eq(seatTerms.id, termId), eq(seatTerms.workspaceId, workspaceId)));
  return row ?? null;
}

/** The checklist in its order, with who ticked each line. */
function itemsOf(db: Executor, workspaceId: string, handoverId: string) {
  return db
    .select({
      id: handoverItems.id,
      label: handoverItems.label,
      doneAt: handoverItems.doneAt,
      doneByName: users.name,
    })
    .from(handoverItems)
    .leftJoin(users, eq(users.id, handoverItems.doneBy))
    .where(
      and(eq(handoverItems.workspaceId, workspaceId), eq(handoverItems.handoverId, handoverId)),
    )
    .orderBy(asc(handoverItems.position));
}

/** The letter, when the reader may open it. */
async function letterOf(db: Executor, row: HandoverRow, viewerId: string) {
  if (!row.letterDocumentId) return null;
  const [letter] = await db
    .select({ id: documents.id, title: documents.title })
    .from(documents)
    .where(
      and(
        eq(documents.id, row.letterDocumentId),
        eq(documents.workspaceId, row.workspaceId),
        documentVisibleTo(viewerId),
      ),
    );
  return letter ?? null;
}

/** The linked retrospective, when the reader may read its board. */
async function retroOf(db: Executor, row: HandoverRow, viewerId: string) {
  if (!row.retroId) return null;
  const [retro] = await db
    .select({
      id: retros.id,
      projectName: projects.name,
      subjectName: sql<string>`coalesce(${cycles.name}, ${milestones.name}, '')`,
      closed: sql<boolean>`${retros.closedAt} is not null`,
    })
    .from(retros)
    .innerJoin(projects, eq(projects.id, retros.projectId))
    .leftJoin(cycles, eq(cycles.id, retros.cycleId))
    .leftJoin(milestones, eq(milestones.id, retros.milestoneId))
    .where(
      and(
        eq(retros.id, row.retroId),
        eq(retros.workspaceId, row.workspaceId),
        boardVisibleTo(viewerId, retros.projectId),
      ),
    );
  return retro ?? null;
}

/**
 * What a retrospective may be started for or linked from: cycles and
 * milestones without one, on boards the reader may read and not archived,
 * and the open retrospectives there, newest first.
 */
async function retroChoices(db: Executor, workspaceId: string, viewerId: string) {
  const readable = and(
    eq(projects.workspaceId, workspaceId),
    eq(projects.archived, false),
    projectRowVisibleTo(viewerId),
  );
  const [cycleRows, milestoneRows, retroRows] = await Promise.all([
    db
      .select({ id: cycles.id, name: cycles.name, projectName: projects.name })
      .from(cycles)
      .innerJoin(projects, eq(projects.id, cycles.projectId))
      .leftJoin(cycleRetro, eq(cycleRetro.cycleId, cycles.id))
      .where(and(eq(cycles.workspaceId, workspaceId), readable, isNull(cycleRetro.id)))
      .orderBy(desc(cycles.startsOn), asc(cycles.id))
      .limit(RETRO_CHOICES_MAX),
    db
      .select({ id: milestones.id, name: milestones.name, projectName: projects.name })
      .from(milestones)
      .innerJoin(projects, eq(projects.id, milestones.projectId))
      .leftJoin(milestoneRetro, eq(milestoneRetro.milestoneId, milestones.id))
      .where(and(eq(milestones.workspaceId, workspaceId), readable, isNull(milestoneRetro.id)))
      .orderBy(desc(milestones.createdAt), asc(milestones.id))
      .limit(RETRO_CHOICES_MAX),
    db
      .select({
        id: retros.id,
        subjectName: sql<string>`coalesce(${cycles.name}, ${milestones.name}, '')`,
        projectName: projects.name,
      })
      .from(retros)
      .innerJoin(projects, eq(projects.id, retros.projectId))
      .leftJoin(cycles, eq(cycles.id, retros.cycleId))
      .leftJoin(milestones, eq(milestones.id, retros.milestoneId))
      .where(and(eq(retros.workspaceId, workspaceId), readable, isNull(retros.closedAt)))
      .orderBy(desc(retros.createdAt), asc(retros.id))
      .limit(RETRO_CHOICES_MAX),
  ]);
  return {
    start: [
      ...milestoneRows.map((row) => ({ kind: 'milestone' as const, ...row })),
      ...cycleRows.map((row) => ({ kind: 'cycle' as const, ...row })),
    ],
    link: retroRows,
  };
}

/** The handover as the API shows it to `viewer`, with what they may do now. */
export async function handoverDetail(
  db: Executor,
  workspaceId: string,
  row: HandoverRow,
  viewer: HandoverActor,
) {
  const [seat, from, to, items, letter, retro] = await Promise.all([
    seatIn(db, workspaceId, row.seatId),
    sideOf(db, workspaceId, row.fromTermId),
    sideOf(db, workspaceId, row.toTermId),
    itemsOf(db, workspaceId, row.id),
    letterOf(db, row, viewer.userId),
    retroOf(db, row, viewer.userId),
  ]);
  if (!from) throw ApiError.notFound('Handover not found');
  const byPerson = await termsByPerson(
    db,
    workspaceId,
    seat.limitYears === null
      ? []
      : [from, ...(to ? [to] : [])].map((side) => ({ seatId: seat.id, userId: side.userId })),
  );
  const withLimit = <T extends { userId: string | null; startsOn: string; endsOn: string }>(
    side: T,
  ) => ({ ...side, ...limitOfTerm(byPerson, seat, side) });
  const open = row.state === 'open';
  const holders = { fromUserId: from.userId, toUserId: to?.userId ?? null };
  const tick = open && mayTickHandover(viewer, holders);
  const may = {
    manage: open && mayManageHandover(viewer),
    tick,
    writeLetter:
      tick && !row.letterDocumentId && from.userId !== null && viewer.userId === from.userId,
    linkRetro: tick,
  };
  return {
    handover: {
      id: row.id,
      seatId: row.seatId,
      seatName: seat.name,
      state: row.state,
      opensOn: row.opensOn,
      closesOn: row.closesOn,
      removeAccess: row.removeAccess,
      /** The seat's limit in years in a row, or null for none. */
      limitYears: seat.limitYears,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      from: withLimit(from),
      to: to ? withLimit(to) : null,
      items,
      letter,
      letterWritten: row.letterDocumentId !== null,
      retro,
    },
    may,
    retroChoices: may.linkRetro
      ? await retroChoices(db, workspaceId, viewer.userId)
      : { start: [], link: [] },
  };
}

/** A seat's handovers for its page: an open one first, then the latest first. */
export async function handoversOfSeat(db: Executor, workspaceId: string, seatId: string) {
  return db
    .select({
      id: handovers.id,
      state: handovers.state,
      opensOn: handovers.opensOn,
      closesOn: handovers.closesOn,
      fromName: fromUser.name,
      toName: toUser.name,
      completedAt: handovers.completedAt,
    })
    .from(handovers)
    .innerJoin(fromTerm, eq(fromTerm.id, handovers.fromTermId))
    .leftJoin(fromUser, eq(fromUser.id, fromTerm.userId))
    .leftJoin(toTerm, eq(toTerm.id, handovers.toTermId))
    .leftJoin(toUser, eq(toUser.id, toTerm.userId))
    .where(and(eq(handovers.workspaceId, workspaceId), eq(handovers.seatId, seatId)))
    .orderBy(sql`${handovers.state} <> 'open'`, desc(handovers.createdAt), desc(handovers.id))
    .limit(SEAT_PAGE_ITEMS_MAX);
}
