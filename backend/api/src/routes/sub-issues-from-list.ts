import {
  type Database,
  holdLock,
  issues,
  projectRowVisibleTo,
  projects,
  publishEvent,
} from '@robis/database';
import { contracts, createIssueSchema, isUuid } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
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
import { fileIssue } from './issues.ts';

/**
 * Lists turned into sub-issues a person may make in a minute: each brings
 * up to 25 issues, so a few is plenty for a person and little for a script.
 */
const LISTS_PER_MINUTE = 3;

/**
 * The items of a list in an issue's description, made its sub-issues at
 * once: on the issue's board, each filed as one would be by hand, in one
 * transaction so a list goes in whole or not at all. Any already a
 * sub-issue by title, or given twice, is skipped, so making them again
 * adds nothing. The titles are the caller's (the page reads them from the
 * description), so this is a small bulk create under the same right as
 * filing one issue. For people only: an agent or a token files issues one
 * at a time, through triage where the board has it on.
 */
export async function subIssuesFromListRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['issues.subIssuesFromList'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'issue:create'),
        rateLimit({ name: 'sub-issues-from-list', limit: LISTS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind !== 'human' || request.personalToken || request.agentToken) {
        throw ApiError.forbidden('Only a person in the app makes sub-issues from a list');
      }
      if (!isUuid(params.issueId)) throw ApiError.notFound('Issue not found');

      const { parent, created } = await db.transaction(async (tx) => {
        // Inside the transaction, so a board archived a moment ago gets none.
        const [parent] = await tx
          .select({ id: issues.id, projectId: issues.projectId })
          .from(issues)
          .innerJoin(projects, eq(projects.id, issues.projectId))
          .where(
            and(
              eq(issues.id, params.issueId),
              eq(issues.workspaceId, workspaceId),
              eq(projects.archived, false),
              projectRowVisibleTo(user.id),
            ),
          );
        if (!parent) throw ApiError.notFound('Issue not found');
        // The board's tree lock, the one filing a sub-issue takes, before the
        // sub-issues are read: two presses at once wait their turn, so the
        // second sees what the first made and skips it.
        await holdLock(tx, `issue-tree:${parent.projectId}`);
        const children = await tx
          .select({ title: issues.title })
          .from(issues)
          .where(eq(issues.parentId, parent.id));
        const taken = new Set(children.map((child) => child.title.trim().toLowerCase()));
        const made: { id: string; key: string; title: string }[] = [];
        for (const title of body.titles) {
          const key = title.toLowerCase();
          if (taken.has(key)) continue;
          taken.add(key);
          const issue = await fileIssue(tx, auditActor(request), {
            user,
            workspaceId,
            projectId: parent.projectId,
            input: createIssueSchema.parse({ title, parentId: parent.id }),
          });
          made.push({ id: issue.id, key: issue.key, title: issue.title });
        }
        return { parent, created: made };
      });

      for (const issue of created) {
        await publishEvent(db, {
          type: 'issue.created',
          workspaceId,
          projectId: parent.projectId,
          issueId: issue.id,
          actorId: user.id,
        });
      }
      return { created, skipped: body.titles.length - created.length };
    },
  );
}
