import {
  type AuditActor,
  type Database,
  documentLinks,
  documents,
  documentText,
  documentVisibleTo,
  documentWatchers,
  holdLock,
  loadDocument,
  minutes,
  projectRowVisibleTo,
  projects,
  publishEvent,
  recordAudit,
  seatOwnerOf,
  type Tx,
  textSnapshot,
} from '@robis/database';
import {
  type CreateDocumentInput,
  contracts,
  isUuid,
  parentOnPublish,
  seatToday,
} from '@robis/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { assertMinutesAllow, minutesOfDocument } from '../minutes/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { assertDocumentParentAllowed, boardMismatch, settleBoard } from './document-tree.ts';

/** Drafts one person may publish a minute: far more than anyone writes. */
const PUBLISHES_PER_MINUTE = 20;

/**
 * REST surface for documents: create, list, rename, move inside another,
 * delete, publish a draft, and a read-only plain-text view.
 *
 * A draft ("Only me") is its writer's alone: every lookup here adds
 * `documentVisibleTo`, so for anyone else, an admin included, it is not
 * found. While it is a draft its trail entries are `draft.*` and carry no
 * title, so neither a profile, the audit log nor a webhook names it; the
 * workspace hears of it when it is published.
 *
 * Approved minutes (O5) refuse a rename, a move and a delete here (409
 * minutes_approved), as the gateway and the database refuse their edits.
 *
 * The *content* deliberately does not go through here. Editing happens over the
 * WebSocket gateway, because a CRDT needs incremental updates against a live
 * replica -- a request/response endpoint would either force a full-document
 * round trip per keystroke or reintroduce the last-write-wins overwrite that
 * the CRDT exists to avoid.
 */
