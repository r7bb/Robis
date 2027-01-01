import {
  type AuditActor,
  documents,
  documentVisibleTo,
  type Executor,
  meetingPapers,
  notify,
  recordAudit,
  type Tx,
} from '@robis/database';
import { type NotificationChange, papersToTell } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { currentVersion } from '../document-confirmations/store.ts';
import { ApiError } from '../errors.ts';
import { changedSinceSent, paperChangedKey } from './paper-read-state.ts';
import { setSentVersion } from './paper-sent-versions.ts';
import { assertPaperShown, type PaperMeeting } from './papers.ts';
import { askedPeople, assertMeetingAhead } from './papers-sent.ts';

/**
 * Telling the people asked to a meeting that one of its papers changed
 * since the papers were sent: whoever may send them does it, as a person,
 * once for each version of the words. Those told are the people sending
 * tells (asked, not declined, still in the workspace, not the sender), but
 * only those who may open that paper, so nobody learns the title of one
 * they cannot. The words told of are then kept as sent, so the mark
 * clears. Runs in the caller's transaction, the meeting locked.
 */

type PaperAt = { workspaceId: string; meeting: PaperMeeting; documentId: string };

/** The paper's title and the version its words were sent with, for one the actor may open. */
async function sentPaper(tx: Tx, at: PaperAt, actorId: string) {
  const { workspaceId, meeting, documentId } = at;
  await assertPaperShown(tx, workspaceId, meeting.id, documentId, actorId);
  const [row] = await tx
    .select({ title: documents.title, sentTextHash: meetingPapers.sentTextHash })
    .from(meetingPapers)
    .innerJoin(documents, eq(documents.id, meetingPapers.documentId))
    .where(
      and(
        eq(meetingPapers.workspaceId, workspaceId),
        eq(meetingPapers.meetingId, meeting.id),
        eq(meetingPapers.documentId, documentId),
      ),
    );
  if (!row) throw ApiError.notFound('That paper is not on this meeting');
  return row;
}

/** Whether this person may open the document. */
async function mayOpen(db: Executor, at: PaperAt, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.id, at.documentId),
        eq(documents.workspaceId, at.workspaceId),
        documentVisibleTo(userId),
      ),
    );
  return row !== undefined;
}

/** Who hears the paper changed: the people sending tells, among those who may open it. */
async function peopleToTell(db: Executor, at: PaperAt, senderId: string) {
  const readers = [];
  for (const one of await askedPeople(db, at.workspaceId, at.meeting.id)) {
    readers.push({ ...one, papers: (await mayOpen(db, at, one.userId)) ? 1 : 0 });
  }
  return papersToTell(readers, senderId);
}

/** Tell the people asked that a sent paper changed; how many were told. */
export async function tellPaperChanged(
  tx: Tx,
  actor: AuditActor & { id: string },
  at: PaperAt & { now: Date },
): Promise<{ told: number }> {
  const { workspaceId, meeting, documentId, now } = at;
  const paper = await sentPaper(tx, at, actor.id);
  const { papersSentAt } = await assertMeetingAhead(tx, {
    workspaceId,
    meetingId: meeting.id,
    now,
  });
  if (!papersSentAt) {
    throw ApiError.conflict('The papers have not been sent yet', 'papers_not_sent');
  }
  const version = await currentVersion(tx, documentId);
  if (!changedSinceSent(paper.sentTextHash, version)) {
    throw ApiError.conflict('That paper has not changed since it was sent', 'paper_not_changed');
  }
  const told = await peopleToTell(tx, at, actor.id);
  // Nobody to tell: nothing is kept, so the paper still shows as changed.
  if (told.length === 0) {
    throw ApiError.conflict('Nobody asked to this meeting would hear of it', 'no_recipients');
  }

  await setSentVersion(tx, { workspaceId, meetingId: meeting.id, documentId }, version);
  // The meeting and a count: neither the paper's title nor its words go on the trail.
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.paper_change_told',
    payload: { title: meeting.title, told: told.length },
  });
  await notify(
    tx,
    told.map(({ userId }) => ({
      userId,
      workspaceId,
      actorId: actor.id,
      kind: 'meeting',
      entityType: 'meeting',
      entityId: meeting.id,
      // Once for each version of the words: changed again, it is news again.
      dedupeKey: paperChangedKey(meeting.id, documentId, version),
      payload: {
        meetingId: meeting.id,
        title: meeting.title,
        body: paper.title,
        change: 'paper_changed' satisfies NotificationChange,
      },
    })),
  );
  return { told: told.length };
}
