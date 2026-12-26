import {
  type AuditActor,
  type Database,
  documents,
  documentText,
  documentWatchers,
  loadDocument,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
  textSnapshot,
} from '@robis/database';
import { type CreateDocumentInput, contracts, isUuid } from '@robis/shared';
import { and, desc, eq } from 'drizzle-orm';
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
import { assertDocumentParentAllowed } from './document-tree.ts';

/**
 * REST surface for documents: create, list, rename, move inside another,
 * delete, and a read-only plain-text view.
 *
 * The *content* deliberately does not go through here. Editing happens over the
 * WebSocket gateway, because a CRDT needs incremental updates against a live
 * replica -- a request/response endpoint would either force a full-document
 * round trip per keystroke or reintroduce the last-write-wins overwrite that
 * the CRDT exists to avoid.
 */
export async function documentRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['documents.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);

      const rows = await db
        .select({
          id: documents.id,
          title: documents.title,
          kind: documents.kind,
          projectId: documents.projectId,
          parentId: documents.parentId,
          createdAt: documents.createdAt,
          updatedAt: documents.updatedAt,
        })
        .from(documents)
        .where(eq(documents.workspaceId, workspaceId))
        .orderBy(desc(documents.updatedAt));

      return { documents: rows };
    },
  );

  serve(
    app,
    contracts['documents.create'],
    { preHandler: [requireAuth, requireMembership(db, 'project:create')] },
    async (request, { body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const document = await db.transaction((tx) =>
        startDocument(tx, auditActor(request), { user, workspaceId, input }),
      );

      await publishEvent(db, {
        type: 'document.created',
        workspaceId,
        documentId: document.id,
        actorId: user.id,
      });

      return { document };
    },
  );

  serve(
    app,
    contracts['documents.get'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);

      const document = await loadMeta(workspaceId, documentId);

      // Rendered text, for previews and anything that cannot speak CRDT. The
      // editor ignores this and syncs over the socket instead.
      const doc = await loadDocument(db, documentId);

      return { document: { ...document, text: documentText(doc) } };
    },
  );

  serve(
    app,
    contracts['documents.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { documentId }, body: input }) => {
      const { workspaceId } = currentMembership(request);

      const before = await loadMeta(workspaceId, documentId);

      /*
       * Metadata only. The text itself changes through the realtime gateway
       * as a stream of CRDT updates, which are their own durable log; an
       * audit event per keystroke would bury everything else in the trail.
       */
      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(documents)
          .set({ ...input, updatedAt: new Date() })
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning();

        if (!row) throw ApiError.notFound('Document not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.updated',
          payload: { from: before.title, to: row.title },
        });

        return row;
      });

      return { document: updated };
    },
  );

  serve(
    app,
    contracts['documents.move'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { documentId }, body: { parentId } }) => {
      const { workspaceId } = currentMembership(request);

      const before = await loadMeta(workspaceId, documentId);
      if (before.parentId === parentId) return { document: before };

      const moved = await db.transaction(async (tx) => {
        const parentTitle = parentId
          ? await assertDocumentParentAllowed(tx, { workspaceId, documentId, parentId })
          : null;

        // Where it sits, not what it says: the time it last changed stays put.
        const [row] = await tx
          .update(documents)
          .set({ parentId })
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning();

        if (!row) throw ApiError.notFound('Document not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.moved',
          payload: { title: row.title, parentId, to: parentTitle },
        });

        return row;
      });

      return { document: moved };
    },
  );

  serve(
    app,
    contracts['documents.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'project:delete')] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);

      const document = await loadMeta(workspaceId, documentId);

      // The update log goes with it via ON DELETE CASCADE; the pages inside
      // it stay, lifted to the top level by ON DELETE SET NULL.
      await db.transaction(async (tx) => {
        const deleted = await tx
          .delete(documents)
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning({ id: documents.id });

        if (deleted.length === 0) throw ApiError.notFound('Document not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.deleted',
          payload: { title: document.title },
        });
      });

      return undefined;
    },
  );

  /** Tenant-scoped metadata lookup. See the note on `loadProject`. */
  async function loadMeta(workspaceId: string, documentId: string) {
    if (!isUuid(documentId)) throw ApiError.notFound('Document not found');

    const [document] = await db
      .select({
        id: documents.id,
        title: documents.title,
        kind: documents.kind,
        projectId: documents.projectId,
        parentId: documents.parentId,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
      .limit(1);

    if (!document) throw ApiError.notFound('Document not found');
    return document;
  }
}

/**
 * Start a document, in the transaction given: inside its parent if one is
 * given (checked as a move would be), followed by whoever started it, and
 * written to the audit trail. With `text`, it starts with those words in
 * it, as the editor keeps them, and searchable at once. The caller tells
 * the workspace once the transaction is done.
 */
export async function startDocument(
  tx: Tx,
  actor: AuditActor,
  {
    user,
    workspaceId,
    input,
    text,
    templateId,
  }: {
    user: { id: string; kind: string };
    workspaceId: string;
    input: CreateDocumentInput;
    /** The words it starts with, for a document made from a template. */
    text?: string;
    /** The template it was made from, for the audit trail. */
    templateId?: string;
  },
) {
  const parentId = input.parentId ?? null;
  if (parentId) {
    await assertDocumentParentAllowed(tx, { workspaceId, documentId: null, parentId });
  }
  // The foreign key alone would take any board, another workspace's too:
  // a document only hangs off a board of its own workspace.
  if (input.projectId) {
    const [board] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, input.projectId), eq(projects.workspaceId, workspaceId)));
    if (!board) throw ApiError.notFound('Board not found');
  }
  const [row] = await tx
    .insert(documents)
    .values({
      workspaceId,
      projectId: input.projectId ?? null,
      parentId,
      title: input.title,
      kind: input.kind ?? 'text',
      createdBy: user.id,
      ...(text ? { snapshot: textSnapshot(text), searchText: text } : {}),
    })
    .returning({
      id: documents.id,
      title: documents.title,
      kind: documents.kind,
      projectId: documents.projectId,
      parentId: documents.parentId,
      createdAt: documents.createdAt,
      updatedAt: documents.updatedAt,
    });
  // Whoever starts a document follows it, to hear of the comments on it.
  if (user.kind !== 'agent') {
    await tx
      .insert(documentWatchers)
      .values({ documentId: row!.id, userId: user.id, workspaceId })
      .onConflictDoNothing();
  }

  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'document',
    entityId: row!.id,
    eventType: 'document.created',
    payload: {
      title: row!.title,
      ...(parentId ? { parentId } : {}),
      ...(templateId ? { templateId } : {}),
    },
  });

  return row!;
}
