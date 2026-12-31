import {
  type Database,
  memberNow,
  notify,
  resolutionSeats,
  resolutions,
  seats,
  seatTerms,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  can,
  type NotificationChange,
  RESOLUTION_REMIND_BEFORE_MS,
  ROLES,
  remindsBeforeClosing,
  resolutionClosingKey,
  resolutionExcerpt,
  seatToday,
} from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, asc, eq, gt, gte, inArray, isNull, lte, ne, or } from 'drizzle-orm';

/** The job that reminds a seat that has not answered, a day before a resolution closes. */
export const RESOLUTION_CLOSING_JOB = 'resolutions.closing';

/**
 * How often it looks: every quarter of an hour, so a reminder comes at
 * most that long after the day before closing begins.
 */
export const RESOLUTION_CLOSING_INTERVAL_MS = 15 * 60_000;

/** The roles that answer for a seat, as Your day and the answer route read them. */
const ANSWERING_ROLES = ROLES.filter((role) => can(role, 'motion:take_part'));

/**
 * Each person waiting to answer an open resolution closing within the day,
 * in a workspace in organization mode: whoever holds today a seat fixed on
 * it that has neither answered nor declared an interest (one declared by
 * an earlier holder leaves the seat to answer, as on Your day). A member
 * now who may answer, a person and not an agent, account not deleted. A
 * workspace requiring two-factor is left to `notify`, as for every notice.
 */
function waitingHolders(db: Database, now: Date) {
  const today = seatToday(now);
  return db
    .select({
      id: resolutions.id,
      workspaceId: resolutions.workspaceId,
      text: resolutions.text,
      createdAt: resolutions.createdAt,
      closesAt: resolutions.closesAt,
      userId: users.id,
    })
    .from(resolutionSeats)
    .innerJoin(resolutions, eq(resolutions.id, resolutionSeats.resolutionId))
    .innerJoin(workspaces, eq(workspaces.id, resolutions.workspaceId))
    .innerJoin(seats, eq(seats.id, resolutionSeats.seatId))
    .innerJoin(
      seatTerms,
      and(
        eq(seatTerms.seatId, resolutionSeats.seatId),
        eq(seatTerms.workspaceId, resolutionSeats.workspaceId),
        lte(seatTerms.startsOn, today),
        gte(seatTerms.endsOn, today),
      ),
    )
    .innerJoin(users, eq(users.id, seatTerms.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, resolutions.workspaceId),
        eq(workspaceMembers.userId, seatTerms.userId),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(resolutions.state, 'open'),
        gt(resolutions.closesAt, now),
        lte(resolutions.closesAt, new Date(now.getTime() + RESOLUTION_REMIND_BEFORE_MS)),
        eq(workspaces.organizationMode, true),
        isNull(seats.archivedAt),
        inArray(workspaceMembers.role, ANSWERING_ROLES),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
        isNull(resolutionSeats.answer),
        or(
          eq(resolutionSeats.declared, false),
          isNull(resolutionSeats.answeredBy),
          ne(resolutionSeats.answeredBy, seatTerms.userId),
        ),
      ),
    )
    .orderBy(asc(resolutions.id));
}

type Waiting = Awaited<ReturnType<typeof waitingHolders>>[number];

/** Remind each person waiting on one resolution, once: holding two of its seats is one notice. */
async function remind(db: Database, rows: readonly Waiting[]) {
  const [row] = rows;
  if (!row) return;
  const people = [...new Set(rows.map((one) => one.userId))];
  await notify(
    db,
    people.map((userId) => ({
      userId,
      workspaceId: row.workspaceId,
      actorId: null,
      kind: 'meeting',
      entityType: 'resolution',
      entityId: row.id,
      dedupeKey: resolutionClosingKey(row.id),
      payload: {
        resolutionId: row.id,
        title: resolutionExcerpt(row.text),
        change: 'resolution_closing' satisfies NotificationChange,
      },
    })),
  );
}

/**
 * A day before a written resolution closes, each holder of one of its
 * seats who has not answered hears it is closing, once (the dedupe key),
 * however often the sweep runs or the worker restarts. One opened a day or
 * less before it closes is not reminded, and one past its closing time is
 * left to lapse when next read. Each person's settings (meeting notices
 * off means nothing), paused pushes, quiet hours and a workspace's
 * two-factor requirement are applied by `notify`, as for the resolution's
 * other notices. One resolution that fails is logged and the rest still go.
 */
export async function runResolutionClosingScan(db: Database, now: Date = new Date()) {
  const rows = (await waitingHolders(db, now)).filter((row) => remindsBeforeClosing(row, now));
  const ids = [...new Set(rows.map((row) => row.id))];
  for (const resolutionId of ids) {
    const waiting = rows.filter((row) => row.id === resolutionId);
    try {
      await remind(db, waiting);
    } catch (error) {
      log.error('resolutions.closing: one resolution failed; the rest go on', {
        err: error,
        resolutionId,
      });
    }
  }
}
