import {
  documents,
  documentVisibleTo,
  type Executor,
  meetingPaperNotes,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { SHARED_PAPER_NOTES_MAX } from '@robis/shared';
import { and, asc, desc, eq, isNotNull, lte, ne, sql } from 'drizzle-orm';

/**
 * Notes on a meeting's papers that their writers shared with the others
 * reading the same paper. A reader sees one only on a paper they may open
 * themselves, and only while its writer is still in the workspace and may
 * still open that paper too; never their own, which they read as theirs.
 * Agents read none (the route asks). Nothing here is in the workspace
 * export, the audit trail or a realtime event.
 */

export type SharedPaperNote = { userId: string; name: string; note: string; updatedAt: Date };

/** The writer of each note row, named with its table so the document checks ask it of that row. */
const writer = sql`${meetingPaperNotes}.user_id`;

/**
 * The notes others shared on the meeting's papers that the viewer may
 * read, by document, newest first, at most SHARED_PAPER_NOTES_MAX a paper.
 */
export async function sharedNotesFor(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewerId: string,
): Promise<Map<string, SharedPaperNote[]>> {
  const ranked = db
    .select({
      documentId: meetingPaperNotes.documentId,
      userId: meetingPaperNotes.userId,
      name: users.name,
      note: meetingPaperNotes.body,
      updatedAt: meetingPaperNotes.updatedAt,
      place: sql<number>`row_number() over (
        partition by ${meetingPaperNotes.documentId}
        order by ${meetingPaperNotes.updatedAt} desc, ${meetingPaperNotes.userId})`.as('place'),
    })
    .from(meetingPaperNotes)
    .innerJoin(
      documents,
      and(eq(documents.id, meetingPaperNotes.documentId), eq(documents.workspaceId, workspaceId)),
    )
    .innerJoin(users, eq(users.id, meetingPaperNotes.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, meetingPaperNotes.userId),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(meetingPaperNotes.workspaceId, workspaceId),
        eq(meetingPaperNotes.meetingId, meetingId),
        isNotNull(meetingPaperNotes.sharedAt),
        ne(meetingPaperNotes.userId, viewerId),
        documentVisibleTo(viewerId),
        documentVisibleTo(writer),
      ),
    )
    .as('ranked');
  const rows = await db
    .select({
      documentId: ranked.documentId,
      userId: ranked.userId,
      name: ranked.name,
      note: ranked.note,
      updatedAt: ranked.updatedAt,
    })
    .from(ranked)
    .where(lte(ranked.place, SHARED_PAPER_NOTES_MAX))
    .orderBy(asc(ranked.documentId), desc(ranked.updatedAt), asc(ranked.userId));

  const byPaper = new Map<string, SharedPaperNote[]>();
  for (const { documentId, ...note } of rows) {
    byPaper.set(documentId, [...(byPaper.get(documentId) ?? []), note]);
  }
  return byPaper;
}
