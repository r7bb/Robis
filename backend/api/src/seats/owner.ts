import {
  type AuditActor,
  type Database,
  decisions,
  documents,
  documentVisibleTo,
  issues,
  issueVisibleTo,
  projects,
  publishEvent,
  recordAudit,
  seats,
  type Tx,
} from '@robis/database';
import { can, decisionKey, mayKeepDecision, type Role, type SeatOwnedKind } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { decisionIn } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';

/**
 * Giving an issue, decision or document to a seat (O1), or taking it back.
 * Whoever may change the item may: an issue's editors, whoever may name a
 * decision's owner (its owner or an admin, or its proposer while it has
 * none), a document's editors; never an agent, on any of them. The item
 * must be one the asker may read, else it is not found,
 * and the seat this workspace's and in use. The item's own person fields
 * (assignee, owner) stay as they were: the seat is beside them, shown
 * with its holder.
 */

type Asker = { id: string; role: Role; agent: boolean };

export type SeatOwnerAsk = {
  workspaceId: string;
  kind: SeatOwnedKind;
  itemId: string;
  seatId: string | null;
};

/** The seat named, this workspace's and in use, by name; null for none. */
async function seatToGive(tx: Tx, workspaceId: string, seatId: string | null) {
  if (!seatId) return null;
  const [seat] = await tx
    .select({ id: seats.id, name: seats.name, archivedAt: seats.archivedAt })
    .from(seats)
    .where(and(eq(seats.id, seatId), eq(seats.workspaceId, workspaceId)));
  if (!seat) throw ApiError.notFound('Seat not found');
  if (seat.archivedAt) throw ApiError.conflict('An archived seat owns nothing new', 'archived');
  return seat;
}

const forbidden = () => ApiError.forbidden('You cannot change who owns this');

/** The issue, as its editors may change it, with what its trail entry names; never one in triage. */
async function issueToGive(tx: Tx, workspaceId: string, itemId: string, asker: Asker) {
  if (!can(asker.role, 'issue:update')) throw forbidden();
  const [row] = await tx
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      projectId: issues.projectId,
      boardKey: projects.key,
      ownerSeatId: issues.ownerSeatId,
      triageEnteredAt: issues.triageEnteredAt,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.id, itemId),
        eq(issues.workspaceId, workspaceId),
        issueVisibleTo(asker.id, issues.id),
      ),
    )
    .for('update', { of: issues });
  if (!row) throw ApiError.notFound('Issue not found');
  if (row.triageEnteredAt) {
    throw ApiError.badRequest('Accept the issue from triage first', 'in_triage');
  }
  return row;
}

async function documentToGive(tx: Tx, workspaceId: string, itemId: string, asker: Asker) {
  if (!can(asker.role, 'project:update')) throw forbidden();
  const [row] = await tx
    .select({
      id: documents.id,
      title: documents.title,
      projectId: documents.projectId,
      draft: documents.draft,
      ownerSeatId: documents.ownerSeatId,
    })
    .from(documents)
    .where(
      and(
        eq(documents.id, itemId),
        eq(documents.workspaceId, workspaceId),
        documentVisibleTo(asker.id),
      ),
    )
    .for('update');
  if (!row) throw ApiError.notFound('Document not found');
  // A draft is its writer's alone; a seat's work is the workspace's.
  if (row.draft) throw ApiError.badRequest('Publish the document first', 'draft');
  return row;
}

/**
 * Set or clear the seat that owns the item, with one audit event on the
 * item (`seat.owner_set`). Returns the board to tell, for an issue.
 */
export async function setSeatOwner(tx: Tx, actor: AuditActor, asker: Asker, ask: SeatOwnerAsk) {
  const { workspaceId, kind, itemId } = ask;
  // Which seat answers for the work is a person's call, as naming a
  // decision's owner is: an agent may edit an issue but never this.
  if (asker.agent) throw forbidden();
  const seat = await seatToGive(tx, workspaceId, ask.seatId);
  const event = (fromSeatId: string | null, about: Record<string, unknown>) =>
    recordAudit(tx, actor, {
      workspaceId,
      entityType: kind,
      entityId: itemId,
      eventType: 'seat.owner_set',
      payload: { ...about, seatId: seat?.id ?? null, seat: seat?.name ?? null, fromSeatId },
    });
  const seatId = seat?.id ?? null;

  if (kind === 'issue') {
    const issue = await issueToGive(tx, workspaceId, itemId, asker);
    if (issue.ownerSeatId === seatId) return { projectId: null };
    await tx
      .update(issues)
      .set({ ownerSeatId: seatId, updatedAt: new Date() })
      .where(and(eq(issues.id, issue.id), eq(issues.workspaceId, workspaceId)));
    await event(issue.ownerSeatId, {
      key: `${issue.boardKey}-${issue.number}`,
      title: issue.title,
      projectId: issue.projectId,
    });
    return { projectId: issue.projectId, issueId: issue.id };
  }

  if (kind === 'decision') {
    const row = await decisionIn(tx, workspaceId, itemId, asker.id, { lock: true });
    // As for naming its owner: whoever keeps it, or whoever proposed it while it has no owner.
    if (!mayKeepDecision(row, asker, { naming: true })) throw forbidden();
    if (row.ownerSeatId === seatId) return { projectId: null };
    await tx
      .update(decisions)
      .set({ ownerSeatId: seatId, updatedAt: new Date() })
      .where(and(eq(decisions.id, row.id), eq(decisions.workspaceId, workspaceId)));
    await event(row.ownerSeatId, {
      key: decisionKey(row.number),
      title: row.title,
      projectId: row.projectId,
    });
    return { projectId: null };
  }

  const doc = await documentToGive(tx, workspaceId, itemId, asker);
  if (doc.ownerSeatId === seatId) return { projectId: null };
  await tx
    .update(documents)
    .set({ ownerSeatId: seatId })
    .where(and(eq(documents.id, doc.id), eq(documents.workspaceId, workspaceId)));
  await event(doc.ownerSeatId, { title: doc.title, projectId: doc.projectId });
  return { projectId: null };
}

/** After the change: a board showing the issue reads it again. */
export async function tellOwnerSet(
  db: Database,
  told: { workspaceId: string; actorId: string; projectId: string | null; issueId?: string },
) {
  if (!told.projectId || !told.issueId) return;
  await publishEvent(db, {
    type: 'issue.updated',
    workspaceId: told.workspaceId,
    projectId: told.projectId,
    issueId: told.issueId,
    actorId: told.actorId,
  });
}
