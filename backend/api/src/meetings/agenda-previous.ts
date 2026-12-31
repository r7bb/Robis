import {
  type Executor,
  meetingAgendaItems,
  meetings,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { and, asc, desc, eq, inArray, lt, ne, sql } from 'drizzle-orm';
import { seatsOfferedIn } from '../organization/store.ts';
import type { PaperMeeting } from './papers.ts';

/**
 * The agenda of the meeting before, to start a new one from: the items of
 * the latest earlier meeting in the workspace that has any, one of the
 * same title first (a weekly repeat is one meeting, so the one before it
 * is usually the last meeting of that name). Every meeting of a workspace
 * is read by everyone in it, so any of them may be the source. Documents
 * stay behind, as each meeting has its own papers, and so does a
 * presenter who is no longer in the workspace, whom a save would refuse.
 * A closed session item stays closed while organization mode is on; off,
 * it comes as an open item, as a save would refuse a new closed one.
 * Whoever may not read closed items copies none of them; today only
 * members and up set an agenda, so this guards a future role.
 */

/**
 * Where to look for the meeting before `meetingId`: the workspace's other
 * meetings that start earlier, in the order to take them, one of the same
 * title first and then the latest. Null when the meeting is not here.
 */
export async function earlierMeetings(db: Executor, workspaceId: string, meetingId: string) {
  const [current] = await db
    .select({ title: meetings.title, startsAt: meetings.startsAt })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!current) return null;
  const sameTitle = sql<boolean>`lower(btrim(${meetings.title})) = lower(btrim(${current.title}))`;
  return {
    where: and(
      eq(meetings.workspaceId, workspaceId),
      ne(meetings.id, meetingId),
      lt(meetings.startsAt, current.startsAt),
    ),
    order: [desc(sameTitle), desc(meetings.startsAt)],
  };
}

/** The latest earlier meeting with agenda items, one of the same title first; null for none. */
async function sourceMeeting(db: Executor, workspaceId: string, meetingId: string) {
  const earlier = await earlierMeetings(db, workspaceId, meetingId);
  if (!earlier) return null;
  const [source] = await db
    .select({ meetingId: meetings.id, title: meetings.title, startsAt: meetings.startsAt })
    .from(meetings)
    .where(
      and(
        earlier.where,
        // Uncorrelated, as a one-table subquery names its columns bare.
        inArray(
          meetings.id,
          db
            .select({ id: meetingAgendaItems.meetingId })
            .from(meetingAgendaItems)
            .where(eq(meetingAgendaItems.workspaceId, workspaceId)),
        ),
      ),
    )
    .orderBy(...earlier.order)
    .limit(1);
  return source ?? null;
}

/** The source meeting's items in order, each presenter only while still in the workspace. */
async function copiedItems(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  readsClosed: boolean,
) {
  const [rows, organizationMode] = await Promise.all([
    itemsOf(db, workspaceId, meetingId),
    seatsOfferedIn(db, workspaceId),
  ]);
  return rows
    .filter((row) => readsClosed || !row.closed)
    .map(({ presenterId, presenterName, closed, ...item }) => ({
      ...item,
      closed: closed && organizationMode,
      presenter:
        presenterId && presenterName !== null ? { id: presenterId, name: presenterName } : null,
    }));
}

/** The source meeting's item rows in order. */
function itemsOf(db: Executor, workspaceId: string, meetingId: string) {
  return db
    .select({
      title: meetingAgendaItems.title,
      purpose: meetingAgendaItems.purpose,
      minutes: meetingAgendaItems.minutes,
      presenterId: workspaceMembers.userId,
      presenterName: users.name,
      notes: meetingAgendaItems.notes,
      consent: meetingAgendaItems.consent,
      closed: meetingAgendaItems.closed,
    })
    .from(meetingAgendaItems)
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, meetingAgendaItems.presenterId),
        memberNow(),
      ),
    )
    .leftJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meetingId),
      ),
    )
    .orderBy(asc(meetingAgendaItems.position));
}

/** The agenda to copy into `meeting`'s, and the meeting it comes from. */
export async function previousAgenda(
  db: Executor,
  workspaceId: string,
  meeting: PaperMeeting,
  readsClosed: boolean,
) {
  const source = await sourceMeeting(db, workspaceId, meeting.id);
  if (!source) return { from: null, items: [] };
  return {
    from: {
      meetingId: source.meetingId,
      title: source.title,
      startsAt: source.startsAt.toISOString(),
    },
    items: await copiedItems(db, workspaceId, source.meetingId, readsClosed),
  };
}
