import {
  type Database,
  meetingAgendaItems,
  meetings,
  memberNow,
  notify,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  dayAfter,
  type NotificationChange,
  paperDueKey,
  readsClosedSession,
  remindsPaperDue,
  seatToday,
  waitsForPaper,
} from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, asc, eq, gt, gte, isNull, lte } from 'drizzle-orm';

/** The job that reminds each presenter whose item still waits, the day before the papers are due. */
export const PAPERS_DUE_JOB = 'meetings.papers_due';

/**
 * How often it looks: every quarter of an hour. Any pass during the day
 * before the deadline, in the meeting's zone, will do.
 */
export const PAPERS_DUE_INTERVAL_MS = 15 * 60_000;

/**
 * The items whose papers deadline falls within the days that may be
 * tomorrow somewhere (today to two days on, UTC), that have a presenter
 * and no document, of meetings neither called off nor started: each with
 * its presenter, a person (not an agent) in the workspace today with the
 * account not deleted, and their role there. Whether it is the day before
 * in the meeting's own zone is read after.
 */
function waitingItems(db: Database, now: Date) {
  const today = seatToday(now);
  return db
    .select({
      itemId: meetingAgendaItems.id,
      itemTitle: meetingAgendaItems.title,
      closed: meetingAgendaItems.closed,
      presenterId: users.id,
      role: workspaceMembers.role,
      meetingId: meetings.id,
      workspaceId: meetings.workspaceId,
      meetingTitle: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
      papersDueOn: meetings.papersDueOn,
    })
    .from(meetingAgendaItems)
    .innerJoin(
      meetings,
      and(
        eq(meetings.id, meetingAgendaItems.meetingId),
        eq(meetings.workspaceId, meetingAgendaItems.workspaceId),
      ),
    )
    .innerJoin(users, eq(users.id, meetingAgendaItems.presenterId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, meetings.workspaceId),
        eq(workspaceMembers.userId, users.id),
        memberNow(),
      ),
    )
    .where(
      and(
        isNull(meetingAgendaItems.documentId),
        gte(meetings.papersDueOn, today),
        lte(meetings.papersDueOn, dayAfter(dayAfter(today))),
        isNull(meetings.canceledAt),
        gt(meetings.lastStartsAt, now),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(meetingAgendaItems.id));
}

type Waiting = Awaited<ReturnType<typeof waitingItems>>[number];

/** Whether this item's presenter is to hear at `now`: the day before, still waiting, theirs to read. */
function remindsNow(row: Waiting, now: Date): boolean {
  if (row.papersDueOn === null || !remindsPaperDue(row.papersDueOn, row.timeZone, now)) {
    return false;
  }
  const readsClosed = readsClosedSession({ role: row.role, agent: false });
  const item = { presenterId: row.presenterId, hasDocument: false, closed: row.closed };
  return waitsForPaper({ ...row, canceled: false }, item, readsClosed, now);
}

/** Remind one presenter of one item, once for its deadline. */
async function remind(db: Database, row: Waiting & { papersDueOn: string }) {
  await notify(db, [
    {
      userId: row.presenterId,
      workspaceId: row.workspaceId,
      actorId: null,
      kind: 'meeting',
      entityType: 'meeting',
      entityId: row.meetingId,
      dedupeKey: paperDueKey(row.itemId, row.papersDueOn),
      payload: {
        meetingId: row.meetingId,
        itemId: row.itemId,
        title: row.meetingTitle,
        // A closed session item's title stays out of the inbox and the email.
        ...(row.closed ? {} : { body: row.itemTitle }),
        dueOn: row.papersDueOn,
        change: 'paper_due' satisfies NotificationChange,
      },
    },
  ]);
}

/**
 * The day before a meeting's papers are due, in the meeting's own time
 * zone, each presenter of an item still waiting for its paper hears it,
 * once for the item and that deadline (the dedupe key), however often the
 * sweep runs or the worker restarts. Nobody for an item with a document, a
 * meeting called off or started, a presenter who left the workspace, or a
 * closed session item its presenter may not read in full. Each person's
 * settings (meeting notices off means nothing), paused pushes, quiet hours
 * and a workspace's two-factor requirement are applied by `notify`, as for
 * every meeting notice. One item that fails is logged and the rest still go.
 */
export async function runPapersDueScan(db: Database, now: Date = new Date()) {
  const rows = await waitingItems(db, now);
  for (const row of rows) {
    const dueOn = row.papersDueOn;
    if (dueOn === null || !remindsNow(row, now)) continue;
    try {
      await remind(db, { ...row, papersDueOn: dueOn });
    } catch (error) {
      log.error('meetings.papers_due: one item failed; the rest go on', {
        err: error,
        itemId: row.itemId,
      });
    }
  }
}
