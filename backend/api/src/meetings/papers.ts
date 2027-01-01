import {
  type AuditActor,
  committees,
  documents,
  documentVisibleTo,
  type Executor,
  meetingAttendees,
  meetingPaperReads,
  meetingPapers,
  meetings,
  memberNow,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { isUuid, lastMeetingStart, MEETING_PAPERS_MAX } from '@robis/shared';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import { currentVersion, currentVersions } from '../document-confirmations/store.ts';
import { ApiError } from '../errors.ts';
import { noticeColumns, shortNoticeOf } from './notice-period.ts';
import { notesOfViewer } from './paper-notes.ts';
import { type SharedPaperNote, sharedNotesFor } from './paper-notes-shared.ts';
import { changedSinceSent, type PaperReads, paperReadState } from './paper-read-state.ts';
import { sentVersions } from './paper-sent-versions.ts';

/**
 * A meeting's papers (a board pack): the workspace documents to read
 * before it, in order. A paper only points at a document, which keeps its
 * own access: each reader sees only the papers whose documents they may
 * open (`documentVisibleTo`), and an editor's list leaves alone the papers
 * they cannot see. Who has read a paper is counted, never listed, and only
 * people in the workspace today count, and only for the words as they are
 * now: a read marked before the words changed is shown to its reader as
 * changed since they read it, and counts again once they mark it again.
 * Whoever may send the papers sees, once they are sent, which changed
 * since, and may tell the people asked (paper-change-told.ts).
 */

export type PaperMeeting = { id: string; title: string; organizerId: string | null };

const paperNotFound = () => ApiError.notFound('That paper is not on this meeting');

/** The meeting in this workspace, or a 404. Locked for update when asked, so two saves queue. */
export async function paperMeeting(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<PaperMeeting> {
  if (!isUuid(meetingId)) throw ApiError.notFound('Meeting not found');
  const query = db
    .select({ id: meetings.id, title: meetings.title, organizerId: meetings.organizerId })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  const [meeting] = lock ? await query.for('update') : await query;
  if (!meeting) throw ApiError.notFound('Meeting not found');
  return meeting;
}

/**
 * What a pack opens with: the meeting's title, committee, first start,
 * length and agenda, and whether it was called at short notice.
 */
async function meetingSummary(db: Executor, workspaceId: string, meetingId: string) {
  const [row] = await db
    .select({
      title: meetings.title,
      agenda: meetings.agenda,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      repeatCount: meetings.repeatCount,
      canceled: sql<boolean>`${meetings.canceledAt} is not null`,
      papersSentAt: meetings.papersSentAt,
      committeeName: committees.name,
      ...noticeColumns,
    })
    .from(meetings)
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .leftJoin(
      committees,
      and(eq(committees.id, meetings.committeeId), eq(committees.workspaceId, workspaceId)),
    )
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return {
    papersSentAt: row.papersSentAt,
    title: row.title,
    agenda: row.agenda,
    startsAt: row.startsAt.toISOString(),
    lastStartsAt: lastMeetingStart({ ...row, timeZone: row.noticeTimeZone }).toISOString(),
    durationMinutes: row.durationMinutes,
    canceled: row.canceled,
    committeeName: row.committeeName,
    shortNotice: shortNoticeOf(row),
  };
}

/** The papers the viewer may open, in order, without their reads. */
export async function visiblePapers(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewerId: string,
) {
  return db
    .select({
      documentId: meetingPapers.documentId,
      title: documents.title,
      position: meetingPapers.position,
      addedByName: users.name,
    })
    .from(meetingPapers)
    .innerJoin(
      documents,
      and(eq(documents.id, meetingPapers.documentId), eq(documents.workspaceId, workspaceId)),
    )
    .leftJoin(users, eq(users.id, meetingPapers.addedBy))
    .where(
      and(
        eq(meetingPapers.workspaceId, workspaceId),
        eq(meetingPapers.meetingId, meetingId),
        documentVisibleTo(viewerId),
      ),
    )
    .orderBy(asc(meetingPapers.position));
}

/** How many people in the workspace today have read each paper, by the version they read. */
async function readCounts(db: Executor, workspaceId: string, meetingId: string) {
  const rows = await db
    .select({
      documentId: meetingPaperReads.documentId,
      textHash: meetingPaperReads.textHash,
      readers: count(),
    })
    .from(meetingPaperReads)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, meetingPaperReads.workspaceId),
        eq(workspaceMembers.userId, meetingPaperReads.userId),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(meetingPaperReads.workspaceId, workspaceId),
        eq(meetingPaperReads.meetingId, meetingId),
      ),
    )
    .groupBy(meetingPaperReads.documentId, meetingPaperReads.textHash);
  const byPaper = new Map<string, PaperReads[]>();
  for (const { documentId, ...reads } of rows) {
    byPaper.set(documentId, [...(byPaper.get(documentId) ?? []), reads]);
  }
  return byPaper;
}

