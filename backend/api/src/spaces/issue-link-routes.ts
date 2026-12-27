import {
  type Database,
  FOREIGN_KEY_VIOLATION,
  issues,
  issueVisibleTo,
  pgErrorCode,
  projectRowVisibleTo,
  projects,
  recordAudit,
  spaceThreadIssues,
} from '@robis/database';
import { can, contracts, isUuid, SPACE_THREAD_ISSUES_MAX } from '@robis/shared';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { assertSpaceOpen, threadIn } from './wire.ts';

type Notify = (request: FastifyRequest, spaceId: string, threadId: string | null) => Promise<void>;

/** The issues linked to a thread, oldest link first, each with its key and status. */
export async function linkedIssuesOf(
  db: Database,
  workspaceId: string,
  threadId: string,
  /** Who reads the thread: an issue on a private board they are not on is not shown. */
  viewerId: string,
) {
  const rows = await db
    .select({
      id: issues.id,
      projectId: issues.projectId,
      projectKey: projects.key,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      linkedBy: spaceThreadIssues.linkedBy,
    })
    .from(spaceThreadIssues)
    .innerJoin(issues, eq(issues.id, spaceThreadIssues.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    // The workspace again, though every link was checked when made: an
    // issue from anywhere else never shows, whatever changes later.
    .where(
      and(
        eq(spaceThreadIssues.threadId, threadId),
        eq(issues.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .orderBy(asc(spaceThreadIssues.createdAt), asc(spaceThreadIssues.issueId))
    .limit(SPACE_THREAD_ISSUES_MAX);
  return rows.map(({ projectKey, number, ...row }) => ({ ...row, key: `${projectKey}-${number}` }));
}

/** An issue in this workspace, or 404. */
async function issueIn(db: Database, workspaceId: string, issueId: string, viewerId: string) {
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
    )
    .limit(1);
  if (!row) throw ApiError.notFound('Issue not found');
  return row;
}

/**
 * Linking issues to a thread: a question that led to work can show that
 * work, and where it stands. Anyone who may reply may link; whoever linked
 * it, whoever started the thread, or an admin may take a link off. The
 * thread's space lock keeps two links at once from passing the limit.
 */
export async function spaceIssueLinkRoutes(
  app: FastifyInstance,
  opts: { db: Database; notify: Notify; writeLimit: preHandlerHookHandler },
) {
  const { db, notify, writeLimit } = opts;

  serve(
    app,
    contracts['spaces.linkIssue'],
    { preHandler: [requireAuth, requireMembership(db, 'post:comment'), writeLimit] },
    async (request, { params: { threadId, issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const thread = await threadIn(db, workspaceId, threadId);
      const issue = await issueIn(db, workspaceId, issueId, user.id);
      await assertSpaceOpen(db, thread.spaceId);
      const linked = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext('space-thread-issues'), hashtext(${thread.id}))`,
        );
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(spaceThreadIssues)
          .where(eq(spaceThreadIssues.threadId, thread.id));
        const added = await tx
          .insert(spaceThreadIssues)
          .values({ workspaceId, threadId: thread.id, issueId: issue.id, linkedBy: user.id })
          .onConflictDoNothing()
          .returning({ issueId: spaceThreadIssues.issueId })
          .catch((error: unknown) => {
            // The issue or the thread was deleted a moment ago.
            if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION)
              throw ApiError.notFound('Issue not found');
            throw error;
          });
        if (added.length === 0) return false;
        if (n >= SPACE_THREAD_ISSUES_MAX) {
          throw ApiError.conflict(
            `A thread links ${SPACE_THREAD_ISSUES_MAX} issues at most; take one off first`,
            'too_many_issues',
          );
        }
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: thread.id,
          eventType: 'space.issue_linked',
          payload: { spaceId: thread.spaceId, issueId: issue.id },
        });
        return true;
      });
      if (linked) await notify(request, thread.spaceId, thread.id);
      return undefined;
    },
  );

  serve(
    app,
    contracts['spaces.unlinkIssue'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), writeLimit] },
    async (request, { params: { threadId, issueId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const thread = await threadIn(db, workspaceId, threadId);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      const [link] = await db
        .select({ linkedBy: spaceThreadIssues.linkedBy })
        .from(spaceThreadIssues)
        .where(
          and(eq(spaceThreadIssues.threadId, thread.id), eq(spaceThreadIssues.issueId, issueId)),
        )
        .limit(1);
      if (!link) return undefined;
      const mayUnlink =
        link.linkedBy === user.id || thread.authorId === user.id || can(role, 'post:delete_any');
      if (!mayUnlink) throw ApiError.forbidden();
      const removed = await db.transaction(async (tx) => {
        // Only the call that finds the link takes it off, so two at once audit once.
        const rows = await tx
          .delete(spaceThreadIssues)
          .where(
            and(eq(spaceThreadIssues.threadId, thread.id), eq(spaceThreadIssues.issueId, issueId)),
          )
          .returning({ issueId: spaceThreadIssues.issueId });
        if (rows.length === 0) return false;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: thread.id,
          eventType: 'space.issue_unlinked',
          payload: { spaceId: thread.spaceId, issueId },
        });
        return true;
      });
      if (removed) await notify(request, thread.spaceId, thread.id);
      return undefined;
    },
  );
}
