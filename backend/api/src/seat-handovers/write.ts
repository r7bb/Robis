import {
  type AuditActor,
  documents,
  handoverItems,
  handovers,
  recordAudit,
  type Tx,
} from '@robis/database';
import { type HandoverLetter, isUuid, type Locale, letterText, letterTitle } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { startDocument } from '../routes/documents.ts';
import type { SeatRow } from '../seats/store.ts';
import type { HandoverRow } from './store.ts';

/**
 * Changes to an open handover (O3), each inside the caller's transaction
 * with its trail event; the routes check who may make them, on the row
 * read locked. A handover that has completed or been cancelled stays as
 * it was: every change here is refused with 409 then.
 */

const about = (row: HandoverRow) => ({
  workspaceId: row.workspaceId,
  entityType: 'handover',
  entityId: row.id,
});

/** Refused unless the handover is still open. */
export function assertOpen(row: HandoverRow) {
  if (row.state !== 'open') {
    throw ApiError.conflict('This handover is closed', 'handover_closed');
  }
}

/** Tick a line of the checklist, or untick it; nothing is written when it already is so. */
export async function tickItem(
  tx: Tx,
  actor: AuditActor & { id: string },
  { row, seat, itemId, done }: { row: HandoverRow; seat: SeatRow; itemId: string; done: boolean },
) {
  assertOpen(row);
  if (!isUuid(itemId)) throw ApiError.notFound('Item not found');
  const mine = and(
    eq(handoverItems.id, itemId),
    eq(handoverItems.handoverId, row.id),
    eq(handoverItems.workspaceId, row.workspaceId),
  );
  const [item] = await tx.select().from(handoverItems).where(mine).for('update');
  if (!item) throw ApiError.notFound('Item not found');
  if ((item.doneAt !== null) === done) return;
  await tx
    .update(handoverItems)
    .set(done ? { doneAt: new Date(), doneBy: actor.id } : { doneAt: null, doneBy: null })
    .where(mine);
  await recordAudit(tx, actor, {
    ...about(row),
    eventType: 'handover.item_done',
    payload: { name: seat.name, itemId: item.id, label: item.label, done },
  });
}

/** Choose whether the outgoing holder is made a guest when it completes. */
export async function setRemoveAccess(
  tx: Tx,
  actor: AuditActor,
  { row, seat, removeAccess }: { row: HandoverRow; seat: SeatRow; removeAccess: boolean },
) {
  assertOpen(row);
  if (row.removeAccess === removeAccess) return;
  await tx
    .update(handovers)
    .set({ removeAccess })
    .where(and(eq(handovers.id, row.id), eq(handovers.workspaceId, row.workspaceId)));
  await recordAudit(tx, actor, {
    ...about(row),
    eventType: 'handover.updated',
    payload: { name: seat.name, removeAccess },
  });
}

/** Cancel an open handover. */
export async function cancelHandover(
  tx: Tx,
  actor: AuditActor,
  { row, seat }: { row: HandoverRow; seat: SeatRow },
) {
  assertOpen(row);
  await tx
    .update(handovers)
    .set({ state: 'cancelled' })
    .where(and(eq(handovers.id, row.id), eq(handovers.workspaceId, row.workspaceId)));
  await recordAudit(tx, actor, {
    ...about(row),
    eventType: 'handover.cancelled',
    payload: { name: seat.name },
  });
}

/**
 * The outgoing holder's letter to the next one: a text document at the
 * workspace's top level, in their language, owned by the seat so it is
 * among what the seat owns, and linked from the handover. Written once;
 * after that it is edited as any document is. Returns the document's id,
 * for the caller to tell the workspace once committed.
 */
export async function writeLetter(
  tx: Tx,
  actor: AuditActor & { id: string },
  {
    row,
    seat,
    user,
    locale,
    letter,
  }: {
    row: HandoverRow;
    seat: SeatRow;
    user: { id: string; kind: string };
    locale: Locale;
    letter: HandoverLetter;
  },
): Promise<string> {
  assertOpen(row);
  if (row.letterDocumentId) {
    throw ApiError.conflict('The letter is written: edit its document instead', 'letter_written');
  }
  const made = await startDocument(tx, actor, {
    user,
    workspaceId: row.workspaceId,
    input: { title: letterTitle(seat.name, locale), kind: 'text' },
    text: letterText(seat.name, letter, locale),
  });
  await tx
    .update(documents)
    .set({ ownerSeatId: seat.id })
    .where(and(eq(documents.id, made.id), eq(documents.workspaceId, row.workspaceId)));
  await tx
    .update(handovers)
    .set({ letterDocumentId: made.id })
    .where(and(eq(handovers.id, row.id), eq(handovers.workspaceId, row.workspaceId)));
  await recordAudit(tx, actor, {
    ...about(row),
    eventType: 'handover.letter_written',
    payload: { name: seat.name, documentId: made.id },
  });
  return made.id;
}

/** Link a retrospective the caller has checked the reader may use. */
export async function linkRetro(
  tx: Tx,
  actor: AuditActor,
  { row, seat, retroId }: { row: HandoverRow; seat: SeatRow; retroId: string },
) {
  assertOpen(row);
  await tx
    .update(handovers)
    .set({ retroId })
    .where(and(eq(handovers.id, row.id), eq(handovers.workspaceId, row.workspaceId)));
  await recordAudit(tx, actor, {
    ...about(row),
    eventType: 'handover.retro_linked',
    payload: { name: seat.name, retroId },
  });
}
