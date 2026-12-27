import {
  agentRuns,
  type Database,
  enqueue,
  mayReadBoard,
  notify,
  scheduleRecurring,
  users,
  workflows,
  workspaces,
} from '@robis/database';
import {
  WEEKLY_REWORD_JOB,
  WEEKLY_UPDATE,
  WEEKLY_UPDATE_JOB,
  type WeeklyRewordJob,
  WORKFLOW_LIMITS,
  wallOf,
} from '@robis/shared';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { listApprovers } from '../workflows/approvers.ts';
import { dayText, hasActivity } from './model.ts';
import { boardActivity, writeDraft } from './store.ts';

/**
 * The weekly update workflow (agent workflows, slice 5), an extension of
 * the weekly status drafts: on Fridays from 15:00 on the workflow's own
 * clock, its agent writes each board's draft for the person an admin named
 * to approve that board, and tells them. Nothing is posted until that
 * person presses Post, as them, with the agent named as delegate. Template
 * text only, the same as every other draft. Runs here, in the API, as the
 * other drafts do: only the API signs the trail.
 */

const HOUR_MS = 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** The day and hour on `zone`'s clock, with the weekday (Sunday 0). */
export function clockIn(now: Date, zone: string) {
  const wall = wallOf(now, zone);
  const day = `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
  const weekday = new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay();
  return { day, weekday, hour: wall.hour };
}

/** Whether it is Friday afternoon (from 15:00) on that clock. */
export const isDraftingTime = (clock: ReturnType<typeof clockIn>) =>
  clock.weekday === WEEKLY_UPDATE.weekday && clock.hour >= WEEKLY_UPDATE.hour;

/** Workspaces whose weekly update workflow may run: on, not paused, with an agent, not a sandbox. */
function activeWorkflows(db: Database) {
  return db
    .select({
      workspaceId: workflows.workspaceId,
      agentId: workflows.agentId,
      zone: workflows.zone,
      reword: workflows.reword,
    })
    .from(workflows)
    .innerJoin(workspaces, eq(workspaces.id, workflows.workspaceId))
    .innerJoin(users, eq(users.id, workspaces.createdBy))
    .where(
      and(
        eq(workflows.key, 'weekly_update'),
        eq(workflows.enabled, true),
        isNull(workflows.pausedAt),
        isNotNull(workflows.agentId),
        eq(workspaces.workflowsPaused, false),
        isNull(users.sandboxUntil),
      ),
    );
}

/**
 * One week's run in one workspace, once: the run row's key is the week, so
 * a second look that week finds it made and stops. Returns the drafts made.
 */
async function draftWeek(
  db: Database,
  input: { workspaceId: string; agentId: string; day: string; reword: boolean },
  now: Date,
): Promise<number> {
  const { workspaceId, agentId, day } = input;
  const [run] = await db
    .insert(agentRuns)
    .values({
      workspaceId,
      agentId,
      source: 'workflow:weekly_update',
      runKey: `weekly:${day}`,
      startedAt: now,
      lastStepAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: agentRuns.id });
  if (!run) return 0;
  try {
    return await draftBoards(db, { ...input, runId: run.id }, now);
  } catch (error) {
    // Forgotten, so the next hour's look tries the week again; drafts are written over.
    await db.delete(agentRuns).where(eq(agentRuns.id, run.id));
    throw error;
  }
}

/** Each board with an approver and a week worth telling: its draft, and word to its approver. */
async function draftBoards(
  db: Database,
  input: { workspaceId: string; agentId: string; day: string; reword: boolean; runId: string },
  now: Date,
): Promise<number> {
  const { workspaceId, agentId, day } = input;
  const boards = (await listApprovers(db, workspaceId)).filter((board) => board.approver);
  if (boards.length === 0) return 0;
  const weeks = await boardActivity(db, workspaceId, { today: day, now });
  const actor = { id: agentId, kind: 'agent' as const };
  let made = 0;
  for (const board of boards) {
    const activity = weeks.get(board.projectId);
    if (!activity || !hasActivity(activity)) continue;
    if (made >= WORKFLOW_LIMITS.writesPerRun) {
      await db
        .update(agentRuns)
        .set({ note: `Stopped at its bound of ${WORKFLOW_LIMITS.writesPerRun} drafts in one run.` })
        .where(eq(agentRuns.id, input.runId));
      break;
    }
    const approverId = board.approver!.id;
    // An approver no longer on a private board hears nothing of its week.
    if (!(await mayReadBoard(db, workspaceId, board.projectId, approverId))) continue;
    const draftId = await writeDraft(db, {
      workspaceId,
      projectId: board.projectId,
      weekEndsOn: day,
      activity,
      actor,
      forApprover: { agentId, approverId },
    });
    if (!draftId) continue;
    made += 1;
    if (input.reword) {
      // The worker asks the operator's language model, if there is one; the template stays either way.
      const job: WeeklyRewordJob = { workspaceId, draftId };
      await enqueue(db, WEEKLY_REWORD_JOB, job);
    }
    await notify(db, [
      {
        userId: approverId,
        workspaceId,
        actorId: agentId,
        kind: 'update_draft',
        entityType: 'project',
        entityId: board.projectId,
        dedupeKey: `update_draft:${draftId}:${day}`,
        payload: {
          projectId: board.projectId,
          draftId,
          title: board.name,
          body: `The week to ${dayText(day)} is drafted for you to read, edit and post.`,
        },
      },
    ]);
  }
  return made;
}

/** The hourly look: each workspace whose Friday afternoon it is drafts its week once. */
export async function draftWeeklyUpdates(db: Database, now: Date = new Date()): Promise<number> {
  let made = 0;
  for (const row of await activeWorkflows(db)) {
    const clock = clockIn(now, row.zone ?? 'UTC');
    if (!isDraftingTime(clock)) continue;
    made += await draftWeek(
      db,
      { workspaceId: row.workspaceId, agentId: row.agentId!, day: clock.day, reword: row.reword },
      now,
    );
  }
  return made;
}

/** The job's handler: a look, then the next an hour on. A failed look is logged, not thrown. */
export function weeklyUpdateHandler(
  db: Database,
  log: {
    error: (fields: object, message: string) => void;
    info: (fields: object, message: string) => void;
  },
) {
  return async () => {
    try {
      const made = await draftWeeklyUpdates(db);
      if (made > 0) log.info({ made }, 'weekly update workflow: drafts written');
    } catch (error) {
      log.error({ err: error }, 'weekly update workflow: the look failed; trying again next hour');
    }
    await enqueue(db, WEEKLY_UPDATE_JOB, {}, { delayMs: HOUR_MS });
  };
}

/** One chain of hourly looks, however often the API restarts. */
export async function scheduleWeeklyUpdates(db: Database) {
  await scheduleRecurring(db, [{ kind: WEEKLY_UPDATE_JOB, delayMs: HOUR_MS }]);
}
