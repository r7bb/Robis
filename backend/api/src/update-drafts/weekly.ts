import {
  type Database,
  enqueue,
  projects,
  projectUpdateDrafts,
  scheduleRecurring,
  UPDATE_DRAFTS_JOB,
  users,
  workspaces,
} from '@robis/database';
import { and, asc, eq, gt, gte, isNull, notExists, or } from 'drizzle-orm';
import { hasActivity, untilNextLook } from './model.ts';
import { boardActivity, writeDraft } from './store.ts';

/** Boards looked at in one read; the look keeps reading until none is left. */
const BOARDS_PER_READ = 200;
/** A board with a draft prepared this recently is left alone: its week has been written. */
const RECENT_MS = 6 * 86_400_000;
const SYSTEM = { id: null, kind: 'system' as const };

/**
 * Boards still to draft for, after `after` by id: not archived, no draft
 * waiting, none prepared in the last six days (approved, discarded or asked
 * for by hand), so a discarded week is not written again. A visitor's
 * sandbox is left out: it is there to look around for an hour, not to be
 * written for.
 */
function boardsToDraft(db: Database, now: Date, after: string | null) {
  const recently = new Date(now.getTime() - RECENT_MS);
  return db
    .select({ id: projects.id, workspaceId: projects.workspaceId })
    .from(projects)
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .innerJoin(users, eq(users.id, workspaces.createdBy))
    .where(
      and(
        eq(projects.archived, false),
        isNull(users.sandboxUntil),
        after ? gt(projects.id, after) : undefined,
        notExists(
          db
            .select({ id: projectUpdateDrafts.id })
            .from(projectUpdateDrafts)
            .where(
              and(
                eq(projectUpdateDrafts.projectId, projects.id),
                or(
                  eq(projectUpdateDrafts.status, 'pending'),
                  gte(projectUpdateDrafts.preparedAt, recently),
                ),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(projects.id))
    .limit(BOARDS_PER_READ);
}

/** Draft each board of one workspace that had a week worth telling; returns how many. */
async function draftWorkspace(
  db: Database,
  workspaceId: string,
  projectIds: readonly string[],
  now: Date,
): Promise<number> {
  const today = now.toISOString().slice(0, 10);
  const weeks = await boardActivity(db, workspaceId, { today, now });
  let written = 0;
  for (const projectId of projectIds) {
    const activity = weeks.get(projectId);
    if (!activity || !hasActivity(activity)) continue;
    const id = await writeDraft(db, {
      workspaceId,
      projectId,
      weekEndsOn: today,
      activity,
      actor: SYSTEM,
      onlyIfNone: true,
    });
    if (id) written += 1;
  }
  return written;
}

/**
 * The weekly look: a draft for every board whose last seven days had
 * anything in them, waiting for someone to approve. Nothing is posted.
 * Returns how many drafts were written.
 */
export async function prepareWeeklyDrafts(db: Database, now: Date = new Date()): Promise<number> {
  let written = 0;
  let after: string | null = null;
  for (;;) {
    const boards = await boardsToDraft(db, now, after);
    if (boards.length === 0) return written;
    const byWorkspace = new Map<string, string[]>();
    for (const board of boards) {
      byWorkspace.set(board.workspaceId, [...(byWorkspace.get(board.workspaceId) ?? []), board.id]);
    }
    for (const [workspaceId, projectIds] of byWorkspace) {
      written += await draftWorkspace(db, workspaceId, projectIds, now);
    }
    after = boards.at(-1)!.id;
  }
}

/**
 * The job's handler: a look, then the next queued for next Monday. A failed
 * look is logged, not thrown: a retried job would queue a second next look.
 */
export function updateDraftsHandler(
  db: Database,
  log: {
    error: (fields: object, message: string) => void;
    info: (fields: object, message: string) => void;
  },
) {
  return async () => {
    try {
      const written = await prepareWeeklyDrafts(db);
      if (written > 0) log.info({ written }, 'update drafts: weekly drafts written');
    } catch (error) {
      log.error({ err: error }, 'update drafts: the weekly look failed; trying again next week');
    }
    await enqueue(db, UPDATE_DRAFTS_JOB, {}, { delayMs: untilNextLook(new Date()) });
  };
}

/** One chain of weekly looks, however often the API restarts. */
export async function scheduleUpdateDrafts(db: Database) {
  await scheduleRecurring(db, [{ kind: UPDATE_DRAFTS_JOB, delayMs: untilNextLook(new Date()) }]);
}