export async function documentRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const publishLimit = rateLimit({
    name: 'document-publish',
    limit: PUBLISHES_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['documents.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);

      const rows = await db
        .select(DOCUMENT_COLUMNS)
        .from(documents)
        .where(
          and(eq(documents.workspaceId, workspaceId), documentVisibleTo(currentUser(request).id)),
        )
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
    },
  );

  serve(
    app,
    contracts['documents.get'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);

      const document = await loadMeta(request, documentId);

      // Rendered text, for previews and anything that cannot speak CRDT. The
      // editor ignores this and syncs over the socket instead.
      const doc = await loadDocument(db, documentId);
      const [link] = await db
        .select({ documentId: documentLinks.documentId })
        .from(documentLinks)
        .where(
          and(eq(documentLinks.documentId, documentId), eq(documentLinks.workspaceId, workspaceId)),
        );

      const ownerSeat = await seatOwnerOf(db, workspaceId, document.ownerSeatId, seatToday());
      // Minutes (O5): approved, the page opens them read only.
      const minutes = await minutesOfDocument(db, workspaceId, documentId);
      return {
        document: {
          ...document,
          text: documentText(doc),
          sharedByLink: Boolean(link),
          ownerSeat,
          minutes,
        },
      };
    },
  );

  serve(
    app,
    contracts['documents.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { documentId }, body: input }) => {
      const { workspaceId } = currentMembership(request);

      const before = await loadMeta(request, documentId);

      /*
       * Metadata only. The text itself changes through the realtime gateway
       * as a stream of CRDT updates, which are their own durable log; an
       * audit event per keystroke would bury everything else in the trail.
       */
      const updated = await db.transaction(async (tx) => {
        // Approved minutes keep the title they were approved under (O5).
        await assertMinutesAllow(tx, workspaceId, documentId);
        const [row] = await tx
          .update(documents)
          .set({ ...input, updatedAt: new Date() })
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning(DOCUMENT_COLUMNS);

        if (!row) throw ApiError.notFound('Document not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: before.draft ? 'draft.updated' : 'document.updated',
          payload: before.draft
            ? { projectId: row.projectId }
            : { from: before.title, to: row.title, projectId: row.projectId },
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

      const before = await loadMeta(request, documentId);
      if (before.parentId === parentId) return { document: before };

      const moved = await db.transaction(async (tx) => {
        // Minutes stay at the top level, on no board, so no board's deletion takes them (O5).
        await assertMinutesAllow(tx, workspaceId, documentId, { staysPut: true });
        const place = parentId
          ? await assertDocumentParentAllowed(tx, {
              workspaceId,
              documentId,
              parentId,
              viewerId: currentUser(request).id,
              draft: before.draft,
            })
          : null;
        // A page under a board's document is that board's, and so are its own pages.
        await settleBoard(tx, { workspaceId, documentId, board: place?.projectId ?? null });
        const parentTitle = place?.title ?? null;

        // Where it sits, not what it says: the time it last changed stays put.
        const [row] = await tx
          .update(documents)
          .set({ parentId })
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning(DOCUMENT_COLUMNS);

        if (!row) throw ApiError.notFound('Document not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: before.draft ? 'draft.moved' : 'document.moved',
          payload: before.draft
            ? { projectId: row.projectId }
            : { title: row.title, parentId, to: parentTitle, projectId: row.projectId },
        });

        return row;
      });

      await tellIfNowPrivate(db, {
        workspaceId,
        from: before.projectId,
        to: moved.projectId,
        actorId: currentUser(request).id,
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

      const document = await loadMeta(request, documentId);

      // The update log goes with it via ON DELETE CASCADE; the pages inside
      // it stay, lifted to the top level by ON DELETE SET NULL.
      await db.transaction(async (tx) => {
        // Submitted and approved minutes are kept; draft minutes go first,
        // and may be drafted again (O5): their row holds the document.
        const draftMinutes = await assertMinutesAllow(tx, workspaceId, documentId);
        if (draftMinutes) {
          await tx
            .delete(minutes)
            .where(and(eq(minutes.id, draftMinutes.id), eq(minutes.workspaceId, workspaceId)));
        }
        const deleted = await tx
          .delete(documents)
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning({ id: documents.id });

        if (deleted.length === 0) throw ApiError.notFound('Document not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: document.draft ? 'draft.deleted' : 'document.deleted',
          payload: document.draft
            ? { projectId: document.projectId }
            : { title: document.title, projectId: document.projectId },
        });
      });

      return undefined;
    },
  );

  serve(
    app,
    contracts['documents.publish'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), publishLimit] },
    async (request, { params: { documentId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const before = await loadMeta(request, documentId);
      // Seen at all, a draft is the caller's own; published, there is nothing to do.
      if (!before.draft) return { document: before };

      const published = await db.transaction(async (tx) => {
        const place = await publishedPlace(tx, workspaceId, before.parentId);
        // As when it is made or moved: a page goes on its parent's board, no other.
        if (place.projectId && before.projectId && place.projectId !== before.projectId) {
          throw boardMismatch();
        }
        const [row] = await tx
          .update(documents)
          .set({
            draft: false,
            parentId: place.parentId,
            // Kept inside a board's document, it is that board's.
            projectId: before.projectId ?? place.projectId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(documents.id, documentId),
              eq(documents.workspaceId, workspaceId),
              eq(documents.createdBy, user.id),
              eq(documents.draft, true),
            ),
          )
          .returning(DOCUMENT_COLUMNS);
        // Published a moment ago, in another tab: as it is now.
        if (!row) return null;
        // The draft's own pages take its board too, or it is refused.
        await settleBoard(tx, { workspaceId, documentId, board: row.projectId });

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.published',
          payload: { title: row.title, projectId: row.projectId },
        });
        return row;
      });
      if (!published) return { document: await loadMeta(request, documentId) };

      await publishEvent(db, {
        type: 'document.created',
        workspaceId,
        documentId,
        actorId: user.id,
      });
      return { document: published };
    },
  );

  /**
   * Tenant-scoped metadata lookup, as the caller may see it: someone else's
   * draft is not found. See the note on `loadProject`.
   */
  async function loadMeta(request: FastifyRequest, documentId: string) {
    if (!isUuid(documentId)) throw ApiError.notFound('Document not found');
    const { workspaceId } = currentMembership(request);

    const [document] = await db
      .select(DOCUMENT_COLUMNS)
      .from(documents)
      .where(
        and(
          eq(documents.id, documentId),
          eq(documents.workspaceId, workspaceId),
          documentVisibleTo(currentUser(request).id),
        ),
      )
      .limit(1);

    if (!document) throw ApiError.notFound('Document not found');
    return document;
  }
}

