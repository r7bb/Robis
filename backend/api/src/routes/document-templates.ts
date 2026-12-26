import {
  type Database,
  documents,
  documentTemplates,
  documentText,
  documentVisibleTo,
  loadDocument,
  publishEvent,
  recordAudit,
} from '@robis/database';
import {
  contracts,
  DOCUMENT_TEMPLATE_TEXT_MAX,
  DOCUMENT_TEMPLATES_MAX,
  isUuid,
  mayChangeTemplate,
} from '@robis/shared';
import { and, asc, count, eq } from 'drizzle-orm';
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
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { startDocument } from './documents.ts';

/** Templates a person may make or save in a minute: a few is plenty. */
const SAVES_PER_MINUTE = 10;

/** What a change sets: only the fields sent, a blank line on what it is for kept as none. */
function changesOf(body: { name?: string; description?: string | null; content?: string }) {
  return {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.description !== undefined ? { description: body.description || null } : {}),
    ...(body.content !== undefined ? { content: body.content } : {}),
  };
}

/**
 * Document templates: kept for the workspace, each the words a new text
 * document starts with. A document made from one is started by the same
 * code as any other, its words written into its first state, so the editor
 * opens on them. Permissions follow documents as issue templates follow
 * issues: guests read, whoever may start documents makes and uses them.
 */
export async function documentTemplateRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const saveLimit = rateLimit({
    name: 'document-template-save',
    limit: SAVES_PER_MINUTE,
    windowMs: 60_000,
  });

  async function templateIn(request: FastifyRequest, templateId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(templateId)) throw ApiError.notFound('Template not found');
    const [row] = await db
      .select()
      .from(documentTemplates)
      .where(
        and(eq(documentTemplates.id, templateId), eq(documentTemplates.workspaceId, workspaceId)),
      );
    if (!row) throw ApiError.notFound('Template not found');
    return row;
  }

  function assertMayChange(request: FastifyRequest, template: { createdBy: string | null }) {
    const { role } = currentMembership(request);
    if (!mayChangeTemplate(role, currentUser(request).id, template)) throw ApiError.forbidden();
  }

  /** Keep one more template, within the workspace's cap, written to the trail. */
  async function keep(
    request: FastifyRequest,
    values: { name: string; description: string | null; content: string },
    documentId?: string,
  ) {
    const { workspaceId } = currentMembership(request);
    const [kept] = await db
      .select({ n: count() })
      .from(documentTemplates)
      .where(eq(documentTemplates.workspaceId, workspaceId));
    if ((kept?.n ?? 0) >= DOCUMENT_TEMPLATES_MAX) {
      throw ApiError.badRequest(
        `A workspace keeps up to ${DOCUMENT_TEMPLATES_MAX} document templates`,
        'too_many_templates',
      );
    }
    return db.transaction(async (tx) => {
      const [row] = await tx
        .insert(documentTemplates)
        .values({ workspaceId, ...values, createdBy: currentUser(request).id })
        .returning();
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'document_template',
        entityId: row!.id,
        eventType: 'document_template.created',
        payload: { name: row!.name, ...(documentId ? { documentId } : {}) },
      });
      return row!;
    });
  }

  serve(
    app,
    contracts['documentTemplates.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const templates = await db
        .select()
        .from(documentTemplates)
        .where(eq(documentTemplates.workspaceId, workspaceId))
        .orderBy(asc(documentTemplates.name), asc(documentTemplates.createdAt));
      return { templates };
    },
  );

  serve(
    app,
    contracts['documentTemplates.create'],
    { preHandler: [requireAuth, saveLimit, requireMembership(db, 'project:create')] },
    async (request, { body }) => {
      const template = await keep(request, {
        name: body.name,
        description: body.description || null,
        content: body.content,
      });
      return { template };
    },
  );

  serve(
    app,
    contracts['documentTemplates.save'],
    { preHandler: [requireAuth, saveLimit, requireMembership(db, 'project:create')] },
    async (request, { params: { documentId }, body }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(documentId)) throw ApiError.notFound('Document not found');
      const [document] = await db
        .select({ id: documents.id, kind: documents.kind })
        .from(documents)
        .where(
          and(
            eq(documents.id, documentId),
            eq(documents.workspaceId, workspaceId),
            documentVisibleTo(currentUser(request).id),
          ),
        );
      if (!document) throw ApiError.notFound('Document not found');
      if (document.kind !== 'text') {
        throw ApiError.badRequest('Only a text document is kept as a template', 'not_text');
      }
      // As it reads now: the stored state and every edit since, as search and export read it.
      const content = documentText(await loadDocument(db, document.id));
      if (content.length > DOCUMENT_TEMPLATE_TEXT_MAX) {
        throw ApiError.badRequest(
          `A template holds up to ${DOCUMENT_TEMPLATE_TEXT_MAX} characters`,
          'too_long',
        );
      }
      const template = await keep(
        request,
        { name: body.name, description: body.description || null, content },
        document.id,
      );
      return { template };
    },
  );

  serve(
    app,
    contracts['documentTemplates.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:create')] },
    async (request, { params: { templateId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const before = await templateIn(request, templateId);
      assertMayChange(request, before);
      const template = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(documentTemplates)
          .set({ ...changesOf(body), updatedAt: new Date() })
          .where(eq(documentTemplates.id, before.id))
          .returning();
        // Removed by someone else a moment ago.
        if (!row) throw ApiError.notFound('Template not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document_template',
          entityId: row.id,
          eventType: 'document_template.updated',
          payload: {
            name: row.name,
            ...(before.name !== row.name ? { from: before.name } : {}),
            fields: Object.keys(body).sort(),
          },
        });
        return row;
      });
      return { template };
    },
  );

  serve(
    app,
    contracts['documentTemplates.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'project:create')] },
    async (request, { params: { templateId } }) => {
      const { workspaceId } = currentMembership(request);
      const template = await templateIn(request, templateId);
      assertMayChange(request, template);
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(documentTemplates)
          .where(eq(documentTemplates.id, template.id))
          .returning({ id: documentTemplates.id });
        // Removed by someone else a moment ago: theirs is the event.
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document_template',
          entityId: template.id,
          eventType: 'document_template.removed',
          payload: { name: template.name },
        });
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['documentTemplates.start'],
    { preHandler: [requireAuth, requireMembership(db, 'project:create')] },
    async (request, { params: { templateId }, body }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const template = await templateIn(request, templateId);

      return withIdempotency(db, request, reply, 201, async () => {
        const document = await db.transaction((tx) =>
          startDocument(tx, auditActor(request), {
            user,
            workspaceId,
            input: {
              title: body.title ?? template.name,
              kind: 'text',
              parentId: body.parentId ?? null,
              draft: body.draft ?? false,
            },
            text: template.content,
            templateId: template.id,
          }),
        );
        // A draft is nobody else's business until it is published.
        if (!document.draft) {
          await publishEvent(db, {
            type: 'document.created',
            workspaceId,
            documentId: document.id,
            actorId: user.id,
          });
        }
        return { document };
      });
    },
  );
}
