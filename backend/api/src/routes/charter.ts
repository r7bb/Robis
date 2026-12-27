import {
  askTeamToAgree,
  charterAgreements,
  charterOf,
  charterPeople,
  currentCharterVersion,
  type Database,
  documents,
  documentVisibleTo,
  type Executor,
  recordAudit,
  users,
  workspaceCharters,
} from '@robis/database';
import { agreementIsCurrent, can, contracts, isUuid, mayAgreeToCharter } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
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
import { rateLimit } from '../plugins/rate-limit.ts';

/** Charter changes and agreements one person makes in a minute: a few is plenty. */
const WRITES_PER_MINUTE = 20;

type Doc = { id: string; title: string; kind: string; draft: boolean; projectId: string | null };

/** The document, in the caller's workspace and seen by them, or a 404. */
async function documentIn(db: Database, request: FastifyRequest, documentId: string) {
  if (!isUuid(documentId)) throw ApiError.notFound('Document not found');
  const [row] = await db
    .select({
      id: documents.id,
      title: documents.title,
      kind: documents.kind,
      draft: documents.draft,
      projectId: documents.projectId,
    })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.workspaceId, currentMembership(request).workspaceId),
        documentVisibleTo(currentUser(request).id),
      ),
    );
  if (!row) throw ApiError.notFound('Document not found');
  return row as Doc;
}

/** Who chose the charter, by name; null once they have left Robis. */
async function nameOf(db: Executor, userId: string | null) {
  if (!userId) return null;
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return row?.name ?? null;
}

/**
 * The charter as this reader sees it from a document: null unless the
 * document is the workspace's charter, else its words' version as the
 * server holds them now, and where everyone asked stands.
 */
async function charterState(db: Database, request: FastifyRequest, doc: Doc) {
  const { workspaceId, role } = currentMembership(request);
  const user = currentUser(request);
  const mayChoose = can(role, 'workspace:update') && user.kind !== 'agent';
  const mayAgree = mayAgreeToCharter(role, user.kind);
  const row = await charterOf(db, workspaceId);
  if (!row || row.documentId !== doc.id) return { charter: null, mayChoose, mayAgree };
  const [version, people, chosenByName] = await Promise.all([
    currentCharterVersion(db, doc.id),
    charterPeople(db, workspaceId, doc.id),
    nameOf(db, row.chosenBy),
  ]);
  return {
    charter: {
      documentId: doc.id,
      title: doc.title,
      version,
      chosenAt: row.chosenAt,
      chosenByName,
      askedAt: row.askedAt,
      people,
    },
    mayChoose,
    mayAgree,
  };
}

/**
 * The team charter (D4). Anyone who reads a document reads whether it is
 * the charter and who has agreed to it; an admin chooses the charter or
 * stops using one; a person in the team agrees to its words as they read
 * them. Guests and agents never agree (`charter:agree`, withheld from
 * agents). Every query is held to the caller's workspace.
 */
export async function charterRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'charter', limit: WRITES_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['charter.get'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId } }) =>
      charterState(db, request, await documentIn(db, request, documentId)),
  );

  serve(
    app,
    contracts['charter.choose'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update'), limited] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const doc = await documentIn(db, request, documentId);
      if (doc.kind !== 'text') {
        throw ApiError.badRequest('A charter is a text document', 'not_text');
      }
      if (doc.draft) {
        throw ApiError.badRequest('Publish the document before making it the charter', 'draft');
      }
      const version = await currentCharterVersion(db, doc.id);
      const chosen = await db.transaction(async (tx) => {
        const before = await charterOf(tx, workspaceId);
        if (before?.documentId === doc.id) return false;
        const now = new Date();
        const values = {
          documentId: doc.id,
          chosenBy: user.id,
          chosenAt: now,
          askedVersion: version,
          askedAt: now,
          checkedAt: now,
        };
        await tx
          .insert(workspaceCharters)
          .values({ workspaceId, ...values })
          .onConflictDoUpdate({ target: workspaceCharters.workspaceId, set: values });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: doc.id,
          eventType: 'charter.chosen',
          payload: {
            title: doc.title,
            projectId: doc.projectId,
            version,
            ...(before ? { replaces: before.documentId } : {}),
          },
        });
        return true;
      });
      if (chosen) {
        try {
          await askTeamToAgree(db, {
            workspaceId,
            documentId: doc.id,
            title: doc.title,
            version,
            change: 'chosen',
            actorId: user.id,
          });
        } catch (error) {
          // Chosen and recorded; a notice that failed is logged, not a failed choice.
          request.log.warn({ err: error, documentId: doc.id }, 'charter notices not sent');
        }
      }
      return charterState(db, request, doc);
    },
  );

  serve(
    app,
    contracts['charter.clear'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update'), limited] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const doc = await documentIn(db, request, documentId);
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(workspaceCharters)
          .where(
            and(
              eq(workspaceCharters.workspaceId, workspaceId),
              eq(workspaceCharters.documentId, doc.id),
            ),
          )
          .returning({ documentId: workspaceCharters.documentId });
        if (gone.length === 0) throw ApiError.notFound('This document is not the team charter');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: doc.id,
          eventType: 'charter.cleared',
          payload: { title: doc.title, projectId: doc.projectId },
        });
      });
      return charterState(db, request, doc);
    },
  );

  serve(
    app,
    contracts['charter.agree'],
    { preHandler: [requireAuth, requireMembership(db, 'charter:agree'), limited] },
    async (request, { params: { documentId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const doc = await documentIn(db, request, documentId);
      const row = await charterOf(db, workspaceId);
      if (row?.documentId !== doc.id) {
        throw ApiError.notFound('This document is not the team charter');
      }
      const version = await currentCharterVersion(db, doc.id);
      if (body.version !== version) {
        throw ApiError.conflict(
          'The charter changed while you were reading it. Read it again, then agree.',
          'charter_changed',
        );
      }
      await db.transaction(async (tx) => {
        const [mine] = await tx
          .select({ version: charterAgreements.documentVersion })
          .from(charterAgreements)
          .where(
            and(
              eq(charterAgreements.documentId, doc.id),
              eq(charterAgreements.userId, user.id),
              eq(charterAgreements.workspaceId, workspaceId),
            ),
          );
        // Already agreed to these words: nothing new to record.
        if (agreementIsCurrent(mine?.version, version)) return;
        const agreedAt = new Date();
        await tx
          .insert(charterAgreements)
          .values({ workspaceId, documentId: doc.id, userId: user.id, documentVersion: version })
          .onConflictDoUpdate({
            target: [charterAgreements.documentId, charterAgreements.userId],
            set: { documentVersion: version, agreedAt },
          });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: doc.id,
          eventType: 'charter.agreed',
          payload: {
            title: doc.title,
            projectId: doc.projectId,
            version,
            ...(mine ? { again: true } : {}),
          },
        });
      });
      return charterState(db, request, doc);
    },
  );
}
