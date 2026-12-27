import {
  checkinRounds,
  type Database,
  notify,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { type CheckinSchedule, dueRound } from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, eq, gt, isNotNull, isNull, lte, ne } from 'drizzle-orm';

/** The job that opens and closes team check in rounds. */
export const CHECKIN_ROUNDS_JOB = 'checkins.rounds';

type Scheduled = { id: string } & CheckinSchedule;

/**
 * Close every round past its end: from then it takes no answers (the
 * route checks the end as well, so a late pass changes nothing anyone
 * sees) and its results may be read.
 */
async function closeEnded(db: Database, now: Date): Promise<number> {
  const closed = await db
    .update(checkinRounds)
    .set({ closedAt: now })
    .where(and(isNull(checkinRounds.closedAt), lte(checkinRounds.closesAt, now)))
    .returning({ id: checkinRounds.id });
  return closed.length;
}

/** The workspaces with check ins on, and their schedules. Never a demo workspace's. */
async function scheduled(db: Database): Promise<Scheduled[]> {
  const rows = await db
    .select({
      id: workspaces.id,
      everyWeeks: workspaces.checkinEveryWeeks,
      weekday: workspaces.checkinWeekday,
      timeZone: workspaces.checkinTimeZone,
      since: workspaces.checkinSince,
    })
    .from(workspaces)
    .where(
      and(
        isNotNull(workspaces.checkinEveryWeeks),
        isNotNull(workspaces.checkinSince),
        eq(workspaces.demo, false),
      ),
    );
  return rows.flatMap((row) =>
    row.everyWeeks !== null && row.since !== null
      ? [{ ...row, everyWeeks: row.everyWeeks, since: row.since }]
      : [],
  );
}

/** Tell each person in the team, once for this round, that it is open. */
async function tellTeam(
  db: Database,
  workspaceId: string,
  round: { id: string; opensOn: string; closesAt: Date },
) {
  const team = await db
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        ne(workspaceMembers.role, 'GUEST'),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    );
  await notify(
    db,
    team.map(({ userId }) => ({
      userId,
      workspaceId,
      actorId: null,
      kind: 'checkin_open',
      entityType: 'checkin_round',
      entityId: round.id,
      dedupeKey: `checkin_open:${round.id}`,
      payload: {
        roundId: round.id,
        opensOn: round.opensOn,
        closesAt: round.closesAt.toISOString(),
      },
    })),
  );
}

/**
 * Open this workspace's round if one is due now and none is open: a
 * schedule changed mid-round waits for the open one to end. The day is
 * unique per workspace, so two passes at once make one round, and only
 * the pass that made it tells the team.
 */
async function openDue(db: Database, workspace: Scheduled, now: Date) {
  const due = dueRound(workspace, now);
  if (!due) return;
  const [open] = await db
    .select({ id: checkinRounds.id })
    .from(checkinRounds)
    .where(
      and(
        eq(checkinRounds.workspaceId, workspace.id),
        isNull(checkinRounds.closedAt),
        gt(checkinRounds.closesAt, now),
      ),
    )
    .limit(1);
  if (open) return;
  const [made] = await db
    .insert(checkinRounds)
    .values({ workspaceId: workspace.id, ...due })
    .onConflictDoNothing()
    .returning({
      id: checkinRounds.id,
      opensOn: checkinRounds.opensOn,
      closesAt: checkinRounds.closesAt,
    });
  if (made) await tellTeam(db, workspace.id, made);
}

/**
 * Each pass closes the rounds that have ended, then opens the round each
 * workspace with check ins on has due, from nine in the morning on its
 * own clock. One workspace that fails is logged and the rest still go.
 */
export async function runCheckinRounds(db: Database, now: Date = new Date()) {
  await closeEnded(db, now);
  for (const workspace of await scheduled(db)) {
    try {
      await openDue(db, workspace, now);
    } catch (error) {
      log.error('checkins.rounds: one workspace failed; the rest go on', {
        err: error,
        workspaceId: workspace.id,
      });
    }
  }
}
