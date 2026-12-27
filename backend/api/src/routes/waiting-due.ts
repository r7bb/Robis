import {
  boardVisibleTo,
  closedStatusList,
  type Database,
  type Executor,
  issues,
  issueVisibleTo,
  publishEvent,
  workspaces,
} from '@robis/database';
import { addWorkDays, contracts, dueDateSchema, isUuid, WAITING_SHIFT_MAX } from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { applyIssueUpdate, delegateOf } from './issue-writes.ts';

/** How far a chain of waiting is followed: further than any real one. */
const CHAIN_DEPTH = 50;
/** Moves per person per minute: each can touch up to a hundred issues. */
const SHIFTS_PER_MINUTE = 20;

/** The workspace's days off, such as public holidays, stepped over as weekends are. */
async function daysOffOf(db: Executor, workspaceId: string): Promise<ReadonlySet<string>> {
  const [row] = await db
    .select({ daysOff: workspaces.daysOff })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  return new Set(row?.daysOff ?? []);
}

type Waiting = { id: string; key: string; title: string; dueOn: string; projectId: string };

/**
 * The open issues with a due day that wait on `issueId`, however far round,
 * soonest due first. A chain ends at a finished issue: what waits on that
 * no longer waits on this. Links stay in one workspace, so the walk does.
 */
async function waitingOn(
  db: Executor,
  workspaceId: string,
  issueId: string,
  /** Who asks: an issue on a private board they are not on is neither shown nor moved. */
  viewerId: string,
): Promise<Waiting[]> {
  const rows = await db.execute<{
    id: string;
    key: string;
    title: string;
    due_on: string;
    project_id: string;
  }>(sql`
    with recursive chain(id, depth) as (
      select b.blocked_id, 1 from issue_blocks b
        join issues i on i.id = b.blocked_id
       where b.blocker_id = ${issueId} and b.workspace_id = ${workspaceId}
         and i.status not in ${closedStatusList}
      union
      select b.blocked_id, c.depth + 1 from issue_blocks b
        join chain c on b.blocker_id = c.id
        join issues i on i.id = b.blocked_id
       where b.workspace_id = ${workspaceId} and i.status not in ${closedStatusList}
         and c.depth < ${CHAIN_DEPTH}
    )
    select distinct i.id, p.key || '-' || i.number as key, i.title,
           to_char(i.due_on, 'YYYY-MM-DD') as due_on, i.project_id, p.key as pkey, i.number
      from chain c
      join issues i on i.id = c.id
      join projects p on p.id = i.project_id
     where i.workspace_id = ${workspaceId} and i.due_on is not null and i.id <> ${issueId}
       and ${boardVisibleTo(viewerId, sql`i.project_id`)}
     order by due_on, pkey, i.number
     limit ${WAITING_SHIFT_MAX}
  `);
  return [...rows].map((row) => ({
    id: row.id,
    key: row.key,
    title: row.title,
    dueOn: row.due_on,
    projectId: row.project_id,
  }));
}

const shown = ({ projectId: _, ...issue }: Waiting) => issue;

/**
 * When an issue's due day moves later, what waits on it can be moved by
 * the same working days, after the person sees which. The move names each
 * issue with the day it was seen due, so a second send, or someone else's
 * edit in between, moves nothing again.
 */
export async function waitingDueRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const shiftLimit = rateLimit({
    name: 'waiting-due-shifts',
    limit: SHIFTS_PER_MINUTE,
    windowMs: 60_000,
  });

  async function issueIn(workspaceId: string, issueId: string, viewerId: string) {
    if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
    const [row] = await db
      .select({ id: issues.id })
      .from(issues)
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.workspaceId, workspaceId),
          issueVisibleTo(viewerId, issues.id),
        ),
      );
    if (!row) throw ApiError.notFound('Issue not found');
    return row;
  }

  serve(
    app,
    contracts['issues.waitingDue'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      const issue = await issueIn(workspaceId, issueId, viewerId);
      return { issues: (await waitingOn(db, workspaceId, issue.id, viewerId)).map(shown) };
    },
  );

  serve(
    app,
    contracts['issues.shiftWaitingDue'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), shiftLimit] },
    async (request, { params: { issueId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const issue = await issueIn(workspaceId, issueId, user.id);
      const asked = new Map(body.issues.map((one) => [one.id, one.dueOn]));
      const moved = await db.transaction(async (tx) => {
        // Locked first, in one order, so an edit landing meanwhile is seen
        // rather than overwritten, and two moves of the same issues queue
        // instead of deadlocking.
        const locked = await tx
          .select({ id: issues.id, dueOn: issues.dueOn })
          .from(issues)
          .where(and(eq(issues.workspaceId, workspaceId), inArray(issues.id, [...asked.keys()])))
          .orderBy(asc(issues.id))
          .for('update');
        const dueNow = new Map(locked.map((row) => [row.id, row.dueOn]));
        const off = await daysOffOf(tx, workspaceId);
        const waiting = await waitingOn(tx, workspaceId, issue.id, user.id);
        const done: Waiting[] = [];
        for (const one of waiting) {
          const seen = asked.get(one.id);
          // Not asked for, or due on another day than the one seen: moved meanwhile.
          if (!seen || seen !== one.dueOn || dueNow.get(one.id) !== seen) continue;
          const dueOn = addWorkDays(one.dueOn, body.workDays, off);
          if (!dueDateSchema.safeParse(dueOn).success) continue;
          await applyIssueUpdate(tx, auditActor(request), {
            workspaceId,
            issueId: one.id,
            input: { dueOn },
            delegateId: delegateOf(user),
            issueKey: one.key,
            title: one.title,
            previous: { dueOn: one.dueOn },
          });
          done.push({ ...one, dueOn });
        }
        return done;
      });
      for (const one of moved) {
        await publishEvent(db, {
          type: 'issue.updated',
          workspaceId,
          projectId: one.projectId,
          issueId: one.id,
          actorId: user.id,
        });
      }
      return { moved: moved.map(shown) };
    },
  );
}
