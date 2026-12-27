import { createHash } from 'node:crypto';
import { generateSessionToken } from '@robis/auth';
import {
  type Database,
  documentLinks,
  documents,
  documentText,
  documentVisibleTo,
  loadDocument,
  recordAudit,
  users,
  workspaces,
} from '@robis/database';
import {
  cleanPublicText,
  contracts,
  documentLinkPath,
  isDocumentLinkToken,
  isUuid,
  shareRefusal,
} from '@robis/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Share a document by link: an editor lets anyone with the address read it,
 * read only, without an account. The page shows the title, the text as it
 * reads now and when it last changed, and the workspace's name only if an
 * editor chose to; never comments, people or other documents. The address
 * holds 256 random bits; "Make a new link" replaces them and turning it off
 * deletes the row, so an old address answers not found at once. Search
 * engines are asked not to index it, and nothing is cached.
 */

/** Turning links on or anew, per person: far more than anyone shares. */
const CHANGES_PER_HOUR = 30;
/** Turning links off, per person: looser, so an admin can clear many at once. */
const REVOKES_PER_HOUR = 300;
/** Reads of one link a minute: plenty for people, little for a crawler. */
const READS_PER_LINK_PER_MINUTE = 600;
/** Reads from one network a minute, of any link: a busy office, not a scraper. */
const READS_PER_NETWORK_PER_MINUTE = 120;
/** Links the admins' list shows: far beyond a real workspace. */
const LINKS_LISTED = 500;
const HOUR_MS = 60 * 60 * 1000;

/** What the page's answer carries: kept by nobody on the way, never passed on, never indexed. */
const PUBLIC_PAGE_HEADERS = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

/** A live link's read bucket: a hash of its token, so the store never holds an address. */
const linkBucket = (token: string) =>
  `link|${createHash('sha256').update(token).digest('base64url').slice(0, 22)}`;

const shown = (row: { token: string; showWorkspace: boolean; createdAt: Date }) => ({
  path: documentLinkPath(row.token),
  showWorkspace: row.showWorkspace,
  createdAt: row.createdAt,
});

const REFUSALS = {
  draft: () =>
    ApiError.conflict(
      'Publish this draft to the workspace before sharing it outside',
      'draft_not_shared',
    ),
  whiteboard: () => ApiError.badRequest('Only a text document is shared by link', 'not_text'),
  privateBoard: () =>
    ApiError.conflict(
      'A document on a private board is for its people: it is not shared by link',
      'private_board',
    ),
} as const;

/** Why a document, read again under its lock, may not go on a link now. */
function refuseHeld(held: { draft: boolean; open: boolean } | undefined) {
  if (!held) throw ApiError.notFound('Document not found');
  if (held.draft) throw REFUSALS.draft();
  if (!held.open) throw REFUSALS.privateBoard();
}

/** True for a document on no private board: the only kind a public link may show. */
const onNoPrivateBoard = sql`not exists (
  select 1 from projects pl_ where pl_.id = ${documents.projectId} and pl_.private
)`;

