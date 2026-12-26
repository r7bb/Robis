import {
  AUTO_CYCLES_JOB,
  type AuditActor,
  cycles,
  type Database,
  enqueue,
  holdLock,
  projects,
  publishEvent,
  recordAudit,
  scheduleRecurring,
  type Tx,
  users,
} from '@robis/database';
import {
  type CycleSchedule,
  canonicalZone,
  cyclesToCreate,
  cycleWord,
  dayIn,
  rolloverStep,
} from '@robis/shared';
import { and, eq, isNotNull } from 'drizzle-orm';
import { moveUnfinished } from './move-unfinished.ts';

/**
 * Automatic cycles: for each board that turned them on, the current cycle
 * and those ahead are made when missing, and once a cycle ends its
 * unfinished issues move on to the next. Run by the API, which signs the
 * trail and moves issues the way the manual rollover does, never by the
 * worker. What to make is worked out in `auto-cycles.ts`; here it is only
 * read and written.
 */

/** How often the API looks: a cycle's first day comes at midnight on its own clock. */
const AUTO_CYCLES_EVERY_MS = 60 * 60_000;

/** Robis acting of its own: no person made these. */
const ROBIS: AuditActor = { id: null, kind: 'system' };

type Board = {
  workspaceId: string;
  archived: boolean;
  cycleWeeks: number | null;
  cycleCooldownDays: number;
  cycleStartsOn: string | null;
  cyclesAhead: number;
  cycleTimeZone: string;
  locale: string | null;
};

/** The board's schedule, or null while automatic cycles are off (or it is archived). */
function scheduleOf(board: Board): CycleSchedule | null {
  if (board.archived || board.cycleWeeks === null || board.cycleStartsOn === null) return null;
  return {
    weeks: board.cycleWeeks,
    cooldownDays: board.cycleCooldownDays,
    startsOn: board.cycleStartsOn,
    ahead: board.cyclesAhead,
  };
}

/** Today on the board's chosen clock (UTC if it is not a zone the runtime knows). */
export function boardToday(timeZone: string, now: Date): string {
  return dayIn(now, canonicalZone(timeZone) ?? 'UTC');
}

/**
 * Make the board's missing automatic cycles, each recorded in its trail as
 * made by `actor`. Under the same lock as a cycle planned by hand, so the
 * two never overlap, and its settings are read under it, so a change being
 * saved is either seen whole or waited for. Returns how many were made.
 */
export async function makeAutoCycles(
  tx: Tx,
  actor: AuditActor,
  projectId: string,
  now: Date,
): Promise<number> {
  await holdLock(tx, `cycles:${projectId}`);
  const [board] = await tx
    .select({
      workspaceId: projects.workspaceId,
      archived: projects.archived,
      cycleWeeks: projects.cycleWeeks,
      cycleCooldownDays: projects.cycleCooldownDays,
      cycleStartsOn: projects.cycleStartsOn,
      cyclesAhead: projects.cyclesAhead,
      cycleTimeZone: projects.cycleTimeZone,
      // Named in the language of whoever made the board.
      locale: users.locale,
    })
    .from(projects)
    .leftJoin(users, eq(users.id, projects.createdBy))
    .where(eq(projects.id, projectId));
  const schedule = board ? scheduleOf(board) : null;
  if (!board || !schedule) return 0;

  const existing = await tx
    .select({ startsOn: cycles.startsOn, endsOn: cycles.endsOn })
    .from(cycles)
    .where(eq(cycles.projectId, projectId));
  const planned = cyclesToCreate(
    schedule,
    boardToday(board.cycleTimeZone, now),
    existing,
    cycleWord(board.locale),
  );
  if (planned.length === 0) return 0;

  const made = await tx
    .insert(cycles)
    .values(
      planned.map((cycle) => ({
        workspaceId: board.workspaceId,
        projectId,
        ...cycle,
        timeZone: board.cycleTimeZone,
        // Nobody planned it: removing it is for whoever may change the board.
        createdBy: null,
      })),
    )
    .returning({ id: cycles.id, name: cycles.name });
  for (const cycle of made) {
    await recordAudit(tx, actor, {
      workspaceId: board.workspaceId,
      entityType: 'project',
      entityId: projectId,
      eventType: 'cycle.created',
      payload: { cycleId: cycle.id, name: cycle.name, automatic: true },
    });
  }
  return made.length;
}

