import type { AuthenticatedUser } from '@robis/auth';
import {
  type Database,
  meetingAgendaItems,
  meetings,
  memberNow,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { listsPaperDue, paperLate, readsClosedSession, waitsForPaper } from '@robis/shared';
import { and, asc, eq, gt, isNotNull, isNull } from 'drizzle-orm';

/**
 * Papers to hand in on Your day: the agenda items someone presents that
 * still wait for their paper, from a week before their meeting's papers
 * deadline on, in every workspace they are in today (two-factor where it
 * is required). An item waits while it has no document and its meeting is
 * neither called off nor started; a closed session item only for someone
 * who may read it in full. Linking a document takes it off.
 */

/** The most items Your day lists. */
const MY_PAPERS_DUE_SHOWN = 20;

/** The items this person presents that may wait for a paper, before the rule is read. */
function presentedItems(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
) {
  return (
    db
      .select({
        itemId: meetingAgendaItems.id,
        itemTitle: meetingAgendaItems.title,
        closed: meetingAgendaItems.closed,
        meetingId: meetings.id,
        meetingTitle: meetings.title,
        startsAt: meetings.startsAt,
        durationMinutes: meetings.durationMinutes,
        timeZone: meetings.timeZone,
        repeatCount: meetings.repeatCount,
        papersDueOn: meetings.papersDueOn,
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        role: workspaceMembers.role,
      })
      .from(meetingAgendaItems)
      .innerJoin(
        meetings,
        and(
          eq(meetings.id, meetingAgendaItems.meetingId),
          eq(meetings.workspaceId, meetingAgendaItems.workspaceId),
        ),
      )
      .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
      // Still a member: an item in a workspace left is not theirs to bring.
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
          eq(meetingAgendaItems.presenterId, user.id),
          isNull(meetingAgendaItems.documentId),
          isNotNull(meetings.papersDueOn),
          isNull(meetings.canceledAt),
          // Not started: for a weekly meeting, its last week has not.
          gt(meetings.lastStartsAt, now),
          user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        ),
      )
      .orderBy(asc(meetings.papersDueOn), asc(meetings.startsAt), asc(meetingAgendaItems.position))
  );
}

/** Your day's papers to hand in at `now`, for a person (an agent has none: the route answers that). */
export async function myPapersDue(
  db: Database,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  now: Date,
) {
  const rows = await presentedItems(db, user, now);
  return rows
    .flatMap((row) => {
      const dueOn = row.papersDueOn;
      if (dueOn === null || !listsPaperDue(dueOn, row.timeZone, now)) return [];
      const readsClosed = readsClosedSession({ role: row.role, agent: false });
      const item = { presenterId: user.id, hasDocument: false, closed: row.closed };
      if (!waitsForPaper({ ...row, canceled: false }, item, readsClosed, now)) return [];
      return [
        {
          workspaceId: row.workspaceId,
          workspaceName: row.workspaceName,
          meetingId: row.meetingId,
          meetingTitle: row.meetingTitle,
          itemId: row.itemId,
          itemTitle: row.itemTitle,
          dueOn,
          late: paperLate(dueOn, row.timeZone, now),
        },
      ];
    })
    .slice(0, MY_PAPERS_DUE_SHOWN);
}
