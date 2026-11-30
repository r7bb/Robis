import { generateSessionToken } from '@robis/auth';
import { type Database, recordAudit, releasePublications, releases, users } from '@robis/database';
import {
  cleanPublicText,
  contracts,
  isUuid,
  PUBLIC_NOTES_MAX,
  PUBLIC_TITLE_MAX,
  publicDraftFrom,
  publicTextProblem,
} from '@robis/shared';
import { and, count, eq } from 'drizzle-orm';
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

/**
 * Public release notes: an admin puts a shipped release's notes on a page
 * anyone with its address can read, without an account. What the page says
 * is chosen and edited first, and kept apart from the team's own notes; the
 * address holds 256 random bits; taking the page down deletes it, so the
 * address answers not found at once. Plain text only, no web addresses, and
 * search engines are asked not to index it.
 */

/** The shape of every token `generateSessionToken` makes: 32 bytes, base64url. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
/** Publishing and editing, per admin: far more than a team ships. */
const PUBLISHES_PER_HOUR = 20;
/** Pages one workspace may have up at once. */
const PUBLICATIONS_MAX = 200;
/** Reads of one page a minute, and of every page together: no crawl or flood gets far. */
const READS_PER_PAGE_PER_MINUTE = 120;
const READS_PER_MINUTE = 1200;
const HOUR_MS = 60 * 60 * 1000;

/** What a page's answer carries: never cached, never passed on, never indexed. */
const PUBLIC_PAGE_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

const pathOf = (token: string) => `/release-notes/${token}`;

const shown = (row: typeof releasePublications.$inferSelect) => ({
  title: row.title,
  notes: row.notes,
  path: pathOf(row.token),
  publishedAt: row.publishedAt,
  updatedAt: row.updatedAt,
});

/** The title and notes as the page will show them, or why they cannot be. */
function publicText(body: { title: string; notes: string }) {
  const title = cleanPublicText(body.title).replace(/\n+/g, ' ');
  const notes = cleanPublicText(body.notes);
  if (!title) throw ApiError.badRequest('Give the page a title', 'not_public');
  const problem =
    publicTextProblem(title, PUBLIC_TITLE_MAX) ?? publicTextProblem(notes, PUBLIC_NOTES_MAX);
  if (problem) throw ApiError.badRequest(problem, 'not_public');
  return { title, notes };
}

