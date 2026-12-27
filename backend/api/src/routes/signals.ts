import { type Database, issues, issueVisibleTo, projects, publishEvent } from '@robis/database';
import { contracts, createIssueSchema } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { type Gathered, gatherTheme, targetIsDuplicate } from '../signals/gather.ts';
import { readSignals } from '../signals/themes.ts';
import type { SuggestionClient } from '../suggestions.ts';
import { fileIssue } from './issues.ts';
import { loadProject } from './projects.ts';
import { goesToTriage } from './triage-rules.ts';

/**
 * Reads a person may make in a minute: each groups up to a few thousand
 * requests and may ask the ML service, so a page and its refreshes fit and
 * a loop does not.
 */
const READS_PER_MINUTE = 30;

/** Themes gathered onto an issue in a minute: each may list dozens of customers. */
const GATHERS_PER_MINUTE = 10;

/**
 * Signals: customer requests grouped by what they are about. Anyone who
 * reads issues reads the themes, as they read the customers; gathering a
 * theme onto an issue takes the right to change it, and onto a new one the
 * right to file it.
 */
export async function signalRoutes(
  app: FastifyInstance,
  opts: { db: Database; suggestions: SuggestionClient },
) {
  const { db, suggestions } = opts;
  const gatherLimit = rateLimit({
    name: 'signals-gather',
    limit: GATHERS_PER_MINUTE,
    windowMs: 60_000,
  });

  /** The issue a theme is gathered onto: in this workspace, and not itself a copy. */
  async function targetIn(workspaceId: string, issueId: string, viewerId: string) {
    const [row] = await db
      .select({ id: issues.id, projectId: issues.projectId, duplicateOfId: issues.duplicateOfId })
      .from(issues)
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.workspaceId, workspaceId),
          issueVisibleTo(viewerId, issues.id),
        ),
      );
    if (!row) throw ApiError.notFound('Issue not found');
    // Checked again, held, inside the gathering's transaction.
    if (row.duplicateOfId) throw targetIsDuplicate();
    return { id: row.id, projectId: row.projectId };
  }

  /** The issue as the answer names it. */
  async function named(workspaceId: string, issueId: string) {
    const [row] = await db
      .select({
        id: issues.id,
        number: issues.number,
        title: issues.title,
        projectId: issues.projectId,
        projectKey: projects.key,
      })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
    if (!row) throw ApiError.notFound('Issue not found');
    return {
      id: row.id,
      key: `${row.projectKey}-${row.number}`,
      title: row.title,
      projectId: row.projectId,
    };
  }

  /** Each changed issue's board and page hears of it. */
  async function tell(request: FastifyRequest, changed: Gathered['changed']) {
    const { workspaceId } = currentMembership(request);
    const actorId = currentUser(request).id;
    for (const issue of changed) {
      await publishEvent(db, {
        type: 'issue.updated',
        workspaceId,
        projectId: issue.projectId,
        issueId: issue.id,
        actorId,
      });
    }
  }

  serve(
    app,
    contracts['signals.list'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'issue:read'),
        rateLimit({ name: 'signals-read', limit: READS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      return readSignals(db, suggestions, {
        workspaceId,
        viewerId: currentUser(request).id,
        projectId: query.projectId,
        context: { requestId: request.id },
      });
    },
  );

  serve(
    app,
    contracts['signals.link'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), gatherLimit] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const target = await targetIn(workspaceId, body.issueId, currentUser(request).id);
      const { changed, ...done } = await db.transaction((tx) =>
        gatherTheme(tx, auditActor(request), {
          workspaceId,
          userId: currentUser(request).id,
          target,
          memberIds: body.issueIds,
        }),
      );
      await tell(request, changed);
      return { issue: await named(workspaceId, target.id), ...done };
    },
  );

  serve(
    app,
    contracts['signals.createIssue'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:create'), gatherLimit] },
    async (request, { body }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, body.projectId, currentUser(request).id);
      if (project.archived) throw ApiError.notFound('Project not found');
      const toTriage = goesToTriage(project, {
        kind: user.kind,
        viaToken: Boolean(request.personalToken || request.agentToken),
        asked: false,
      });
      return withIdempotency(db, request, reply, 201, async () => {
        const { issue, gathered } = await db.transaction(async (tx) => {
          const filed = await fileIssue(tx, auditActor(request), {
            user,
            workspaceId,
            projectId: project.id,
            input: createIssueSchema.parse({ title: body.title }),
            toTriage,
          });
          const target = { id: filed.id, projectId: project.id };
          const done = await gatherTheme(tx, auditActor(request), {
            workspaceId,
            userId: user.id,
            target,
            memberIds: body.issueIds,
          });
          return { issue: filed, gathered: done };
        });
        await publishEvent(db, {
          type: 'issue.created',
          workspaceId,
          projectId: project.id,
          issueId: issue.id,
          actorId: user.id,
        });
        const { changed, ...done } = gathered;
        await tell(
          request,
          changed.filter((one) => one.id !== issue.id),
        );
        return shape(contracts['signals.createIssue'], {
          issue: { id: issue.id, key: issue.key, title: issue.title, projectId: project.id },
          ...done,
        });
      });
    },
  );
}
