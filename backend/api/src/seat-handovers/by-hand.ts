import {
  type AuditActor,
  cycles,
  type Executor,
  milestones,
  retros,
  seatHolders,
  type Tx,
} from '@robis/database';
import { mayActOnRetro, type RetroActor, type RetroSubjectKind, shiftDay } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { retroIn } from '../retros/store.ts';
import { startRetro } from '../retros/write.ts';
import { loadProject } from '../routes/projects.ts';
import { seatIn } from '../seats/store.ts';
import { startTerm } from '../seats/write.ts';
import {
  type HandoverTerm,
  handoverTaken,
  holdSeat,
  nextTermOf,
  openHandover,
  termById,
} from './open.ts';

/**
 * What an admin or a holder does to a handover by hand (O3), beside the
 * scheduled look: an admin opens one from the seat's holder today, naming
 * the incoming member if wanted; a holder links a retrospective, started
 * now or already running. The routes check who may.
 */

/**
 * The incoming term: the seat's next one, or a new one for `incoming`
 * from the day after the outgoing term, made as any term is (so refused
 * past the seat's limit unless `pastLimit`). Refused when the next term is
 * already someone else's.
 */
async function incomingTerm(
  tx: Tx,
  actor: AuditActor & { id: string },
  seat: { id: string; workspaceId: string },
  from: HandoverTerm,
  incoming: { userId: string | undefined; pastLimit: boolean },
) {
  const next = await nextTermOf(tx, seat.workspaceId, seat.id, from);
  if (!incoming.userId) return next;
  if (next && next.userId !== incoming.userId) {
    throw ApiError.conflict('The seat’s next term is someone else’s', 'next_term_set');
  }
  if (next) return next;
  const termId = await startTerm(tx, actor, {
    workspaceId: seat.workspaceId,
    seatId: seat.id,
    userId: incoming.userId,
    startsOn: shiftDay(from.endsOn, 1),
    pastLimit: incoming.pastLimit,
  });
  return termById(tx, seat.workspaceId, termId);
}

/**
 * Open a handover by hand, from the seat's holder today, under the seat's
 * lock: refused for an archived seat, a seat nobody holds today, or a term
 * that already has one. Returns its id.
 */
export async function openByHand(
  tx: Tx,
  actor: AuditActor & { id: string },
  asked: {
    workspaceId: string;
    seatId: string;
    today: string;
    incomingUserId?: string;
    removeAccess?: boolean;
    /** Start the incoming term even past the seat's limit. */
    pastLimit?: boolean;
  },
): Promise<string> {
  const { workspaceId, today } = asked;
  await holdSeat(tx, asked.seatId);
  const seat = await seatIn(tx, workspaceId, asked.seatId, { lock: true });
  if (seat.archivedAt) throw ApiError.conflict('An archived seat has no holder', 'archived');
  const holder = (await seatHolders(tx, workspaceId, today, [seat.id])).get(seat.id);
  const from = holder ? await termById(tx, workspaceId, holder.termId) : null;
  if (!from) throw ApiError.conflict('Nobody holds this seat today', 'no_holder');
  if (await handoverTaken(tx, workspaceId, seat.id, from.id)) {
    throw ApiError.conflict('This term already has a handover', 'handover_exists');
  }
  const to = await incomingTerm(tx, actor, seat, from, {
    userId: asked.incomingUserId,
    pastLimit: asked.pastLimit ?? false,
  });
  const made = await openHandover(tx, actor, {
    seat,
    from,
    to,
    today,
    removeAccess: asked.removeAccess ?? false,
  });
  return made.id;
}

/** The cycle's or milestone's board and name, if it is this workspace's; a 404 otherwise. */
async function subjectOf(
  db: Executor,
  workspaceId: string,
  subject: { subjectKind: RetroSubjectKind; subjectId: string },
) {
  const table = subject.subjectKind === 'cycle' ? cycles : milestones;
  const [row] = await db
    .select({ projectId: table.projectId, name: table.name })
    .from(table)
    .where(and(eq(table.id, subject.subjectId), eq(table.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Not found');
  return row;
}

/** A retrospective already started that the reader may read: its id. */
async function readableRetro(
  db: Executor,
  workspaceId: string,
  reader: { id: string; actor: RetroActor },
  retroId: string,
) {
  const retro = await retroIn(db, workspaceId, retroId, reader.id);
  if (!mayActOnRetro(reader.actor, retro.closedAt !== null, 'read')) {
    throw ApiError.forbidden('You cannot read that retrospective');
  }
  return retro.id;
}

/** A retrospective to link, and the board of one started for it, if any. */
export interface RetroToLink {
  retroId: string;
  /** The board of a retrospective started just now, to tell once the transaction commits. */
  startedOn: string | null;
}

/**
 * The retrospective of a cycle or milestone on a board the reader may
 * read, started now with the rules of any retrospective, or the one it
 * has already. Runs in the caller's transaction, so a handover closed
 * meanwhile starts nothing.
 */
async function retroFor(
  tx: Tx,
  actor: AuditActor & { id: string },
  workspaceId: string,
  reader: { id: string; actor: RetroActor },
  subject: { subjectKind: RetroSubjectKind; subjectId: string },
): Promise<RetroToLink> {
  const found = await subjectOf(tx, workspaceId, subject);
  const project = await loadProject(tx, workspaceId, found.projectId, reader.id);
  if (!mayActOnRetro(reader.actor, false, 'write')) {
    throw ApiError.forbidden('You cannot start a retrospective there');
  }
  const started = await startRetro(tx, actor, {
    workspaceId,
    projectId: project.id,
    ...subject,
    name: found.name,
  });
  if (started) return { retroId: started.id, startedOn: project.id };
  const column = subject.subjectKind === 'cycle' ? retros.cycleId : retros.milestoneId;
  const [existing] = await tx
    .select({ id: retros.id })
    .from(retros)
    .where(and(eq(retros.workspaceId, workspaceId), eq(column, subject.subjectId)));
  if (!existing) throw ApiError.notFound('Retrospective not found');
  return { retroId: existing.id, startedOn: null };
}

/** The retrospective a holder asked to link, by id or by what it looks back on. */
export async function retroToLink(
  tx: Tx,
  actor: AuditActor & { id: string },
  workspaceId: string,
  reader: { id: string; actor: RetroActor },
  asked: { retroId?: string; subjectKind?: RetroSubjectKind; subjectId?: string },
): Promise<RetroToLink> {
  if (asked.retroId) {
    return {
      retroId: await readableRetro(tx, workspaceId, reader, asked.retroId),
      startedOn: null,
    };
  }
  if (!asked.subjectKind || !asked.subjectId) {
    throw ApiError.badRequest('Name a retrospective, or a cycle or milestone to start one for');
  }
  return retroFor(tx, actor, workspaceId, reader, {
    subjectKind: asked.subjectKind,
    subjectId: asked.subjectId,
  });
}
