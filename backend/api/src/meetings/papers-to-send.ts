import type { AuthenticatedUser } from '@robis/auth';
import {
  type Database,
  documents,
  documentVisibleTo,
  meetingAgendaItems,
  meetingPapers,
  meetings,
  memberNow,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  can,
  hasPapersToSend,
  PAPERS_TO_SEND_AHEAD_DAYS,
  paperLate,
  papersToSendStart,
  ROLES,
  type Role,
  readsClosedSession,
  waitsForPaper,
} from '@robis/shared';
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { canManageMeeting } from '../routes/meetings.ts';

/**
 * Papers to send on Your day, the organiser's side of a meeting's papers:
 * each meeting in the week ahead, in every workspace someone is in today
 * (two-factor where it is required), whose papers they may send (its
 * organiser, or an admin, as sending itself decides) and have not, that
 * stands, has not started (for a weekly meeting, its last week) and has
 * something to chase or send: a paper on it, or an agenda item still
 * waiting for its paper. Counts only, so no paper or item is named: papers
 * count only where the reader may open them, and a closed session item
 * waits only for a reader who may read it in full.
 */

/** The most meetings Your day lists. */
const MY_PAPERS_TO_SEND_SHOWN = 10;

/** Generous: the meetings one person may send papers for in a week. */
const ROWS_READ = 200;

const DAY_MS = 24 * 60 * 60_000;

/** The roles that may manage a meeting they do not organise. */
const MANAGE_ANY_ROLES = ROLES.filter((role) => can(role, 'meeting:manage_any'));

type Candidate = {
  meetingId: string;
  meetingTitle: string;
  organizerId: string | null;
  startsAt: Date;
  durationMinutes: number;
  timeZone: string;
  repeatCount: number | null;
  papersDueOn: string | null;
  workspaceId: string;
  workspaceName: string;
  role: Role;
};

/**
 * Meetings coming up and standing, their papers sent or not as asked, that
 * this person organises or may manage as an admin.
 */
function candidates(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
  sent: boolean,
): Promise<Candidate[]> {
  const until = new Date(now.getTime() + PAPERS_TO_SEND_AHEAD_DAYS * DAY_MS);
  return (
    db
      .select({
        meetingId: meetings.id,
        meetingTitle: meetings.title,
        organizerId: meetings.organizerId,
        startsAt: meetings.startsAt,
        durationMinutes: meetings.durationMinutes,
        timeZone: meetings.timeZone,
        repeatCount: meetings.repeatCount,
        papersDueOn: meetings.papersDueOn,
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        role: workspaceMembers.role,
      })
      .from(meetings)
      .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
      // Still a member: a workspace left is no longer theirs to send for.
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, meetings.workspaceId),
          eq(workspaceMembers.userId, user.id),
          memberNow(),
        ),
      )
      .where(
        and(
          isNull(meetings.canceledAt),
          sent ? isNotNull(meetings.papersSentAt) : isNull(meetings.papersSentAt),
          // Not started: for a weekly meeting, its last week has not.
          gt(meetings.lastStartsAt, now),
          lt(meetings.startsAt, until),
          or(eq(meetings.organizerId, user.id), inArray(workspaceMembers.role, MANAGE_ANY_ROLES)),
          user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        ),
      )
      .orderBy(asc(meetings.startsAt), asc(meetings.id))
      .limit(ROWS_READ)
  );
}

/** How many papers on each meeting the reader may open. */
async function papersCounted(db: Database, meetingIds: readonly string[], readerId: string) {
  const rows = await db
    .select({ meetingId: meetingPapers.meetingId, n: count() })
    .from(meetingPapers)
    .innerJoin(
      documents,
      and(
        eq(documents.id, meetingPapers.documentId),
        eq(documents.workspaceId, meetingPapers.workspaceId),
      ),
    )
    .where(and(inArray(meetingPapers.meetingId, [...meetingIds]), documentVisibleTo(readerId)))
    .groupBy(meetingPapers.meetingId);
  return new Map(rows.map((row) => [row.meetingId, row.n]));
}

/** The items on these meetings that someone presents and that have no document yet. */
function itemsWithoutPaper(db: Database, meetingIds: readonly string[]) {
  return db
    .select({
      meetingId: meetingAgendaItems.meetingId,
      presenterId: meetingAgendaItems.presenterId,
      closed: meetingAgendaItems.closed,
    })
    .from(meetingAgendaItems)
    .where(
      and(
        inArray(meetingAgendaItems.meetingId, [...meetingIds]),
        isNotNull(meetingAgendaItems.presenterId),
        isNull(meetingAgendaItems.documentId),
      ),
    );
}

type Item = Awaited<ReturnType<typeof itemsWithoutPaper>>[number];

/** How many of a meeting's items wait for their paper, as this reader may know, and how many are late. */
function waitingOn(meeting: Candidate, items: readonly Item[], now: Date) {
  const readsClosed = readsClosedSession({ role: meeting.role, agent: false });
  const shape = { ...meeting, canceled: false };
  const waiting = items.filter(
    (item) =>
      item.meetingId === meeting.meetingId &&
      waitsForPaper(shape, { ...item, hasDocument: false }, readsClosed, now),
  ).length;
  const dueOn = meeting.papersDueOn;
  const late = waiting > 0 && dueOn !== null && paperLate(dueOn, meeting.timeZone, now);
  return { waiting, late: late ? waiting : 0 };
}

/**
 * The meetings in the week ahead whose papers this person may send, their
 * papers sent or not as asked, each with its next start: for a weekly
 * meeting, its next week. Also what Your day's changed papers start from.
 */
export async function sendableAhead(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
  { sent }: { sent: boolean },
) {
  return (await candidates(db, user, now, sent)).flatMap((meeting) => {
    // The rule sending itself applies, so nothing is offered that Send would refuse.
    if (!canManageMeeting(meeting, user.id, meeting.role)) return [];
    // Whether they were sent is asked above, so the start is read as if not.
    const next = papersToSendStart({ ...meeting, canceled: false, papersSentAt: null }, now);
    return next ? [{ meeting, next }] : [];
  });
}

/** Your day's papers to send at `now`, for a person (an agent has none: the route answers that). */
export async function myPapersToSend(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
) {
  const coming = await sendableAhead(db, user, now, { sent: false });
  if (coming.length === 0) return [];
  const ids = coming.map(({ meeting }) => meeting.meetingId);
  const [papers, items] = await Promise.all([
    papersCounted(db, ids, user.id),
    itemsWithoutPaper(db, ids),
  ]);
  return coming
    .map(({ meeting, next }) => ({
      workspaceId: meeting.workspaceId,
      workspaceName: meeting.workspaceName,
      meetingId: meeting.meetingId,
      meetingTitle: meeting.meetingTitle,
      startsAt: next,
      papers: papers.get(meeting.meetingId) ?? 0,
      ...waitingOn(meeting, items, now),
      papersDueOn: meeting.papersDueOn,
    }))
    .filter(hasPapersToSend)
    .sort(
      (a, b) =>
        a.startsAt.getTime() - b.startsAt.getTime() || a.meetingId.localeCompare(b.meetingId),
    )
    .slice(0, MY_PAPERS_TO_SEND_SHOWN);
}