/** The papers the viewer has marked as read, with the version each was marked for. */
async function readByViewer(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewerId: string,
) {
  const rows = await db
    .select({ documentId: meetingPaperReads.documentId, textHash: meetingPaperReads.textHash })
    .from(meetingPaperReads)
    .where(
      and(
        eq(meetingPaperReads.workspaceId, workspaceId),
        eq(meetingPaperReads.meetingId, meetingId),
        eq(meetingPaperReads.userId, viewerId),
      ),
    );
  return new Map(rows.map((row) => [row.documentId, row.textHash]));
}

const NO_VERSIONS = new Map<string, string>();

/**
 * The version of the words now of each of the viewer's papers that some
 * read was marked for a version of, or that was sent: reads with no
 * version stand whatever the words, so a paper with only those, and never
 * sent, needs none. Each document is loaded once.
 */
async function versionsToCheck(
  db: Executor,
  documentIds: readonly string[],
  counts: ReadonlyMap<string, readonly PaperReads[]>,
  sent: ReadonlyMap<string, string>,
) {
  const versioned = documentIds.filter(
    (id) => sent.has(id) || counts.get(id)?.some((read) => read.textHash !== null),
  );
  return versioned.length > 0 ? currentVersions(db, versioned) : NO_VERSIONS;
}

/**
 * The version each paper was sent with, only for whoever may send them
 * and once they have been: nobody else is shown a paper changed since.
 */
async function sentToCheck(
  db: Executor,
  at: { workspaceId: string; meetingId: string },
  viewer: { canSend: boolean },
  papersSentAt: Date | null,
) {
  return viewer.canSend && papersSentAt ? sentVersions(db, at) : NO_VERSIONS;
}

/** The people asked to the meeting who are in the workspace today. */
async function attendeeCount(db: Executor, workspaceId: string, meetingId: string) {
  const [row] = await db
    .select({ people: count() })
    .from(meetingAttendees)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, meetingAttendees.userId),
        memberNow(),
      ),
    )
    .where(eq(meetingAttendees.meetingId, meetingId));
  return row?.people ?? 0;
}

const NO_SHARED_NOTES = new Map<string, SharedPaperNote[]>();

/**
 * A meeting's papers as the viewer reads them, with their own notes on
 * each and, for a person (not an agent), the notes others shared on it.
 */
export async function papersOf(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewer: {
    id: string;
    canEdit: boolean;
    canSend: boolean;
    seesCommittee: boolean;
    readsSharedNotes: boolean;
  },
) {
  const [{ papersSentAt, ...summary }, papers, counts, mine, notes, shared, attendees] =
    await Promise.all([
      meetingSummary(db, workspaceId, meetingId),
      visiblePapers(db, workspaceId, meetingId, viewer.id),
      readCounts(db, workspaceId, meetingId),
      readByViewer(db, workspaceId, meetingId, viewer.id),
      notesOfViewer(db, workspaceId, meetingId, viewer.id),
      viewer.readsSharedNotes
        ? sharedNotesFor(db, workspaceId, meetingId, viewer.id)
        : NO_SHARED_NOTES,
      attendeeCount(db, workspaceId, meetingId),
    ]);
  const sent = await sentToCheck(db, { workspaceId, meetingId }, viewer, papersSentAt);
  // Only the papers the viewer may open are read, so their words tell nothing of the others.
  const versions = await versionsToCheck(
    db,
    papers.map((paper) => paper.documentId),
    counts,
    sent,
  );
  // Guests and agents never learn which committee a meeting is for.
  const meeting = viewer.seesCommittee ? summary : { ...summary, committeeName: null };
  return {
    meeting,
    papers: papers.map((paper) => ({
      ...paper,
      ...paperReadState(
        mine.get(paper.documentId),
        counts.get(paper.documentId) ?? [],
        versions.get(paper.documentId),
      ),
      changedSinceSent: changedSinceSent(
        sent.get(paper.documentId),
        versions.get(paper.documentId),
      ),
      // Only the viewer's own, and only on a paper they may still open.
      myNote: notes.get(paper.documentId)?.body ?? null,
      myNoteShared: notes.get(paper.documentId)?.shared ?? false,
      sharedNotes: shared.get(paper.documentId) ?? [],
    })),
    attendeeCount: attendees,
    canEdit: viewer.canEdit,
    canSend: viewer.canSend,
    papersSentAt,
  };
}

/** Of these documents, the ones in the workspace the viewer may open, with whether each is a draft. */
async function openable(tx: Tx, workspaceId: string, ids: readonly string[], viewerId: string) {
  if (ids.length === 0) return new Map<string, boolean>();
  const rows = await tx
    .select({ id: documents.id, draft: documents.draft })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, workspaceId),
        inArray(documents.id, [...ids]),
        documentVisibleTo(viewerId),
      ),
    );
  return new Map(rows.map((row) => [row.id, row.draft]));
}

/** Refuse a list naming a document that is not a published one of the workspace the editor may open. */
function assertPublishedPapers(asked: readonly string[], seen: ReadonlyMap<string, boolean>) {
  if (asked.some((id) => !seen.has(id))) {
    throw ApiError.badRequest(
      'A paper must be a document in this workspace that you can open',
      'paper_not_found',
    );
  }
  if (asked.some((id) => seen.get(id))) {
    throw ApiError.badRequest('Publish a draft before adding it as a paper', 'paper_is_draft');
  }
}