/** What the API says of a document: never its editing state or its search copy. */
const DOCUMENT_COLUMNS = {
  id: documents.id,
  title: documents.title,
  kind: documents.kind,
  projectId: documents.projectId,
  parentId: documents.parentId,
  draft: documents.draft,
  ownerSeatId: documents.ownerSeatId,
  createdAt: documents.createdAt,
  updatedAt: documents.updatedAt,
};

/**
 * A page moved onto a private board is read by its people only from now
 * on: the gateways check every open copy again and close those whose
 * editor is not on it, and the board's people see it in their lists.
 */
async function tellIfNowPrivate(
  db: Database,
  move: { workspaceId: string; from: string | null; to: string | null; actorId: string },
) {
  const { workspaceId, from, to, actorId } = move;
  if (!to || to === from) return;
  const [board] = await db
    .select({ private: projects.private })
    .from(projects)
    .where(and(eq(projects.id, to), eq(projects.workspaceId, workspaceId)));
  if (!board?.private) return;
  await publishEvent(db, { type: 'board.access_changed', workspaceId, projectId: to, actorId });
}

/**
 * Where a draft sits once published: inside its parent if that is
 * published, else at the top level (`parentOnPublish`). The parent is held
 * under the tree's lock, so it cannot change between the read and the write.
 */
async function publishedPlace(
  tx: Tx,
  workspaceId: string,
  parentId: string | null,
): Promise<{ parentId: string | null; projectId: string | null }> {
  if (!parentId) return { parentId: null, projectId: null };
  await holdLock(tx, `doc-tree:${workspaceId}`);
  const [parent] = await tx
    .select({ id: documents.id, draft: documents.draft, projectId: documents.projectId })
    .from(documents)
    .where(and(eq(documents.id, parentId), eq(documents.workspaceId, workspaceId)))
    .for('share');
  const kept = parentOnPublish(parent ?? null);
  return { parentId: kept, projectId: kept ? (parent?.projectId ?? null) : null };
}

/**
 * Where a new document may go: inside a parent the person can see (a
 * draft's pages being drafts too), on a board of this workspace only, and
 * never as an agent's draft. Answers with its board: inside a board's
 * document, that board, and no other.
 */
async function assertPlaceAllowed(
  tx: Tx,
  {
    user,
    workspaceId,
    input,
    draft,
  }: {
    user: { id: string; kind: string };
    workspaceId: string;
    input: CreateDocumentInput;
    draft: boolean;
  },
): Promise<string | null> {
  // An agent works for the workspace: nothing it writes is hidden from it.
  if (draft && user.kind === 'agent') {
    throw ApiError.badRequest('An agent’s documents are for the workspace', 'agent_draft');
  }
  const parentBoard = input.parentId
    ? (
        await assertDocumentParentAllowed(tx, {
          workspaceId,
          documentId: null,
          parentId: input.parentId,
          viewerId: user.id,
          draft,
        })
      ).projectId
    : null;
  if (input.projectId && parentBoard && input.projectId !== parentBoard) throw boardMismatch();
  // A document only hangs off a board of its own workspace. The workspace
  // key (migration 0220) would refuse another's too, but only as a 500:
  // checked here first so it answers as a board that is not there.
  if (input.projectId) {
    const [board] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.id, input.projectId),
          eq(projects.workspaceId, workspaceId),
          // A private board they are not on is not there to write on.
          projectRowVisibleTo(user.id),
        ),
      );
    if (!board) throw ApiError.notFound('Board not found');
  }
  return input.projectId ?? parentBoard;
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
  const draft = input.draft ?? false;
  const projectId = await assertPlaceAllowed(tx, { user, workspaceId, input, draft });
  const [row] = await tx
    .insert(documents)
    .values({
      workspaceId,
      projectId,
      parentId,
      title: input.title,
      kind: input.kind ?? 'text',
      createdBy: user.id,
      draft,
      ...(text ? { snapshot: textSnapshot(text), searchText: text } : {}),
    })
    .returning(DOCUMENT_COLUMNS);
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
    eventType: draft ? 'draft.created' : 'document.created',
    // A draft's trail entry says only that one was started: never its title.
    payload: draft
      ? { projectId: row!.projectId }
      : {
          title: row!.title,
          projectId: row!.projectId,
          ...(parentId ? { parentId } : {}),
          ...(templateId ? { templateId } : {}),
        },
  });

  return row!;
}
