import {
  boardVisibleTo,
  closedStatusList,
  type Database,
  type Executor,
  enqueue,
  holdLock,
  type IssueBlockedJob,
  issueBlocks,
  issues,
  issueVisibleTo,
  mayReadBoard,
  NOTIFY_ISSUE_BLOCKED_JOB,
  projectRowVisibleTo,
  projects,
  publishEvent,
  recordAudit,
} from '@robis/database';
import { BLOCKERS_MAX, contracts, type IssueStatus, isUuid } from '@robis/shared';
import { and, count, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/**
 * Most open links a board is sent. Far past any real board; past it only the
 * cards' wording thins out, as which cards wait comes from its own list.
 */
const BOARD_LINKS_MAX = 2000;

/** How far a loop is looked for: further than any real chain of waiting. */
const LOOP_SEARCH_DEPTH = 50;

/** Whether `from` already waits, however far round, on `to`. */
export async function waitsOn(tx: Executor, from: string, to: string): Promise<boolean> {
  const rows = await tx.execute<{ found: boolean }>(sql`
    with recursive chain(id, depth) as (
      select blocker_id, 1 from issue_blocks where blocked_id = ${from}
      union
      select b.blocker_id, c.depth + 1 from issue_blocks b
        join chain c on b.blocked_id = c.id
       where c.depth < ${LOOP_SEARCH_DEPTH}
    )
    select exists (select 1 from chain where id = ${to}) as found
  `);
  return Boolean([...rows][0]?.found);
}

/**
 * Blocked by: one issue waiting on another. Both must be in the workspace,
 * an issue never waits on itself, and a link that would close a loop (A
 * waits on B, which waits on A, however far round) is refused, so "what is
 * it waiting on" always has an answer.
 */
export async function issueBlockRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /** An issue of the workspace on a board the viewer may read; not found otherwise. */
  async function issueIn(workspaceId: string, issueId: string, viewerId: string) {
    if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
    const [row] = await db
      .select({ id: issues.id, projectId: issues.projectId })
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

  /** The other ends of an issue's links, on boards the viewer may read only. */
  const related = (side: 'blocker' | 'blocked', issueId: string, viewerId: string) => {
    const other = side === 'blocker' ? issueBlocks.blockerId : issueBlocks.blockedId;
    const self = side === 'blocker' ? issueBlocks.blockedId : issueBlocks.blockerId;
    return db
      .select({
        id: issues.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        status: issues.status,
        dueOn: issues.dueOn,
      })
      .from(issueBlocks)
      .innerJoin(issues, eq(issues.id, other))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(and(eq(self, issueId), projectRowVisibleTo(viewerId)))
      .orderBy(projects.key, issues.number);
  };

  async function blocksOf(issueId: string, viewerId: string) {
    const [blockedBy, blocking, atRoot] = await Promise.all([
      related('blocker', issueId, viewerId),
      related('blocked', issueId, viewerId),
      rootsOf(issueId, viewerId),
    ]);
    return { blockedBy, blocking, atRoot };
  }

  /**
   * Follow open blockers from an issue as far as they go (each link is in one
   * workspace, so the walk stays in it) and keep where each chain ends: an
   * open issue waiting on nothing open. Direct blockers are already listed,
   * so they are left out; a chain broken by a finished issue ends there.
   */
  async function rootsOf(issueId: string, viewerId: string) {
    const rows = await db.execute<{
      id: string;
      key: string;
      title: string;
      status: string;
      due_on: string | null;
    }>(sql`
      with recursive chain(id, depth) as (
        select b.blocker_id, 1 from issue_blocks b
          join issues i on i.id = b.blocker_id
         where b.blocked_id = ${issueId} and i.status not in ${closedStatusList}
        union
        select b.blocker_id, c.depth + 1 from issue_blocks b
          join chain c on b.blocked_id = c.id
          join issues i on i.id = b.blocker_id
         where i.status not in ${closedStatusList} and c.depth < ${LOOP_SEARCH_DEPTH}
      )
      select distinct i.id, p.key || '-' || i.number as key, i.title, i.status,
             to_char(i.due_on, 'YYYY-MM-DD') as due_on, p.key as pkey, i.number
        from chain c
        join issues i on i.id = c.id
        join projects p on p.id = i.project_id
       where c.id not in (select blocker_id from issue_blocks where blocked_id = ${issueId})
         and ${boardVisibleTo(viewerId, sql`p.id`)}
         and not exists (
           select 1 from issue_blocks more
             join issues ahead on ahead.id = more.blocker_id
            where more.blocked_id = c.id and ahead.status not in ${closedStatusList}
         )
       order by pkey, i.number
       limit ${BLOCKERS_MAX}
    `);
    return [...rows].map((row) => ({
      id: row.id,
      key: row.key,
      title: row.title,
      status: row.status as IssueStatus,
      dueOn: row.due_on,
    }));
  }

  /**
   * The links touching a board where both ends are still open: a finished
   * issue neither waits nor holds anything up. Keys come with them so a card
   * can say which, in order.
   */
  async function openLinksTouching(workspaceId: string, projectId: string, viewerId: string) {
    const rows = await db.execute<{
      blocked_id: string;
      blocked_key: string;
      blocker_id: string;
      blocker_key: string;
    }>(sql`
      select b.blocked_id, wp.key || '-' || waiting.number as blocked_key,
             b.blocker_id, bp.key || '-' || blocker.number as blocker_key
        from issue_blocks b
        join issues waiting on waiting.id = b.blocked_id
        join projects wp on wp.id = waiting.project_id
        join issues blocker on blocker.id = b.blocker_id
        join projects bp on bp.id = blocker.project_id
       where b.workspace_id = ${workspaceId}
         and (waiting.project_id = ${projectId} or blocker.project_id = ${projectId})
         and ${boardVisibleTo(viewerId, sql`wp.id`)}
         and ${boardVisibleTo(viewerId, sql`bp.id`)}
         and waiting.status not in ${closedStatusList}
         and blocker.status not in ${closedStatusList}
       order by bp.key, blocker.number, wp.key, waiting.number
       limit ${BOARD_LINKS_MAX}
    `);
    return [...rows].map((row) => ({
      blockedId: row.blocked_id,
      blockedKey: row.blocked_key,
      blockerId: row.blocker_id,
      blockerKey: row.blocker_key,
    }));
  }

  async function changed(request: FastifyRequest, issue: { id: string; projectId: string }) {
    const { workspaceId } = currentMembership(request);
    await publishEvent(db, {
      type: 'issue.updated',
      workspaceId,
      projectId: issue.projectId,
      issueId: issue.id,
      actorId: currentUser(request).id,
    });
    return blocksOf(issue.id, currentUser(request).id);
  }

  serve(
    app,
    contracts['issues.blocks'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const viewerId = currentUser(request).id;
      const issue = await issueIn(currentMembership(request).workspaceId, issueId, viewerId);
      return blocksOf(issue.id, viewerId);
    },
  );

  serve(
    app,
    contracts['issues.addBlocker'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body: { blockerId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(workspaceId, issueId, currentUser(request).id);
      const blocker = await issueIn(workspaceId, blockerId, currentUser(request).id);
      if (blocker.id === issue.id) {
        throw ApiError.badRequest('An issue cannot wait on itself', 'self');
      }
      await db.transaction(async (tx) => {
        // One link at a time in a workspace: two made at once could each
        // pass the loop check before the other is there, and close a loop.
        await holdLock(tx, `blocks:${workspaceId}`);
        // The new link closes a loop if the blocker already waits on this issue.
        if (await waitsOn(tx, blocker.id, issue.id)) {
          throw ApiError.conflict(
            'That would make a loop: it already waits on this issue',
            'blocks_loop',
          );
        }
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(issueBlocks)
          .where(eq(issueBlocks.blockedId, issue.id));
        if (n >= BLOCKERS_MAX) {
          throw ApiError.conflict(`An issue waits on at most ${BLOCKERS_MAX} others`, 'too_many');
        }
        const added = await tx
          .insert(issueBlocks)
          .values({
            blockerId: blocker.id,
            blockedId: issue.id,
            workspaceId,
            createdBy: currentUser(request).id,
          })
          .onConflictDoNothing()
          .returning({ blockerId: issueBlocks.blockerId });
        // Only a new link is news; whoever has the issue hears of it from the worker.
        if (added.length > 0) {
          const job: IssueBlockedJob = {
            issueId: issue.id,
            blockerId: blocker.id,
            actorId: currentUser(request).id,
          };
          await enqueue(tx, NOTIFY_ISSUE_BLOCKED_JOB, job);
        }
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.blocker_added',
          payload: { blockerId: blocker.id },
        });
      });
      return changed(request, issue);
    },
  );

  serve(
    app,
    contracts['issues.removeBlocker'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId, blockerId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(workspaceId, issueId, currentUser(request).id);
      if (!isUuid(blockerId)) throw ApiError.notFound('Not found');
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(issueBlocks)
          .where(and(eq(issueBlocks.blockedId, issue.id), eq(issueBlocks.blockerId, blockerId)))
          .returning({ id: issueBlocks.blockerId });
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.blocker_removed',
          payload: { blockerId },
        });
      });
      return changed(request, issue);
    },
  );

  serve(
    app,
    contracts['projects.blocked'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      // A private board they are not on reads as one with nothing blocked, as a missing one does.
      if (!isUuid(projectId) || !(await mayReadBoard(db, workspaceId, projectId, viewerId))) {
        return { issueIds: [], links: [] };
      }
      const [rows, links] = await Promise.all([
        db.execute<{ id: string }>(sql`
          select distinct b.blocked_id as id
            from issue_blocks b
            join issues waiting on waiting.id = b.blocked_id
            join issues blocker on blocker.id = b.blocker_id
           where b.workspace_id = ${workspaceId}
             and waiting.project_id = ${projectId}
             and blocker.status not in ${closedStatusList}
             and ${boardVisibleTo(viewerId, sql`blocker.project_id`)}
        `),
        openLinksTouching(workspaceId, projectId, viewerId),
      ]);
      return { issueIds: [...rows].map((row) => row.id), links };
    },
  );
}
