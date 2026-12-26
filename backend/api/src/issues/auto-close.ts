import {
  AUTO_CLOSE_JOB,
  type AuditActor,
  closedStatusList,
  comments,
  cycles,
  type Database,
  type Executor,
  enqueue,
  issues,
  projects,
  publishEvent,
  scheduleRecurring,
} from '@robis/database';
import {
  AUTO_CLOSE_REASON,
  AUTO_CLOSE_STATUSES,
  AUTO_CLOSE_TO,
  type AutoCloseCandidate,
  type AutoCloseSetting,
  closesAsUntouched,
  untouchedBefore,
} from '@robis/shared';
import { and, asc, eq, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { applyIssueUpdate } from '../routes/issue-writes.ts';

/**
 * Auto-close: for each board that turned it on, the issues left in To do
 * with nothing changed or said on them for the board's number of days are
 * cancelled, each through `applyIssueUpdate` as any status change is, so
 * the trail, rules, webhooks, unblocked notices and the parent's own close
 * follow as they would for a person's move. Reopening one is an ordinary
 * move back. What counts as untouched is decided in `auto-close.ts`; here
 * it is only read and written. Run by the API, never by the worker.
 */

/** How often the API looks. */
const AUTO_CLOSE_EVERY_MS = 60 * 60_000;

/**
 * At most this many closed on one board in one look: a long-forgotten
 * backlog closes over a few hours rather than in one long burst.
 */
const CLOSED_PER_LOOK_MAX = 100;

/** Robis acting of its own: no person closed these. */
const ROBIS: AuditActor = { id: null, kind: 'system' };

type Board = { id: string; workspaceId: string; key: string; setting: AutoCloseSetting };

/** What auto-close reads of an issue: its own row, its cycle, its comments and sub-issues. */
function factsFrom(db: Executor) {
  return db
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      triageEnteredAt: issues.triageEnteredAt,
      updatedAt: issues.updatedAt,
      cycleStartsOn: cycles.startsOn,
      cycleEndsOn: cycles.endsOn,
      cycleTimeZone: cycles.timeZone,
      lastCommentAt: sql`(select max(c.updated_at) from comments c
        where c.issue_id = ${issues}.id and c.workspace_id = ${issues}.workspace_id)`.mapWith(
        comments.updatedAt,
      ),
      openSubIssues: sql<number>`(select count(*)::int from issues sub
        where sub.parent_id = ${issues}.id and sub.workspace_id = ${issues}.workspace_id
        and sub.status not in ${closedStatusList})`,
    })
    .from(issues)
    .leftJoin(
      cycles,
      and(eq(cycles.id, issues.cycleId), eq(cycles.workspaceId, issues.workspaceId)),
    );
}

type Facts = Awaited<ReturnType<ReturnType<typeof factsFrom>['where']>>[number];

function candidateOf(facts: Facts): AutoCloseCandidate {
  const { cycleStartsOn, cycleEndsOn, cycleTimeZone } = facts;
  return {
    status: facts.status,
    inTriage: facts.triageEnteredAt !== null,
    updatedAt: facts.updatedAt,
    lastCommentAt: facts.lastCommentAt ?? null,
    cycle:
      cycleStartsOn && cycleEndsOn && cycleTimeZone
        ? { startsOn: cycleStartsOn, endsOn: cycleEndsOn, timeZone: cycleTimeZone }
        : null,
    openSubIssues: Number(facts.openSubIssues),
  };
}

/** The board's setting as it stands, read again in the change that closes. */
async function settingNow(tx: Executor, board: Board): Promise<AutoCloseSetting | null> {
  const [row] = await tx
    .select({
      afterDays: projects.autoCloseAfterDays,
      since: projects.autoCloseSince,
      archived: projects.archived,
    })
    .from(projects)
    .where(and(eq(projects.id, board.id), eq(projects.workspaceId, board.workspaceId)));
  if (!row || row.archived) return null;
  return { afterDays: row.afterDays, since: row.since };
}

/**
 * Cancel one issue if it is still untouched, read again under its row lock:
 * a comment or a sub-issue added meanwhile waits for the lock and is then
 * seen, and an edit made first is seen as a change. True when it closed.
 */