/**
 * Once a cycle has ended, its unfinished issues move on to the next, as the
 * manual rollover moves them, recorded as Robis's own edits. Only the cycle
 * that ended last, and only if it ended on or after the day automatic
 * cycles were turned on: an issue put back into an older one, or left in a
 * cycle over before they were on, stays where it is. Returns how many moved.
 */
async function rollOver(
  db: Database,
  board: { id: string; workspaceId: string; since: Date | null },
  today: string,
) {
  const all = await db
    .select({
      id: cycles.id,
      startsOn: cycles.startsOn,
      endsOn: cycles.endsOn,
      timeZone: cycles.timeZone,
    })
    .from(cycles)
    .where(eq(cycles.projectId, board.id));
  const step = rolloverStep(all, today, board.since);
  if (!step) return 0;
  const moved = await db.transaction((tx) =>
    moveUnfinished(tx, ROBIS, {
      workspaceId: board.workspaceId,
      projectId: board.id,
      fromId: step.from.id,
      fromEndsOn: step.from.endsOn,
      toId: step.to.id,
      delegateId: null,
    }),
  );
  return moved.length;
}

/**
 * One look over every board with automatic cycles on: make what is missing,
 * then move on what an ended cycle left. Running it again changes nothing.
 * A board that fails is reported and the rest still go. Returns how many
 * boards changed.
 */
export async function runAutoCycles(
  db: Database,
  now: Date = new Date(),
  onFailure: (projectId: string, error: unknown) => void = () => {},
): Promise<number> {
  const boards = await db
    .select({
      id: projects.id,
      workspaceId: projects.workspaceId,
      cycleAutoRollover: projects.cycleAutoRollover,
      cycleTimeZone: projects.cycleTimeZone,
      since: projects.cyclesAutoSince,
    })
    .from(projects)
    .where(and(isNotNull(projects.cycleWeeks), eq(projects.archived, false)));
  let changed = 0;
  for (const board of boards) {
    try {
      const made = await db.transaction((tx) => makeAutoCycles(tx, ROBIS, board.id, now));
      const moved = board.cycleAutoRollover
        ? await rollOver(db, board, boardToday(board.cycleTimeZone, now))
        : 0;
      if (made + moved === 0) continue;
      changed += 1;
      // Open boards read their cycles and cards again.
      await publishEvent(db, {
        type: 'cycle.changed',
        workspaceId: board.workspaceId,
        projectId: board.id,
        actorId: null,
      });
    } catch (error) {
      onFailure(board.id, error);
    }
  }
  return changed;
}

/**
 * The job's handler: a look, then the next one queued. A failed look is
 * logged, not thrown: a retried job would queue a second next look, and the
 * chain would split in two.
 */
export function autoCyclesHandler(
  db: Database,
  log: { error: (fields: object, message: string) => void },
) {
  return async () => {
    try {
      await runAutoCycles(db, new Date(), (projectId, error) =>
        log.error({ err: error, projectId }, 'auto cycles: one board failed; the rest went on'),
      );
    } catch (error) {
      log.error({ err: error }, 'auto cycles: a look failed; trying again at the next');
    }
    await enqueue(db, AUTO_CYCLES_JOB, {}, { delayMs: AUTO_CYCLES_EVERY_MS });
  };
}

/** One chain of looks, however often the API restarts. */
export async function scheduleAutoCycles(db: Database) {
  await scheduleRecurring(db, [{ kind: AUTO_CYCLES_JOB, delayMs: AUTO_CYCLES_EVERY_MS }]);
}
