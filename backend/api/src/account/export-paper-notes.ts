import { documents, type Executor, meetingPaperNotes, meetings, workspaces } from '@robis/database';
import { asc, eq, sql } from 'drizzle-orm';

/** More than any one person keeps (20 papers a meeting); a bound all the same. */
const ROWS_MAX = 5_000;

/**
 * Your own notes on meeting papers, in your copy: the workspace, the
 * meeting, the paper's title, what you wrote and when, and whether you
 * shared it with the others reading the paper. Kept here even for
 * a paper whose document you may no longer open, until you leave the
 * workspace. Nobody else's notes are in it, not even those shared with
 * you, and yours are in nobody else's copy or export.
 */
export async function paperNotesOf(db: Executor, userId: string) {
  return db
    .select({
      workspace: workspaces.name,
      meeting: meetings.title,
      meetingStartsAt: meetings.startsAt,
      paper: documents.title,
      note: meetingPaperNotes.body,
      updatedAt: meetingPaperNotes.updatedAt,
      shared: sql<boolean>`${meetingPaperNotes.sharedAt} is not null`,
    })
    .from(meetingPaperNotes)
    .innerJoin(workspaces, eq(workspaces.id, meetingPaperNotes.workspaceId))
    .innerJoin(meetings, eq(meetings.id, meetingPaperNotes.meetingId))
    .innerJoin(documents, eq(documents.id, meetingPaperNotes.documentId))
    .where(eq(meetingPaperNotes.userId, userId))
    .orderBy(asc(workspaces.name), asc(meetings.startsAt), asc(documents.title))
    .limit(ROWS_MAX);
}
