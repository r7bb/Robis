import { committees, type Executor, meetings } from '@robis/database';
import { can, isUuid, type Role } from '@robis/shared';
import { and, count, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { seatsOfferedIn } from '../organization/store.ts';
import { GRACE_MINUTES, nextStartSql, withNext } from './schedule.ts';

/**
 * Meetings that belong to a board committee (organization mode). A
 * meeting names at most one committee, of its own workspace: the API
 * refuses another workspace's with a 400 and the database refuses it
 * too (the twin key of migration 0273). Each committee on the register
 * shows its next meeting and how many it has held, read as the meetings
 * list reads them: every query held to the workspace, called-off
 * meetings left out.
 */

/**
 * Whether this role reads which committee a meeting belongs to: those who
 * may read the register (members and up), never guests or agents, so a
 * meeting card tells a guest nothing the register keeps from them.
 */
export const committeesShownTo = (role: Role) => can(role, 'reimbursement:file');

const badCommittee = () =>
  ApiError.badRequest('Choose a committee of this workspace', 'bad_committee');

/**
 * A committee of this workspace, chosen by someone who may read the
 * register while organization mode is on, or a 400; nothing to check for
 * none, so anyone who may edit the meeting can still clear it. The
 * committee's row is held until the caller's transaction ends, so one
 * removed at that moment never leaves a meeting pointing at nothing.
 */
export async function committeeCheck(
  db: Executor,
  workspaceId: string,
  committeeId: string | null | undefined,
  role: Role,
): Promise<void> {
  if (!committeeId) return;
  if (!isUuid(committeeId) || !committeesShownTo(role)) throw badCommittee();
  if (!(await seatsOfferedIn(db, workspaceId))) throw badCommittee();
  const [found] = await db
    .select({ id: committees.id })
    .from(committees)
    .where(and(eq(committees.id, committeeId), eq(committees.workspaceId, workspaceId)))
    .for('share');
  if (!found) throw badCommittee();
}

export type CommitteeMeetings = {
  nextMeeting: { id: string; title: string; startsAt: Date } | null;
  heldCount: number;
};

const NONE: CommitteeMeetings = { nextMeeting: null, heldCount: 0 };

/** Each committee's soonest meeting still to come (or under way), at its next start. */
async function nextMeetings(
  db: Executor,
  workspaceId: string,
  committeeIds: readonly string[],
  now: Date,
) {
  // The upcoming list's cutoff: a meeting begun a little while ago is still on.
  const cutoff = new Date(now.getTime() - GRACE_MINUTES * 60_000);
  const rows = await db
    .selectDistinctOn([meetings.committeeId], {
      committeeId: meetings.committeeId,
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
    })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        inArray(meetings.committeeId, [...committeeIds]),
        isNull(meetings.canceledAt),
        gte(meetings.lastStartsAt, cutoff),
      ),
    )
    .orderBy(meetings.committeeId, nextStartSql(cutoff), meetings.id);
  return new Map(
    rows.map((row) => {
      const timed = withNext(row, cutoff);
      return [row.committeeId!, { id: row.id, title: row.title, startsAt: timed.nextStartsAt }];
    }),
  );
}

/** How many of each committee's meetings have begun, a weekly one counted once. */
async function heldCounts(
  db: Executor,
  workspaceId: string,
  committeeIds: readonly string[],
  now: Date,
) {
  const rows = await db
    .select({ committeeId: meetings.committeeId, held: count() })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        inArray(meetings.committeeId, [...committeeIds]),
        isNull(meetings.canceledAt),
        lte(meetings.startsAt, now),
      ),
    )
    .groupBy(meetings.committeeId);
  return new Map(rows.map((row) => [row.committeeId!, Number(row.held)]));
}

/**
 * Each committee's next meeting and how many it has held, by committee.
 * A reader who may not read meetings learns of none.
 */
export async function meetingsOfCommittees(
  db: Executor,
  workspaceId: string,
  committeeIds: readonly string[],
  ctx: { seesMeetings: boolean; now: Date },
): Promise<(committeeId: string) => CommitteeMeetings> {
  if (!ctx.seesMeetings || committeeIds.length === 0) return () => NONE;
  const [next, held] = await Promise.all([
    nextMeetings(db, workspaceId, committeeIds, ctx.now),
    heldCounts(db, workspaceId, committeeIds, ctx.now),
  ]);
  return (committeeId) => ({
    nextMeeting: next.get(committeeId) ?? null,
    heldCount: held.get(committeeId) ?? 0,
  });
}
