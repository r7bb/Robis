import {
  boardTemplates,
  type Database,
  holdLock,
  issueLabels,
  issues,
  pgErrorCode,
  recordAudit,
} from '@robis/database';
import {
  BOARD_TEMPLATE_ISSUES_MAX,
  BOARD_TEMPLATES_MAX,
  CLOSED_STATUSES,
  can,
  contracts,
  isUuid,
} from '@robis/shared';
import { and, asc, count, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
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
import { loadProject } from './projects.ts';

type Saved = typeof boardTemplates.$inferSelect;

/** Saves a person may make in a minute: a few is plenty. */
const SAVES_PER_MINUTE = 10;

/** A template as the API shows it: how many issues, not the issues. */
const shown = (row: Saved) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  issueCount: row.issues.length,
  triageEnabled: row.triageEnabled,
  createdBy: row.createdBy,
  createdAt: row.createdAt,
});

/**
 * Board templates: a board's open issues and its triage setting, saved for
 * new boards to start from. Whoever may make boards saves them; whoever
 * saved one, or an admin, removes it.
 */
export async function boardTemplateRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['boardTemplates.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      // The count, not the issues: a template's issues are read only to use it.
      const rows = await db
        .select({
          id: boardTemplates.id,
          name: boardTemplates.name,
          description: boardTemplates.description,
          issueCount: sql<number>`jsonb_array_length(${boardTemplates.issues})`,
          triageEnabled: boardTemplates.triageEnabled,
          createdBy: boardTemplates.createdBy,
          createdAt: boardTemplates.createdAt,
        })
        .from(boardTemplates)
        .where(eq(boardTemplates.workspaceId, workspaceId))
        .orderBy(asc(boardTemplates.name));
      return { templates: rows };
    },
  );

  serve(
    app,
    contracts['boardTemplates.save'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'board-template-save', limit: SAVES_PER_MINUTE, windowMs: 60_000 }),
        requireMembership(db, 'project:create'),
      ],
    },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      // A template is the whole workspace's: a private board's issues would leave it.
      if (project.private) {
        throw ApiError.badRequest('A private board cannot be kept as a template', 'private_board');
      }
      // Open work on the board itself, oldest first: not done or canceled,
      // and not still waiting in triage.
      const open = await db
        .select({
          id: issues.id,
          title: issues.title,
          description: issues.description,
          priority: issues.priority,
        })
        .from(issues)
        .where(
          and(
            eq(issues.projectId, project.id),
            notInArray(issues.status, [...CLOSED_STATUSES]),
            isNull(issues.triageEnteredAt),
          ),
        )
        .orderBy(asc(issues.number))
        .limit(BOARD_TEMPLATE_ISSUES_MAX + 1);
      if (open.length > BOARD_TEMPLATE_ISSUES_MAX) {
        throw ApiError.badRequest(
          `A template keeps up to ${BOARD_TEMPLATE_ISSUES_MAX} issues; this board has more open`,
          'board_too_big',
        );
      }
      const labelled = open.length
        ? await db
            .select({ issueId: issueLabels.issueId, labelId: issueLabels.labelId })
            .from(issueLabels)
            .where(
              inArray(
                issueLabels.issueId,
                open.map((issue) => issue.id),
              ),
            )
        : [];
      const labelsOf = (id: string) =>
        labelled.filter((row) => row.issueId === id).map((row) => row.labelId);
      try {
        const template = await db.transaction(async (tx) => {
          // One save at a time per workspace, so the limit holds however many arrive at once.
          await holdLock(tx, `board_templates:${workspaceId}`);
          const [kept] = await tx
            .select({ n: count() })
            .from(boardTemplates)
            .where(eq(boardTemplates.workspaceId, workspaceId));
          if ((kept?.n ?? 0) >= BOARD_TEMPLATES_MAX) {
            throw ApiError.badRequest(
              `A workspace keeps up to ${BOARD_TEMPLATES_MAX} board templates`,
              'too_many_board_templates',
            );
          }
          const [row] = await tx
            .insert(boardTemplates)
            .values({
              workspaceId,
              name: body.name,
              description: body.description || null,
              issues: open.map((issue) => ({
                title: issue.title,
                description: issue.description,
                priority: issue.priority,
                labelIds: labelsOf(issue.id),
              })),
              triageEnabled: project.triageEnabled,
              createdBy: currentUser(request).id,
            })
            .returning();
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'board_template',
            entityId: row!.id,
            eventType: 'board_template.created',
            payload: { name: row!.name, issues: open.length },
          });
          return row!;
        });
        return { template: shown(template) };
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          throw ApiError.conflict('A board template already has that name', 'board_template_name');
        }
        throw error;
      }
    },
  );

  serve(
    app,
    contracts['boardTemplates.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'project:create')] },
    async (request, { params: { templateId } }) => {
      const { workspaceId, role } = currentMembership(request);
      if (!isUuid(templateId)) throw ApiError.notFound('Board template not found');
      const [template] = await db
        .select()
        .from(boardTemplates)
        .where(and(eq(boardTemplates.id, templateId), eq(boardTemplates.workspaceId, workspaceId)));
      if (!template) throw ApiError.notFound('Board template not found');
      if (template.createdBy !== currentUser(request).id && !can(role, 'project:delete')) {
        throw ApiError.forbidden();
      }
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(boardTemplates)
          .where(eq(boardTemplates.id, template.id))
          .returning({ id: boardTemplates.id });
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'board_template',
          entityId: template.id,
          eventType: 'board_template.removed',
          payload: { name: template.name },
        });
      });
      return undefined;
    },
  );
}
