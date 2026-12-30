import {
  attendanceExpectations,
  type Executor,
  meetingPresence,
  meetings,
  users,
  workspaceMembers,
} from '@robis/database';
import { ATTENDANCE_MEETINGS_MAX, ATTENDANCE_ROSTER_MAX } from '@robis/shared';
import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { onRoster } from '../organization/roster.ts';

/**
 * The attendance record read for the API (organization mode): across a
 * range of days, the meetings where attendance was taken, and how many of
 * them each person on the roster was marked present at. Read only, from
 * `meeting_presence`; every query is held to the workspace.
 *
 * Every member reads every meeting here (`meeting:read` is everyone's and
 * there are no private meetings), so nothing is hidden from the count. A
 * meeting is in the range when its `startsAt` falls on one of its days in
 * UTC, both ends included. A repeating meeting counts once: presence is
 * kept per meeting, not per occurrence. A cancelled meeting where people
 * were marked present still counts, as it was held at least once.
 */

const DAY_MS = 86_400_000;

/** The range as two instants: midnight UTC at the start of `from`, and after the end of `to`. */
function boundsOf(from: string, to: string) {
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + DAY_MS);
  return { start, end };
}

/** The meetings starting in the range with anyone marked present, earliest first. */
async function meetingsTaken(db: Executor, workspaceId: string, from: string, to: string) {
  const { start, end } = boundsOf(from, to);
  return db
    .select({ id: meetings.id, title: meetings.title, startsAt: meetings.startsAt })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        gte(meetings.startsAt, start),
        lt(meetings.startsAt, end),
        // The meeting qualified as a table: in a one-table select a bare
        // column would bind to the subquery's own.
        sql`exists (select 1 from ${meetingPresence} p
          where p.workspace_id = ${workspaceId} and p.meeting_id = ${meetings}.id)`,
      ),
    )
    .orderBy(asc(meetings.startsAt), asc(meetings.id))
    .limit(ATTENDANCE_MEETINGS_MAX);
}

/**
 * Everyone on the roster today, by name, each with how many of
 * `meetingIds` they were marked present at; or, given a member, their line
 * alone (none when they are not on the roster).
 */
async function countsOf(
  db: Executor,
  workspaceId: string,
  meetingIds: readonly string[],
  memberId?: string,
) {
  const counted =
    meetingIds.length > 0
      ? and(
          eq(meetingPresence.workspaceId, workspaceId),
          eq(meetingPresence.userId, workspaceMembers.userId),
          inArray(meetingPresence.meetingId, [...meetingIds]),
        )
      : sql`false`;
  return db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      present: sql<number>`count(${meetingPresence.userId})::int`,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(meetingPresence, counted)
    .where(and(onRoster(workspaceId), memberId ? eq(workspaceMembers.userId, memberId) : undefined))
    .groupBy(users.id, users.name, users.username)
    .orderBy(asc(sql`lower(${users.name})`), asc(users.id))
    .limit(ATTENDANCE_ROSTER_MAX);
}

/** The workspace's attendance expectation, a whole percentage; null when none is set. */
export async function expectationOf(db: Executor, workspaceId: string): Promise<number | null> {
  const [row] = await db
    .select({ percent: attendanceExpectations.percent })
    .from(attendanceExpectations)
    .where(eq(attendanceExpectations.workspaceId, workspaceId));
  return row?.percent ?? null;
}

/**
 * The record for a range: the meetings with attendance taken, the reader's
 * own count, for an owner or admin (`mayKeep`) everyone's, and the
 * workspace's attendance expectation, which every reader reads.
 */
export async function attendanceRecord(
  db: Executor,
  workspaceId: string,
  reader: { userId: string; mayKeep: boolean },
  range: { from: string; to: string },
) {
  const taken = await meetingsTaken(db, workspaceId, range.from, range.to);
  const ids = taken.map((meeting) => meeting.id);
  const [people, [own], attended, expectation] = await Promise.all([
    reader.mayKeep ? countsOf(db, workspaceId, ids) : [],
    countsOf(db, workspaceId, ids, reader.userId),
    presentAt(db, workspaceId, ids, reader.userId),
    expectationOf(db, workspaceId),
  ]);
  return {
    meetings: taken,
    people,
    mine: own ? { present: own.present, meetingIds: ids.filter((id) => attended.has(id)) } : null,
    mayKeep: reader.mayKeep,
    expectation,
  };
}

/** Which of `meetingIds` the member was marked present at. */
async function presentAt(
  db: Executor,
  workspaceId: string,
  meetingIds: readonly string[],
  memberId: string,
): Promise<Set<string>> {
  if (meetingIds.length === 0) return new Set();
  const rows = await db
    .select({ meetingId: meetingPresence.meetingId })
    .from(meetingPresence)
    .where(
      and(
        eq(meetingPresence.workspaceId, workspaceId),
        eq(meetingPresence.userId, memberId),
        inArray(meetingPresence.meetingId, [...meetingIds]),
      ),
    );
  return new Set(rows.map((row) => row.meetingId));
}
