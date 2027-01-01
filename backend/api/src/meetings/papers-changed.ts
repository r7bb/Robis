import type { AuthenticatedUser } from '@robis/auth';
import { type Database, documents, documentVisibleTo, meetingPapers } from '@robis/database';
import { meetingsChanged, meetingsToCheck } from '@robis/shared';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { currentVersions } from '../document-confirmations/store.ts';
import { changedSinceSent } from './paper-read-state.ts';
import { sendableAhead } from './papers-to-send.ts';

/**
 * Changed papers on Your day, the organiser's side of telling people a
 * sent paper changed: each meeting in the week ahead, in every workspace
 * someone is in today, whose papers they may send (as sending itself
 * decides) and were sent, that stands and has not started, and that has a
 * paper they may open whose words changed since it was sent, or since the
 * people asked were last told it changed. Counts only, so no paper is
 * named. Only the soonest meetings with a sent paper the reader may open
 * are checked (PAPERS_CHANGED_CHECKED), and only their sent papers'
 * words are read, each document once.
 */

type SentPaper = { meetingId: string; documentId: string; sentTextHash: string };

/** The papers on these meetings the reader may open whose words were kept when sent. */
async function sentPapers(
  db: Database,
  meetingIds: readonly string[],
  readerId: string,
): Promise<SentPaper[]> {
  const rows = await db
    .select({
      meetingId: meetingPapers.meetingId,
      documentId: meetingPapers.documentId,
      sentTextHash: meetingPapers.sentTextHash,
    })
    .from(meetingPapers)
    .innerJoin(
      documents,
      and(
        eq(documents.id, meetingPapers.documentId),
        eq(documents.workspaceId, meetingPapers.workspaceId),
      ),
    )
    .where(
      and(
        inArray(meetingPapers.meetingId, [...meetingIds]),
        isNotNull(meetingPapers.sentTextHash),
        documentVisibleTo(readerId),
      ),
    );
  return rows.flatMap((row) =>
    row.sentTextHash === null ? [] : [{ ...row, sentTextHash: row.sentTextHash }],
  );
}

/**
 * How many of these papers changed since sent, by meeting, reading each
 * document's words once. The papers must come from `sentPapers`, already
 * narrowed to those the reader may open: the words are read by id alone.
 */
async function changedByMeeting(db: Database, papers: readonly SentPaper[]) {
  const versions = await currentVersions(db, [...new Set(papers.map((paper) => paper.documentId))]);
  const changed = new Map<string, number>();
  for (const paper of papers) {
    if (!changedSinceSent(paper.sentTextHash, versions.get(paper.documentId))) continue;
    changed.set(paper.meetingId, (changed.get(paper.meetingId) ?? 0) + 1);
  }
  return changed;
}

/** Your day's changed papers at `now`, for a person (an agent has none: the route answers that). */
export async function myPapersChanged(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
) {
  const coming = (await sendableAhead(db, user, now, { sent: true })).map(({ meeting, next }) => ({
    workspaceId: meeting.workspaceId,
    workspaceName: meeting.workspaceName,
    meetingId: meeting.meetingId,
    meetingTitle: meeting.meetingTitle,
    startsAt: next,
  }));
  if (coming.length === 0) return [];
  const papers = await sentPapers(
    db,
    coming.map((meeting) => meeting.meetingId),
    user.id,
  );
  // Capped before any words are read, so Your day stays cheap however many were sent.
  const checked = meetingsToCheck(coming, new Set(papers.map((paper) => paper.meetingId)));
  const ids = new Set(checked.map((meeting) => meeting.meetingId));
  const toHash = papers.filter((paper) => ids.has(paper.meetingId));
  if (toHash.length === 0) return [];
  return meetingsChanged(checked, await changedByMeeting(db, toHash));
}