export async function releasePublicationRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const publishLimit = rateLimit({
    name: 'release-publish',
    limit: PUBLISHES_PER_HOUR,
    windowMs: HOUR_MS,
  });

  /** A release of this workspace, or not found. */
  async function releaseIn(request: FastifyRequest, releaseId: string) {
    if (!isUuid(releaseId)) throw ApiError.notFound('Release not found');
    const [row] = await db
      .select({
        id: releases.id,
        name: releases.name,
        notes: releases.notes,
        shippedAt: releases.shippedAt,
      })
      .from(releases)
      .where(
        and(
          eq(releases.id, releaseId),
          eq(releases.workspaceId, currentMembership(request).workspaceId),
        ),
      );
    if (!row) throw ApiError.notFound('Release not found');
    return row;
  }

  /** A person with a confirmed address: speaking in public is not for an agent or a fresh account. */
  async function assertMayPublish(request: FastifyRequest) {
    const user = currentUser(request);
    if (user.kind !== 'human') throw ApiError.forbidden('A person publishes, not an agent');
    const [row] = await db
      .select({ verifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, user.id));
    if (!row?.verifiedAt) {
      throw ApiError.forbidden('Confirm your email address before publishing anything');
    }
  }

  serve(
    app,
    contracts['releases.publication'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { releaseId } }) => {
      const release = await releaseIn(request, releaseId);
      const [row] = await db
        .select()
        .from(releasePublications)
        .where(eq(releasePublications.releaseId, release.id));
      return {
        publication: row ? shown(row) : null,
        draft: { title: release.name, notes: publicDraftFrom(release.notes) },
      };
    },
  );

  serve(
    app,
    contracts['releases.publish'],
    { preHandler: [requireAuth, requireMembership(db, 'release:publish'), publishLimit] },
    async (request, { params: { releaseId }, body }) => {
      await assertMayPublish(request);
      const { workspaceId } = currentMembership(request);
      const release = await releaseIn(request, releaseId);
      if (!release.shippedAt) {
        throw ApiError.badRequest(
          'Only a shipped release has notes to publish',
          'release_not_shipped',
        );
      }
      const text = publicText(body);
      const now = new Date();

      const row = await db.transaction(async (tx) => {
        const [before] = await tx
          .select({ token: releasePublications.token })
          .from(releasePublications)
          .where(eq(releasePublications.releaseId, release.id))
          .for('update');
        if (!before) {
          const [kept] = await tx
            .select({ n: count() })
            .from(releasePublications)
            .where(eq(releasePublications.workspaceId, workspaceId));
          if ((kept?.n ?? 0) >= PUBLICATIONS_MAX) {
            throw ApiError.badRequest(
              `A workspace keeps up to ${PUBLICATIONS_MAX} public pages; take one down first`,
              'too_many_publications',
            );
          }
        }
        const [saved] = await tx
          .insert(releasePublications)
          .values({
            releaseId: release.id,
            workspaceId,
            token: before?.token ?? generateSessionToken(),
            ...text,
            publishedBy: currentUser(request).id,
            publishedAt: now,
            updatedAt: now,
          })
          // A change keeps its address, so links already shared still work.
          .onConflictDoUpdate({
            target: releasePublications.releaseId,
            set: { ...text, updatedAt: now },
          })
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'release',
          entityId: release.id,
          eventType: before ? 'release.publication_updated' : 'release.published',
          // How much, never the words or the address: the address is the secret.
          payload: {
            name: release.name,
            titleLength: text.title.length,
            notesLength: text.notes.length,
          },
        });
        return saved!;
      });
      return { publication: shown(row) };
    },
  );

  serve(
    app,
    contracts['releases.unpublish'],
    { preHandler: [requireAuth, requireMembership(db, 'release:publish')] },
    async (request, { params: { releaseId } }) => {
      const { workspaceId } = currentMembership(request);
      const release = await releaseIn(request, releaseId);
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(releasePublications)
          .where(eq(releasePublications.releaseId, release.id))
          .returning({ releaseId: releasePublications.releaseId });
        if (gone.length === 0) throw ApiError.notFound('That release has no public page');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'release',
          entityId: release.id,
          eventType: 'release.unpublished',
          payload: { name: release.name },
        });
      });
      return undefined;
    },
  );

  /*
   * The page's words, for the web app's server to render. Every address
   * that is not a live page, malformed, unknown or taken down, is the same
   * not found, and a malformed one never reaches the database.
   */
  serve(
    app,
    contracts['releaseNotes.public'],
    {
      onRequest: [
        rateLimit({
          name: 'release-notes-all',
          limit: READS_PER_MINUTE,
          windowMs: 60_000,
          key: () => 'all',
        }),
        rateLimit({
          name: 'release-notes-page',
          limit: READS_PER_PAGE_PER_MINUTE,
          windowMs: 60_000,
          // Per page, not per caller: every read arrives from the web app's server.
          key: (request) => `page|${(request.params as { token?: string }).token ?? ''}`,
        }),
      ],
    },
    async (_request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_PAGE_HEADERS);
      if (!TOKEN_SHAPE.test(token)) throw ApiError.notFound('No such page');
      const [row] = await db
        .select({
          title: releasePublications.title,
          notes: releasePublications.notes,
          publishedAt: releasePublications.publishedAt,
          shippedAt: releases.shippedAt,
        })
        .from(releasePublications)
        .innerJoin(releases, eq(releases.id, releasePublications.releaseId))
        .where(eq(releasePublications.token, token));
      if (!row?.shippedAt) throw ApiError.notFound('No such page');
      return {
        title: row.title,
        notes: row.notes,
        shippedOn: row.shippedAt.toISOString().slice(0, 10),
        publishedAt: row.publishedAt,
      };
    },
  );
}