export async function documentLinkRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changeLimit = rateLimit({
    name: 'document-link-change',
    limit: CHANGES_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const revokeLimit = rateLimit({
    name: 'document-link-revoke',
    limit: REVOKES_PER_HOUR,
    windowMs: HOUR_MS,
  });

  /** A document of this workspace the caller can see, or not found. */
  async function documentIn(request: FastifyRequest, documentId: string) {
    if (!isUuid(documentId)) throw ApiError.notFound('Document not found');
    const [row] = await db
      .select({
        id: documents.id,
        title: documents.title,
        kind: documents.kind,
        draft: documents.draft,
        projectId: documents.projectId,
        open: sql<boolean>`${onNoPrivateBoard}`,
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
    return row;
  }

  /** A link's address is a key to the document: a person may see it, never an agent. */
  function assertPerson(request: FastifyRequest) {
    if (currentUser(request).kind !== 'human') {
      throw ApiError.forbidden('A person shares a document, not an agent');
    }
  }

  /** A person with a confirmed address: speaking outside the workspace is not for an agent or a fresh account. */
  async function assertMayShare(request: FastifyRequest) {
    assertPerson(request);
    const user = currentUser(request);
    const [row] = await db
      .select({ verifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, user.id));
    if (!row?.verifiedAt) {
      throw ApiError.forbidden('Confirm your email address before sharing anything outside');
    }
  }

  /** The document, if it may go on a link; why not otherwise. */
  async function shareable(request: FastifyRequest, documentId: string) {
    await assertMayShare(request);
    const document = await documentIn(request, documentId);
    const refusal = shareRefusal(document);
    if (refusal) throw REFUSALS[refusal]();
    if (!document.open) throw REFUSALS.privateBoard();
    return document;
  }

  serve(
    app,
    contracts['documents.link'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { documentId } }) => {
      assertPerson(request);
      const document = await documentIn(request, documentId);
      const [row] = await db
        .select()
        .from(documentLinks)
        .where(eq(documentLinks.documentId, document.id));
      return { link: row ? shown(row) : null };
    },
  );

  serve(
    app,
    contracts['documents.share'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), changeLimit] },
    async (request, { params: { documentId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const document = await shareable(request, documentId);

      const row = await db.transaction(async (tx) => {
        // Held, so the document cannot be published, moved or go meanwhile.
        const [held] = await tx
          .select({
            id: documents.id,
            draft: documents.draft,
            open: sql<boolean>`${onNoPrivateBoard}`,
          })
          .from(documents)
          .where(and(eq(documents.id, document.id), eq(documents.workspaceId, workspaceId)))
          .for('share');
        refuseHeld(held);

        const [before] = await tx
          .select()
          .from(documentLinks)
          .where(eq(documentLinks.documentId, document.id))
          .for('update');
        const showWorkspace = body.showWorkspace ?? before?.showWorkspace ?? false;

        if (before) {
          // Already on: the address people have keeps working.
          if (before.showWorkspace === showWorkspace) return before;
          const [changed] = await tx
            .update(documentLinks)
            .set({ showWorkspace })
            .where(eq(documentLinks.documentId, document.id))
            .returning();
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'document',
            entityId: document.id,
            eventType: 'document.link_changed',
            payload: { title: document.title, projectId: document.projectId, showWorkspace },
          });
          return changed!;
        }

        const [made] = await tx
          .insert(documentLinks)
          .values({
            documentId: document.id,
            workspaceId,
            token: generateSessionToken(),
            showWorkspace,
            createdBy: currentUser(request).id,
          })
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: document.id,
          eventType: 'document.link_shared',
          // Never the address: the address is the secret.
          payload: { title: document.title, projectId: document.projectId, showWorkspace },
        });
        return made!;
      });
      return { link: shown(row) };
    },
  );

  serve(
    app,
    contracts['documents.renewLink'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), changeLimit] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const document = await shareable(request, documentId);
      const row = await db.transaction(async (tx) => {
        const [renewed] = await tx
          .update(documentLinks)
          .set({
            token: generateSessionToken(),
            createdBy: currentUser(request).id,
            createdAt: new Date(),
          })
          .where(
            and(
              eq(documentLinks.documentId, document.id),
              eq(documentLinks.workspaceId, workspaceId),
            ),
          )
          .returning();
        if (!renewed) throw ApiError.notFound('This document is not shared by link');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: document.id,
          eventType: 'document.link_renewed',
          payload: { title: document.title, projectId: document.projectId },
        });
        return renewed;
      });
      return { link: shown(row) };
    },
  );

  serve(
    app,
    contracts['documents.unshare'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update'), revokeLimit] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const document = await documentIn(request, documentId);
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(documentLinks)
          .where(
            and(
              eq(documentLinks.documentId, document.id),
              eq(documentLinks.workspaceId, workspaceId),
            ),
          )
          .returning({ documentId: documentLinks.documentId });
        if (gone.length === 0) throw ApiError.notFound('This document is not shared by link');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: document.id,
          eventType: 'document.link_revoked',
          payload: { title: document.title, projectId: document.projectId },
        });
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['documents.links'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update')] },
    async (request) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const rows = await db
        .select({
          documentId: documentLinks.documentId,
          title: documents.title,
          token: documentLinks.token,
          showWorkspace: documentLinks.showWorkspace,
          createdAt: documentLinks.createdAt,
          createdBy: users.name,
        })
        .from(documentLinks)
        .innerJoin(
          documents,
          and(
            eq(documents.id, documentLinks.documentId),
            eq(documents.workspaceId, workspaceId),
            // A link to a document on a private board the admin is not on is
            // a key to its words: listed only to the board's people.
            documentVisibleTo(currentUser(request).id),
          ),
        )
        .leftJoin(users, eq(users.id, documentLinks.createdBy))
        .where(eq(documentLinks.workspaceId, workspaceId))
        .orderBy(desc(documentLinks.createdAt))
        .limit(LINKS_LISTED);
      return {
        links: rows.map(({ token, ...row }) => ({
          ...row,
          path: documentLinkPath(token),
          createdBy: row.createdBy ?? null,
        })),
      };
    },
  );

  /*
   * The page's words, for the web app's server to render. Counted twice:
   * per network, as the web app passes on the reader's address, so one
   * network cannot sweep links; and per link once the lookup is done, a
   * live link in its own bucket under a hash, every miss (malformed, made
   * up or turned off) in one shared bucket, so guessing can neither add
   * rows to the store nor slow a real page. Every miss is the same not
   * found, and a malformed token never reaches the database.
   */
  const perNetwork = rateLimit({
    name: 'document-link-network',
    limit: READS_PER_NETWORK_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => `network:${networkOf(request.ip)}`,
  });
  const readLimit = rateLimit({
    name: 'document-link-read',
    limit: READS_PER_LINK_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => (request as FastifyRequest & { linkBucket?: string }).linkBucket ?? 'miss',
  });
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) => {
    (request as FastifyRequest & { linkBucket?: string }).linkBucket = bucket;
    return readLimit.call(app, request, reply, () => undefined);
  };
  const notFound = () => ApiError.notFound('No such page');

  serve(
    app,
    contracts['publicDocuments.read'],
    { preHandler: [perNetwork] },
    async (request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_PAGE_HEADERS);
      if (!isDocumentLinkToken(token)) {
        await countRead(request, reply, 'miss');
        throw notFound();
      }
      const [row] = await db
        .select({
          id: documents.id,
          title: documents.title,
          kind: documents.kind,
          draft: documents.draft,
          updatedAt: documents.updatedAt,
          showWorkspace: documentLinks.showWorkspace,
          workspaceName: workspaces.name,
        })
        .from(documentLinks)
        .innerJoin(
          documents,
          and(
            eq(documents.id, documentLinks.documentId),
            eq(documents.workspaceId, documentLinks.workspaceId),
            // Moved onto a private board since: the link shows nothing.
            onNoPrivateBoard,
          ),
        )
        .innerJoin(workspaces, eq(workspaces.id, documentLinks.workspaceId))
        .where(eq(documentLinks.token, token));
      // Never a draft or a whiteboard, whatever the row says.
      if (!row || shareRefusal(row)) {
        await countRead(request, reply, 'miss');
        throw notFound();
      }
      await countRead(request, reply, linkBucket(token));
      const text = documentText(await loadDocument(db, row.id));
      return {
        // As a release page's words are: nothing hidden, nothing turned around.
        title: cleanPublicText(row.title).replace(/\n+/g, ' '),
        text: cleanPublicText(text),
        updatedAt: row.updatedAt,
        workspaceName: row.showWorkspace ? row.workspaceName : null,
      };
    },
  );
}
