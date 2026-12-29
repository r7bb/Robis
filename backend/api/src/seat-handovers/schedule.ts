import {
  type Database,
  enqueue,
  handovers,
  SEAT_HANDOVERS_JOB,
  scheduleRecurring,
  seats,
  seatTerms,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  handoverCompletes,
  handoverDue,
  SEAT_HANDOVER_LEAD_DAYS,
  seatToday,
  shiftDay,
} from '@robis/shared';
import { and, asc, eq, gte, isNull, lte, ne, notExists } from 'drizzle-orm';
import { seatIn } from '../seats/store.ts';
import {
  completeHandover,
  handoverTaken,
  holdSeat,
  linkNextTerm,
  nextTermOf,
  openHandover,
  ROBIS,
  termById,
} from './open.ts';
import type { HandoverRow } from './store.ts';

/**
 * Seat handovers on a schedule (O3), run by the API, which writes the
 * trail, never by the worker. Each look, on `now`'s UTC day: every held
 * term two weeks or less from its end, whose seat has a next term, gets
 * its handover (once; a cancelled one is not opened again); an open
 * handover with nobody named takes the seat's next term once there is
 * one; and each open handover whose incoming term has started completes.
 * Running a look again changes nothing more. A seat that fails is
 * reported and the rest still go.
 */

/** How often the API looks. */
const HANDOVERS_EVERY_MS = 60 * 60_000;

type Counts = { opened: number; linked: number; completed: number };
type OnFailure = (seatId: string, error: unknown) => void;

/**
 * Terms due a handover today: held by a member, on a seat in use, in a
 * workspace in organization mode (O8), and with none yet. A workspace that
 * turned the mode off opens no new handover; one already open still runs
 * its course.
 */
function dueTerms(db: Database, today: string) {
  return db
    .select({
      id: seatTerms.id,
      workspaceId: seatTerms.workspaceId,
      seatId: seatTerms.seatId,
      userId: seatTerms.userId,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .innerJoin(
      seats,
      and(
        eq(seats.id, seatTerms.seatId),
        eq(seats.workspaceId, seatTerms.workspaceId),
        isNull(seats.archivedAt),
      ),
    )
    .innerJoin(
      workspaces,
      and(eq(workspaces.id, seatTerms.workspaceId), eq(workspaces.organizationMode, true)),
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, seatTerms.workspaceId),
        eq(workspaceMembers.userId, seatTerms.userId),
        ne(workspaceMembers.role, 'GUEST'),
      ),
    )
    .where(
      and(
        lte(seatTerms.startsOn, today),
        gte(seatTerms.endsOn, today),
        lte(seatTerms.endsOn, shiftDay(today, SEAT_HANDOVER_LEAD_DAYS)),
        notExists(
          db
            .select({ id: handovers.id })
            .from(handovers)
            .where(
              and(
                eq(handovers.fromTermId, seatTerms.id),
                eq(handovers.workspaceId, seatTerms.workspaceId),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(seatTerms.endsOn), asc(seatTerms.id));
}

/** Open one due term's handover, read again under the seat's lock. True when it opened. */
async function openDue(
  db: Database,
  term: Awaited<ReturnType<typeof dueTerms>>[number],
  today: string,
) {
  return db.transaction(async (tx) => {
    await holdSeat(tx, term.seatId);
    // Any handover of this term, even a cancelled one (an admin's call), and
    // any open on the seat, means the look opens nothing.
    const [had] = await tx
      .select({ id: handovers.id })
      .from(handovers)
      .where(and(eq(handovers.workspaceId, term.workspaceId), eq(handovers.fromTermId, term.id)));
    if (had || (await handoverTaken(tx, term.workspaceId, term.seatId, term.id))) return false;
    const from = await termById(tx, term.workspaceId, term.id);
    if (!from || from.endsOn < today) return false;
    const to = await nextTermOf(tx, term.workspaceId, term.seatId, from);
    if (!to) return false;
    const seat = await seatIn(tx, term.workspaceId, term.seatId);
    if (seat.archivedAt) return false;
    await openHandover(tx, ROBIS, { seat, from, to, today });
    return true;
  });
}

/** Open handovers, oldest closing first. */
function openHandovers(db: Database) {
  return db
    .select()
    .from(handovers)
    .where(eq(handovers.state, 'open'))
    .orderBy(asc(handovers.closesOn), asc(handovers.id));
}

/**
 * One open handover moved on: given its incoming term if it had none and
 * the seat has one now, then completed if that term has started.
 */
async function moveOn(db: Database, opened: HandoverRow, today: string) {
  return db.transaction(async (tx) => {
    await holdSeat(tx, opened.seatId);
    const [row] = await tx
      .select()
      .from(handovers)
      .where(and(eq(handovers.id, opened.id), eq(handovers.workspaceId, opened.workspaceId)))
      .for('update');
    const outcome = { linked: false, completed: false };
    if (row?.state !== 'open') return outcome;
    const from = await termById(tx, row.workspaceId, row.fromTermId);
    if (!from) return outcome;
    let to = await termById(tx, row.workspaceId, row.toTermId);
    if (!to) {
      to = await nextTermOf(tx, row.workspaceId, row.seatId, from);
      if (to) {
        await linkNextTerm(tx, row, to);
        outcome.linked = true;
      }
    }
    if (!to || !handoverCompletes(row, to, today)) return outcome;
    const seat = await seatIn(tx, row.workspaceId, row.seatId);
    await completeHandover(tx, row, { seat, from, to, today });
    outcome.completed = true;
    return outcome;
  });
}

/** One look, on `now`'s day. Returns how many handovers opened, were named an incoming term, and completed. */
export async function runSeatHandovers(
  db: Database,
  now: Date = new Date(),
  onFailure: OnFailure = () => {},
): Promise<Counts> {
  const today = seatToday(now);
  const counts: Counts = { opened: 0, linked: 0, completed: 0 };
  // The query narrows; `handoverDue` is the rule, tested on its own.
  const due = (await dueTerms(db, today)).filter((term) => handoverDue(term, today));
  for (const term of due) {
    try {
      if (await openDue(db, term, today)) counts.opened += 1;
    } catch (error) {
      onFailure(term.seatId, error);
    }
  }
  for (const row of await openHandovers(db)) {
    try {
      const outcome = await moveOn(db, row, today);
      if (outcome.linked) counts.linked += 1;
      if (outcome.completed) counts.completed += 1;
    } catch (error) {
      onFailure(row.seatId, error);
    }
  }
  return counts;
}

/**
 * The job's handler: a look, then the next one queued. A failed look is
 * logged, not thrown: a retried job would queue a second next look, and
 * the chain would split in two.
 */
export function seatHandoversHandler(
  db: Database,
  log: { error: (fields: object, message: string) => void },
) {
  return async () => {
    try {
      await runSeatHandovers(db, new Date(), (seatId, error) =>
        log.error({ err: error, seatId }, 'seat handovers: one seat failed; the rest went on'),
      );
    } catch (error) {
      log.error({ err: error }, 'seat handovers: a look failed; trying again at the next');
    }
    await enqueue(db, SEAT_HANDOVERS_JOB, {}, { delayMs: HANDOVERS_EVERY_MS });
  };
}

/** One chain of looks, however often the API restarts. */
export async function scheduleSeatHandovers(db: Database) {
  await scheduleRecurring(db, [{ kind: SEAT_HANDOVERS_JOB, delayMs: HANDOVERS_EVERY_MS }]);
}
