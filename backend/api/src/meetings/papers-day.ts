import type { AuthenticatedUser } from '@robis/auth';
import {
  type Database,
  documents,
  documentVisibleTo,
  meetingPaperReads,
  meetingPapers,
} from '@robis/database';
import { MY_PAPERS_AHEAD_DAYS } from '@robis/shared';
import { and, asc, eq, exists, inArray, sql } from 'drizzle-orm';
import { myOccurrences, type Occurrence } from './mine.ts';

/**
 * Papers to read on Your day: the meetings someone is asked to in the next
 * week that carry papers they may open and have not marked as read. The
 * meetings are theirs as `myOccurrences` decides (asked to it, still in its
 * workspace, two-factor where it is required, not called off), less any
 * they have declined. A paper's read mark is kept per meeting, not per
 * week, so a weekly meeting is listed once, at its next start, and a paper
 * read for it once stays read.
 */

/** The most meetings Your day lists. */
const MY_PAPERS_SHOWN = 10;

const DAY_MS = 24 * 60 * 60_000;

/** A meeting's next start, as Your day lists it. */
export type NextMeeting = Pick<
  Occurrence,
  'id' | 'title' | 'startsAt' | 'workspaceId' | 'workspaceName' | 'myResponse'
>;

/** A paper on one of those meetings that the reader may open, in its meeting's order. */
export type PaperRow = { meetingId: string; documentId: string; title: string; readByMe: boolean };

/**
 * Each meeting once, at its first start from `now` on, soonest first,
 * leaving out those the person has declined. An occurrence already under
 * way is past its start, and so gives way to the next one.
 */
export function nextMeetings(occurrences: readonly NextMeeting[], now: Date): NextMeeting[] {
  const seen = new Set<string>();
  return [...occurrences]
    .filter((one) => one.myResponse !== 'no' && one.startsAt.getTime() >= now.getTime())
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id))
    .filter((one) => {
      if (seen.has(one.id)) return false;
      seen.add(one.id);
      return true;
    });
}

/**
 * The meetings, in the order given, with the papers still to read on each;
 * a meeting whose papers are all read, or that has none the reader may
 * open, is left out. At most `limit`.
 */
export function papersToRead(
  upcoming: readonly NextMeeting[],
  papers: readonly PaperRow[],
  limit: number,
) {
  return upcoming
    .flatMap((meeting) => {
      const visible = papers.filter((paper) => paper.meetingId === meeting.id);
      const unread = visible
        .filter((paper) => !paper.readByMe)
        .map(({ documentId, title }) => ({ documentId, title }));
      if (unread.length === 0) return [];
      return [
        {
          meetingId: meeting.id,
          workspaceId: meeting.workspaceId,
          workspaceName: meeting.workspaceName,
          title: meeting.title,
          startsAt: meeting.startsAt,
          unread,
          total: visible.length,
        },
      ];
    })
    .slice(0, limit);
}

/** The papers on these meetings that the reader may open, each with whether they have read it. */
async function papersFor(db: Database, meetingIds: readonly string[], readerId: string) {
  if (meetingIds.length === 0) return [];
  const readByMe = exists(
    db
      .select({ one: sql`1` })
      .from(meetingPaperReads)
      .where(
        and(
          eq(meetingPaperReads.meetingId, meetingPapers.meetingId),
          eq(meetingPaperReads.documentId, meetingPapers.documentId),
          eq(meetingPaperReads.userId, readerId),
        ),
      ),
  );
  return db
    .select({
      meetingId: meetingPapers.meetingId,
      documentId: meetingPapers.documentId,
      title: documents.title,
      readByMe: sql<boolean>`${readByMe}`,
    })
    .from(meetingPapers)
    .innerJoin(
      documents,
      and(
        eq(documents.id, meetingPapers.documentId),
        eq(documents.workspaceId, meetingPapers.workspaceId),
      ),
    )
    .where(and(inArray(meetingPapers.meetingId, [...meetingIds]), documentVisibleTo(readerId)))
    .orderBy(asc(meetingPapers.meetingId), asc(meetingPapers.position));
}

/** Your day's papers to read, for a person (an agent has none: the route answers that). */
export async function myPapersToRead(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
) {
  const occurrences = await myOccurrences(db, user, {
    from: now,
    to: new Date(now.getTime() + MY_PAPERS_AHEAD_DAYS * DAY_MS),
    includeCanceled: false,
  });
  const upcoming = nextMeetings(occurrences, now);
  const papers = await papersFor(
    db,
    upcoming.map((meeting) => meeting.id),
    user.id,
  );
  return papersToRead(upcoming, papers, MY_PAPERS_SHOWN);
}