async function closeOne(db: Database, board: Board, issueId: string, now: Date) {
  return db.transaction(async (tx) => {
    const mine = and(
      eq(issues.id, issueId),
      eq(issues.workspaceId, board.workspaceId),
      eq(issues.projectId, board.id),
    );
    await tx.select({ id: issues.id }).from(issues).where(mine).for('update');
    const [facts] = await factsFrom(tx).where(mine);
    const setting = await settingNow(tx, board);
    if (!facts || !setting || !closesAsUntouched(candidateOf(facts), setting, now)) return false;

    await applyIssueUpdate(tx, ROBIS, {
      workspaceId: board.workspaceId,
      issueId,
      input: { status: AUTO_CLOSE_TO },
      delegateId: null,
      issueKey: `${board.key}-${facts.number}`,
      title: facts.title,
      previous: { status: facts.status },
      why: { reason: AUTO_CLOSE_REASON, afterDays: setting.afterDays ?? 0 },
    });
    return true;
  });
}

/**
 * The issues on one board that look untouched, oldest change first: those
 * in To do, out of triage, unchanged since the stretch began, then held to
 * the whole rule. Each is read again before it closes.
 */
async function untouchedOn(db: Database, board: Board, now: Date) {
  const before = untouchedBefore(board.setting, now);
  if (!before) return [];
  const rows = await factsFrom(db)
    .where(
      and(
        eq(issues.workspaceId, board.workspaceId),
        eq(issues.projectId, board.id),
        inArray(issues.status, [...AUTO_CLOSE_STATUSES]),
        isNull(issues.triageEnteredAt),
        lte(issues.updatedAt, before),
      ),
    )
    .orderBy(asc(issues.updatedAt), asc(issues.id));
  return rows
    .filter((row) => closesAsUntouched(candidateOf(row), board.setting, now))
    .slice(0, CLOSED_PER_LOOK_MAX);
}

/** Close what is untouched on one board; open boards and pages hear of each. Returns how many. */
async function closeOnBoard(db: Database, board: Board, now: Date): Promise<number> {
  let closed = 0;
  for (const issue of await untouchedOn(db, board, now)) {
    if (!(await closeOne(db, board, issue.id, now))) continue;
    closed += 1;
    await publishEvent(db, {
      type: 'issue.updated',
      workspaceId: board.workspaceId,
      projectId: board.id,
      issueId: issue.id,
      actorId: null,
    });
  }
  return closed;
}

/**
 * One look over every board with auto-close on. Running it again closes
 * nothing more. A board that fails is reported and the rest still go.
 * Returns how many issues closed.
 */
export async function runAutoClose(
  db: Database,
  now: Date = new Date(),
  onFailure: (projectId: string, error: unknown) => void = () => {},
): Promise<number> {
  const boards = await db
    .select({
      id: projects.id,
      workspaceId: projects.workspaceId,
      key: projects.key,
      afterDays: projects.autoCloseAfterDays,
      since: projects.autoCloseSince,
    })
    .from(projects)
    .where(and(isNotNull(projects.autoCloseAfterDays), eq(projects.archived, false)));
  let closed = 0;
  for (const { afterDays, since, ...board } of boards) {
    try {
      closed += await closeOnBoard(db, { ...board, setting: { afterDays, since } }, now);
    } catch (error) {
      onFailure(board.id, error);
    }
  }
  return closed;
}

/**
 * The job's handler: a look, then the next one queued. A failed look is
 * logged, not thrown: a retried job would queue a second next look, and the
 * chain would split in two.
 */
export function autoCloseHandler(
  db: Database,
  log: { error: (fields: object, message: string) => void },
) {
  return async () => {
    try {
      await runAutoClose(db, new Date(), (projectId, error) =>
        log.error({ err: error, projectId }, 'auto-close: one board failed; the rest went on'),
      );
    } catch (error) {
      log.error({ err: error }, 'auto-close: a look failed; trying again at the next');
    }
    await enqueue(db, AUTO_CLOSE_JOB, {}, { delayMs: AUTO_CLOSE_EVERY_MS });
  };
}

/** One chain of looks, however often the API restarts. */
export async function scheduleAutoClose(db: Database) {
  await scheduleRecurring(db, [{ kind: AUTO_CLOSE_JOB, delayMs: AUTO_CLOSE_EVERY_MS }]);
}