/**
 * Put the papers in `ordered` on the meeting at their places, keeping who
 * first added each, and take off `removed` (their reads go by cascade).
 */
async function writePapers(
  tx: Tx,
  at: { workspaceId: string; meetingId: string; addedBy: string },
  ordered: readonly string[],
  removed: readonly string[],
) {
  const { workspaceId, meetingId, addedBy } = at;
  if (removed.length > 0) {
    await tx
      .delete(meetingPapers)
      .where(
        and(
          eq(meetingPapers.workspaceId, workspaceId),
          eq(meetingPapers.meetingId, meetingId),
          inArray(meetingPapers.documentId, [...removed]),
        ),
      );
  }
  if (ordered.length === 0) return;
  await tx
    .insert(meetingPapers)
    .values(
      ordered.map((documentId, position) => ({
        meetingId,
        workspaceId,
        documentId,
        position,
        addedBy,
      })),
    )
    .onConflictDoUpdate({
      target: [meetingPapers.meetingId, meetingPapers.documentId],
      set: { position: sql`excluded.position` },
    });
}

/**
 * Set a meeting's papers, in order, inside the caller's transaction with
 * the meeting locked. Papers kept keep their reads and who added them;
 * papers left off go, and their reads with them. Papers the editor cannot
 * open are kept, after theirs, so a list nobody could see whole is never
 * cut short by accident.
 */
export async function setPapers(
  tx: Tx,
  actor: AuditActor & { id: string },
  change: { workspaceId: string; meeting: PaperMeeting; documentIds: readonly string[] },
) {
  const { workspaceId, meeting, documentIds } = change;
  const current = await tx
    .select({ documentId: meetingPapers.documentId })
    .from(meetingPapers)
    .where(and(eq(meetingPapers.workspaceId, workspaceId), eq(meetingPapers.meetingId, meeting.id)))
    .orderBy(asc(meetingPapers.position));
  const currentIds = current.map((row) => row.documentId);
  const seen = await openable(
    tx,
    workspaceId,
    [...new Set([...documentIds, ...currentIds])],
    actor.id,
  );
  assertPublishedPapers(documentIds, seen);
  const hidden = currentIds.filter((id) => !seen.has(id) && !documentIds.includes(id));
  const ordered = [...documentIds, ...hidden];
  if (ordered.length > MEETING_PAPERS_MAX) {
    throw ApiError.badRequest(
      `A meeting has at most ${MEETING_PAPERS_MAX} papers`,
      'too_many_papers',
    );
  }

  const removed = currentIds.filter((id) => !ordered.includes(id));
  await writePapers(
    tx,
    { workspaceId, meetingId: meeting.id, addedBy: actor.id },
    ordered,
    removed,
  );

  const added = documentIds.filter((id) => !currentIds.includes(id)).length;
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.papers_set',
    payload: { title: meeting.title, count: ordered.length, added, removed: removed.length },
  });
}

/** The paper on the meeting whose document the viewer may open, or a 404. */
export async function assertPaperShown(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  documentId: string,
  viewerId: string,
) {
  if (!isUuid(documentId)) throw paperNotFound();
  const [paper] = await db
    .select({ documentId: meetingPapers.documentId })
    .from(meetingPapers)
    .innerJoin(
      documents,
      and(eq(documents.id, meetingPapers.documentId), eq(documents.workspaceId, workspaceId)),
    )
    .where(
      and(
        eq(meetingPapers.workspaceId, workspaceId),
        eq(meetingPapers.meetingId, meetingId),
        eq(meetingPapers.documentId, documentId),
        documentVisibleTo(viewerId),
      ),
    );
  if (!paper) throw paperNotFound();
}

/**
 * Mark a paper as read by the viewer, for its words as they are now, or
 * take the mark back. Already as asked changes nothing; marking again a
 * paper whose words changed since keeps the new version.
 */
export async function markRead(
  db: Executor,
  paper: { workspaceId: string; meetingId: string; documentId: string; userId: string },
  read: boolean,
) {
  if (read) {
    const textHash = await currentVersion(db, paper.documentId);
    await db
      .insert(meetingPaperReads)
      .values({ ...paper, textHash })
      .onConflictDoUpdate({
        target: [
          meetingPaperReads.meetingId,
          meetingPaperReads.documentId,
          meetingPaperReads.userId,
        ],
        set: { textHash, readAt: sql`now()` },
        setWhere: sql`${meetingPaperReads}.text_hash is distinct from excluded.text_hash`,
      });
    return;
  }
  await db
    .delete(meetingPaperReads)
    .where(
      and(
        eq(meetingPaperReads.workspaceId, paper.workspaceId),
        eq(meetingPaperReads.meetingId, paper.meetingId),
        eq(meetingPaperReads.documentId, paper.documentId),
        eq(meetingPaperReads.userId, paper.userId),
      ),
    );
}
