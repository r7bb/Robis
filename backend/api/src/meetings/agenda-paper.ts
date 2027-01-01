import {
  type AuditActor,
  documents,
  documentVisibleTo,
  meetingAgendaItems,
  notify,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  isUuid,
  type NotificationChange,
  type OwnPaperAsker,
  type OwnPaperRefusal,
  ownPaperRefusal,
  paperAddedKey,
} from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import type { PaperMeeting } from './papers.ts';
import { papersDueMeeting } from './papers-due.ts';

/**
 * A presenter's own paper: the one document an agenda item rests on,
 * linked, changed or taken off by the item's presenter (or whoever sets
 * the agenda) without saving the whole agenda. Runs in the caller's
 * transaction with the meeting locked, the same lock an agenda save takes,
 * so the two queue and neither saves over the other half done.
 *
 * It touches only the item: the meeting's papers (`papers.ts`) are a list
 * of their own, which the agenda save never writes either. The document
 * keeps its own access, as on the agenda: it must be a published one of
 * the workspace the caller may open, and one linked that they may not open
 * stays unless they name another. The trail never names the document (a
 * reader of the trail may not open it), nor a closed item's title; the
 * organiser, when someone else adds it, hears once for each document.
 */

type Item = {
  id: string;
  title: string;
  presenterId: string | null;
  documentId: string | null;
  closed: boolean;
};

const REFUSED: Record<OwnPaperRefusal, () => ApiError> = {
  agent: () => ApiError.forbidden('People add papers to the agenda, not agents'),
  closed_needs_member: () =>
    new ApiError(
      403,
      'closed_needs_member',
      'Only members, admins and owners add papers to a closed session item',
    ),
  not_presenter: () =>
    new ApiError(
      403,
      'not_presenter',
      'Only the item’s presenter, the meeting’s organiser or an admin adds its paper',
    ),
  meeting_canceled: () => ApiError.conflict('That meeting was cancelled', 'meeting_canceled'),
  meeting_started: () => ApiError.conflict('That meeting has started', 'meeting_started'),
};

/** The item on this meeting, or a 404. */
async function itemOn(tx: Tx, workspaceId: string, meetingId: string, itemId: string) {
  const notFound = () => ApiError.notFound('Agenda item not found');
  if (!isUuid(itemId)) throw notFound();
  const [item] = await tx
    .select({
      id: meetingAgendaItems.id,
      title: meetingAgendaItems.title,
      presenterId: meetingAgendaItems.presenterId,
      documentId: meetingAgendaItems.documentId,
      closed: meetingAgendaItems.closed,
    })
    .from(meetingAgendaItems)
    .where(
      and(
        eq(meetingAgendaItems.id, itemId),
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meetingId),
      ),
    );
  if (!item) throw notFound();
  return item;
}

/** The document in the workspace if the caller may open it, with whether it is a draft; else null. */
async function openable(tx: Tx, workspaceId: string, documentId: string, viewerId: string) {
  const [row] = await tx
    .select({ draft: documents.draft })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.workspaceId, workspaceId),
        documentVisibleTo(viewerId),
      ),
    );
  return row ?? null;
}

/**
 * Refuse a document named that is not a published one of the workspace the
 * caller may open, and taking off one they may not open.
 */
async function assertDocument(
  tx: Tx,
  workspaceId: string,
  item: Item,
  asked: string | null,
  viewerId: string,
) {
  if (asked !== null) {
    const found = await openable(tx, workspaceId, asked, viewerId);
    if (!found) {
      throw ApiError.badRequest(
        'An agenda item’s document must be one in this workspace that you can open',
        'agenda_document_not_found',
      );
    }
    if (found.draft) {
      throw ApiError.badRequest(
        'Publish a draft before linking it to the agenda',
        'agenda_document_is_draft',
      );
    }
    return;
  }
  if (item.documentId && !(await openable(tx, workspaceId, item.documentId, viewerId))) {
    throw new ApiError(
      403,
      'agenda_document_hidden',
      'Only someone who can open the linked document takes it off',
    );
  }
}

/** Tell the organiser someone else added the paper: once for the item, a closed item unnamed. */
async function tellOrganiser(
  tx: Tx,
  actor: AuditActor & { id: string },
  at: { workspaceId: string; meeting: PaperMeeting; item: Item },
) {
  const { workspaceId, meeting, item } = at;
  if (!meeting.organizerId || meeting.organizerId === actor.id) return;
  await notify(tx, [
    {
      userId: meeting.organizerId,
      workspaceId,
      actorId: actor.id,
      kind: 'meeting',
      entityType: 'meeting',
      entityId: meeting.id,
      dedupeKey: paperAddedKey(item.id),
      payload: {
        meetingId: meeting.id,
        itemId: item.id,
        title: meeting.title,
        // A closed session item's title stays out of the inbox and the email.
        ...(item.closed ? {} : { body: item.title }),
        change: 'paper_added' satisfies NotificationChange,
      },
    },
  ]);
}

/**
 * Link `documentId` to the item, or take its document off (null), inside
 * the caller's transaction with the meeting locked. Whether anything
 * changed: the same document again changes nothing, and is not recorded.
 */
export async function setItemPaper(
  tx: Tx,
  actor: AuditActor & { id: string },
  ask: {
    workspaceId: string;
    meeting: PaperMeeting;
    itemId: string;
    documentId: string | null;
    asker: Omit<OwnPaperAsker, 'id'>;
    now: Date;
  },
): Promise<boolean> {
  const { workspaceId, meeting, documentId } = ask;
  if (ask.asker.agent) throw REFUSED.agent();
  const item = await itemOn(tx, workspaceId, meeting.id, ask.itemId);
  const state = await papersDueMeeting(tx, workspaceId, meeting.id);
  const refusal = ownPaperRefusal({ ...ask.asker, id: actor.id }, item, state, ask.now);
  if (refusal) throw REFUSED[refusal]();
  // Checked before the same-document shortcut, so naming a document you may
  // not open says nothing of whether it is the one linked.
  await assertDocument(tx, workspaceId, item, documentId, actor.id);
  if (item.documentId === documentId) return false;

  await tx
    .update(meetingAgendaItems)
    .set({ documentId, updatedAt: ask.now })
    .where(
      and(eq(meetingAgendaItems.id, item.id), eq(meetingAgendaItems.workspaceId, workspaceId)),
    );
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.agenda_paper_set',
    payload: {
      title: meeting.title,
      ...(item.closed ? {} : { item: item.title }),
      linked: documentId !== null,
    },
  });
  if (documentId !== null) await tellOrganiser(tx, actor, { workspaceId, meeting, item });
  return true;
}
