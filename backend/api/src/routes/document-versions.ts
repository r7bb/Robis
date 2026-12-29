import {
  type Database,
  documents,
  documentText,
  documentVersions,
  documentVisibleTo,
  type Executor,
  loadDocument,
  publishDocumentUpdate,
  recordAudit,
  recordVersion,
  restoreVersion,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { assertMinutesAllow } from '../minutes/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** How much of a version the list shows. */
const PREVIEW_LENGTH = 160;
/** Versions a person may keep by hand in a minute (each before a restore). */
const KEEPS_PER_MINUTE = 10;
/** Versions a person may restore in a minute. */
const RESTORES_PER_MINUTE = 10;
/**
 * Who told the gateways of a restored version's edit: never one of them,
 * so each gateway with the document open passes it on.
 */
const API_INSTANCE = `api:${crypto.randomUUID()}`;

/**
 * History: the versions the live gateway kept of a document, for anyone who
 * may read it. Restore this version (Rewind, R6), for whoever may edit it,
 * writes a version's words into the document as one edit everyone editing
 * sees, and keeps them as a new version after the words they replace, so a
 * restore can be undone the same way; no version is removed or changed,
 * and it is written to the audit trail.
 */
export async function documentVersionRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const keepLimit = rateLimit({ name: 'document-keep', limit: KEEPS_PER_MINUTE, windowMs: 60_000 });
  const restoreLimit = rateLimit({
    name: 'document-restore',
    limit: RESTORES_PER_MINUTE,
    windowMs: 60_000,
  });

  /** The document, in the caller's workspace and seen by them (someone else's draft is not), or a 404. */
  async function assertDocument(request: FastifyRequest, documentId: string, from: Executor = db) {
    if (!isUuid(documentId)) throw ApiError.notFound('Document not found');
    const [row] = await from
      .select({ id: documents.id, title: documents.title })
      .from(documents)
      .where(
        and(
          eq(documents.id, documentId),
          eq(documents.workspaceId, currentMembership(request).workspaceId),
          documentVisibleTo(currentUser(request).id),
        ),
      );
    if (!row) throw ApiError.notFound('Document not found');
    return row;
  }

  serve(
    app,
    contracts['documents.versions'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId } }) => {
      await assertDocument(request, documentId);
      const rows = await db
        .select({
          id: documentVersions.id,
          createdAt: documentVersions.createdAt,
          preview: sql<string>`left(${documentVersions.text}, ${PREVIEW_LENGTH})`,
          length: sql<number>`length(${documentVersions.text})::int`,
        })
        .from(documentVersions)
        .where(eq(documentVersions.documentId, documentId))
        .orderBy(desc(documentVersions.createdAt));
      return { versions: rows };
    },
  );

  serve(
    app,
    contracts['documents.keepVersion'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), keepLimit] },
    async (request, { params: { documentId } }) => {
      await assertDocument(request, documentId);
      // As the server holds it now: what everyone sees, not what one tab says.
      const text = documentText(await loadDocument(db, documentId));
      const kept = await recordVersion(db, documentId, text, new Date(), { whatever: true });
      return { kept };
    },
  );

  serve(
    app,
    contracts['documents.restoreVersion'],
    {
      preHandler: [requireAuth, requireMembership(db, 'project:update'), restoreLimit],
    },
    async (request, { params: { documentId, versionId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = auditActor(request);
      const restored = await db.transaction(async (tx) => {
        const { title } = await assertDocument(request, documentId, tx);
        // Approved minutes change only by a correcting motion (O5).
        await assertMinutesAllow(tx, workspaceId, documentId);
        if (!isUuid(versionId)) throw ApiError.notFound('Version not found');
        // An agent's edit names no person, as at the live gateway: it records itself.
        const authorId = actor.kind === 'human' ? actor.id : null;
        const outcome = await restoreVersion(tx, documentId, versionId, authorId);
        if (outcome.kind === 'missing') throw ApiError.notFound('Version not found');
        if (outcome.kind === 'same') {
          throw ApiError.conflict('The document already reads this way', 'version_current');
        }
        // Told on commit: a gateway with the document open passes the edit to its editors.
        await publishDocumentUpdate(tx, { documentId, seq: outcome.seq, instanceId: API_INSTANCE });
        await recordAudit(tx, actor, {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.version_restored',
          // Which version and when, never its words.
          payload: {
            title,
            versionId: outcome.from.id,
            versionAt: outcome.from.createdAt.toISOString(),
            newVersionId: outcome.version.id,
            keptBefore: outcome.keptBefore,
          },
        });
        return outcome;
      });
      return { version: restored.version, kept: restored.keptBefore };
    },
  );

  serve(
    app,
    contracts['documents.version'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId, versionId } }) => {
      await assertDocument(request, documentId);
      if (!isUuid(versionId)) throw ApiError.notFound('Version not found');
      const [version] = await db
        .select({
          id: documentVersions.id,
          createdAt: documentVersions.createdAt,
          text: documentVersions.text,
        })
        .from(documentVersions)
        .where(
          and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, documentId)),
        );
      if (!version) throw ApiError.notFound('Version not found');
      return { version };
    },
  );
}
