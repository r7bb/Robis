import { createHash } from 'node:crypto';
import { generateSessionToken } from '@robis/auth';
import {
  type Database,
  recordAudit,
  releasePublications,
  releases,
  users,
  workspaces,
} from '@robis/database';
import {
  cleanPublicText,
  contracts,
  isUuid,
  PUBLIC_NOTES_MAX,
  PUBLIC_PAGE_TOKEN,
  PUBLIC_TITLE_MAX,
  publicDraftFrom,
  publicTextProblem,
} from '@robis/shared';
import { and, count, desc, eq, isNotNull, sql } from 'drizzle-orm';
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
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Public release notes: an admin puts a shipped release's notes on a page
 * anyone with its address can read, without an account. What the page says
 * is chosen and edited first, and kept apart from the team's own notes; the
 * address holds 256 random bits; taking the page down deletes it, so the
 * address answers not found at once. Plain text only, no web addresses, and
 * search engines are asked not to index it.
 */

/** Publishing and editing, per admin: far more than a team ships. */
const PUBLISHES_PER_HOUR = 20;
/** Pages one workspace may have up at once. */
const PUBLICATIONS_MAX = 200;
/** Reads of one page a minute: plenty for people, little for a crawler. */
const READS_PER_PAGE_PER_MINUTE = 600;
const HOUR_MS = 60 * 60 * 1000;

/** What a page's answer carries: never cached, never passed on, never indexed. */
const PUBLIC_PAGE_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

const pathOf = (token: string) => `/release-notes/${token}`;
const changelogPathOf = (token: string) => `/changelog/${token}`;
/** How many releases the public changelog lists: the latest, newest first. */
const CHANGELOG_LISTED = 50;

/** A live page's read bucket: a hash of its address, never the address. */
const pageBucket = (token: string) =>
  `page|${createHash('sha256').update(token).digest('base64url').slice(0, 22)}`;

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
        // One publish at a time per workspace, so two first pages at once
        // cannot both pass the cap; the release row is held so it cannot go.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`release_publications:${workspaceId}`}))`,
        );
        const [held] = await tx
          .select({ id: releases.id })
          .from(releases)
          .where(eq(releases.id, release.id))
          .for('share');
        if (!held) throw ApiError.notFound('Release not found');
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
  // Counted once the lookup is done: a live page in its own bucket, under
  // a hash so the store never holds an address; every miss, malformed or
  // made up, in one shared bucket, so guessing can neither add rows to the
  // store nor slow a real page. Per page, not per caller, since every read
  // arrives from the web app's server.
  const readLimit = rateLimit({
    name: 'release-notes-read',
    limit: READS_PER_PAGE_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => (request as FastifyRequest & { pageBucket?: string }).pageBucket ?? 'miss',
  });
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) => {
    (request as FastifyRequest & { pageBucket?: string }).pageBucket = bucket;
    return readLimit.call(app, request, reply, () => undefined);
  };

  serve(
    app,
    contracts['releaseNotes.public'],
    {},
    async (request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_PAGE_HEADERS);
      if (!PUBLIC_PAGE_TOKEN.test(token)) {
        await countRead(request, reply, 'miss');
        throw ApiError.notFound('No such page');
      }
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
      if (!row?.shippedAt) {
        await countRead(request, reply, 'miss');
        throw ApiError.notFound('No such page');
      }
      await countRead(request, reply, pageBucket(token));
      return {
        title: row.title,
        notes: row.notes,
        shippedOn: row.shippedAt.toISOString().slice(0, 10),
        publishedAt: row.publishedAt,
      };
    },
  );

  serve(
    app,
    contracts['releases.changelog'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const [row] = await db
        .select({ token: workspaces.changelogToken })
        .from(workspaces)
        .where(eq(workspaces.id, currentMembership(request).workspaceId));
      return { path: row?.token ? changelogPathOf(row.token) : null };
    },
  );

  serve(
    app,
    contracts['releases.publishChangelog'],
    { preHandler: [requireAuth, requireMembership(db, 'release:publish'), publishLimit] },
    async (request) => {
      await assertMayPublish(request);
      const { workspaceId } = currentMembership(request);
      const token = await db.transaction(async (tx) => {
        const [held] = await tx
          .select({ token: workspaces.changelogToken })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .for('update');
        // Already on: the address people have keeps working.
        if (held?.token) return held.token;
        const fresh = generateSessionToken();
        await tx
          .update(workspaces)
          .set({ changelogToken: fresh })
          .where(eq(workspaces.id, workspaceId));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.changelog_published',
        });
        return fresh;
      });
      return { path: changelogPathOf(token) };
    },
  );

  serve(
    app,
    contracts['releases.unpublishChangelog'],
    { preHandler: [requireAuth, requireMembership(db, 'release:publish')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction(async (tx) => {
        const gone = await tx
          .update(workspaces)
          .set({ changelogToken: null })
          .where(and(eq(workspaces.id, workspaceId), isNotNull(workspaces.changelogToken)))
          .returning({ id: workspaces.id });
        if (gone.length === 0) throw ApiError.notFound('There is no public changelog to take down');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.changelog_unpublished',
        });
      });
      return undefined;
    },
  );

  /*
   * The changelog itself, for the web app's server: every release this
   * workspace has published, newest first, in the words its admins chose.
   * Counted and refused as a single page is, the same not found for any
   * address that is not a live changelog.
   */
  serve(
    app,
    contracts['releaseNotes.changelog'],
    {},
    async (request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_PAGE_HEADERS);
      if (!PUBLIC_PAGE_TOKEN.test(token)) {
        await countRead(request, reply, 'miss');
        throw ApiError.notFound('No such page');
      }
      const [workspace] = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.changelogToken, token));
      if (!workspace) {
        await countRead(request, reply, 'miss');
        throw ApiError.notFound('No such page');
      }
      await countRead(request, reply, pageBucket(token));
      const rows = await db
        .select({
          title: releasePublications.title,
          notes: releasePublications.notes,
          shippedAt: releases.shippedAt,
        })
        .from(releasePublications)
        .innerJoin(releases, eq(releases.id, releasePublications.releaseId))
        .where(
          and(eq(releasePublications.workspaceId, workspace.id), isNotNull(releases.shippedAt)),
        )
        .orderBy(desc(releases.shippedAt))
        .limit(CHANGELOG_LISTED);
      return {
        releases: rows.map((row) => ({
          title: row.title,
          notes: row.notes,
          shippedOn: row.shippedAt!.toISOString().slice(0, 10),
        })),
      };
    },
  );
}
