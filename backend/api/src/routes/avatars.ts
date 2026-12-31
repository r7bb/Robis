import { randomUUID } from 'node:crypto';
import { resolveSession } from '@robis/auth';
import {
  type Database,
  memberNow,
  recordAccountEvent,
  users,
  workspaceMembers,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import type { MediaStorage } from '@robis/storage';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { avatarOf } from '../media/avatars.ts';
import { discardUpload } from '../media/discard-upload.ts';
import {
  ACCEPTED_TYPES,
  MAX_UPLOAD_BYTES,
  toAvatar,
  UnreadableImageError,
} from '../media/images.ts';
import { currentUser, requireAuth, sessionToken } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Enough to try a few pictures, not enough to use the encoder as a free service. */
export const UPLOADS_PER_MINUTE = 10;

/**
 * Profile pictures.
 *
 * Uploads arrive as the raw image body (`content-type: image/jpeg` and so
 * on) rather than multipart: one file, no form fields, no extra dependency.
 * The parser for image types is registered inside this plugin only, so no
 * other route accepts a binary body.
 */
export async function avatarRoutes(
  app: FastifyInstance,
  opts: { db: Database; storage: MediaStorage },
) {
  const { db, storage } = opts;

  app.addContentTypeParser(
    [...ACCEPTED_TYPES],
    { parseAs: 'buffer', bodyLimit: MAX_UPLOAD_BYTES },
    (_request, body, done) => done(null, body),
  );

  const uploadLimit = rateLimit({
    name: 'avatar-upload',
    limit: UPLOADS_PER_MINUTE,
    windowMs: 60_000,
  });

  /**
   * Turn an upload away before its body is read.
   *
   * Fastify parses a body before any `preHandler` runs, so without this an
   * anonymous caller could make the server buffer the full upload limit
   * just to be told 401. The session is resolved here instead, and a
   * declared size over the limit is refused on the header alone.
   */
  async function admitUpload(request: FastifyRequest) {
    const declared = Number(request.headers['content-length'] ?? 0);
    if (declared > MAX_UPLOAD_BYTES) {
      throw new ApiError(413, 'payload_too_large', 'That picture is larger than 8 MB');
    }

    const token = sessionToken(request);
    const user = token ? await resolveSession(db, token) : null;
    if (!user) throw ApiError.unauthorized();
    request.user = user;
  }

  /**
   * Swap the stored picture, then delete the file it replaced.
   *
   * The old value is read under a row lock inside the same transaction as
   * the write, so two uploads at once queue behind each other instead of
   * both replacing the same old picture and orphaning one of the new ones.
   * Replacing a picture already chosen goes in the account's own trail, in
   * the same transaction; the first one, picked at sign-up, does not.
   */
  async function replace(
    userId: string,
    kind: 'photo' | 'generated',
    ref: string,
    requestId: string,
  ) {
    const { previous, row } = await db.transaction(async (tx) => {
      const [before] = await tx
        .select({ kind: users.avatarKind, ref: users.avatarRef })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);

      if (!before) throw ApiError.unauthorized();

      const [after] = await tx
        .update(users)
        .set({ avatarKind: kind, avatarRef: ref, avatarUpdatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          avatarKind: users.avatarKind,
          avatarRef: users.avatarRef,
          avatarUpdatedAt: users.avatarUpdatedAt,
        });

      if (before.kind) {
        // Which kind it became, never the picture or where it is kept.
        await recordAccountEvent(tx, userId, 'auth.picture_changed', {
          requestId,
          payload: { to: kind },
        });
      }

      return { previous: before, row: after! };
    });

    // After the row points at the new picture, and best-effort: the change
    // has already happened, so a failed delete is logged as an orphan to
    // sweep rather than reported to the person as a failure. A delete
    // removes the bytes, not just the reference.
    if (previous.kind === 'photo' && previous.ref && previous.ref !== ref) {
      try {
        await storage.delete(previous.ref);
      } catch (error) {
        app.log.warn({ err: error, key: previous.ref }, 'avatar: old picture not deleted');
      }
    }

    return avatarOf(row);
  }

  serve(
    app,
    contracts['auth.uploadAvatar'],
    // The limit with the other checks made before the body is read (stage 3,
    // item 31): an upload over it is refused without being received.
    { onRequest: [admitUpload, uploadLimit], preHandler: requireAuth },
    async (request) => {
      const user = currentUser(request);
      const body = request.body;
      const declaredType = request.headers['content-type'] ?? '';

      if (!(body instanceof Uint8Array) || body.byteLength === 0) {
        throw new ApiError(415, 'unsupported_media_type', 'Upload a JPEG, PNG, WebP or AVIF image');
      }

      let image: Uint8Array;
      try {
        image = await toAvatar(body, declaredType);
      } catch (error) {
        if (error instanceof UnreadableImageError) {
          throw ApiError.badRequest(error.message, 'unreadable_image');
        }
        throw error;
      }

      // A fresh key per upload: the old file is deleted, never overwritten in
      // place, so a cached URL cannot serve the new picture under the old
      // version or the other way round.
      const key = `avatars/${randomUUID()}.webp`;
      await storage.put(key, image, 'image/webp');

      try {
        return { avatar: await replace(user.id, 'photo', key, request.id) };
      } catch (error) {
        // The row never pointed at it, so nothing else will ever delete it.
        await discardUpload(storage, key, request.log);
        throw error;
      }
    },
  );

  serve(
    app,
    contracts['auth.generatedAvatar'],
    { preHandler: [requireAuth, uploadLimit] },
    async (request, { body: { seed } }) => {
      const user = currentUser(request);

      return { avatar: await replace(user.id, 'generated', seed, request.id) };
    },
  );

  /**
   * A person's photo, for people who share a workspace with them.
   *
   * Checked on every request, so a leaked link shows nothing to anyone
   * outside those workspaces, and a 404 rather than a 403 so it does not
   * confirm the account exists.
   */
  app.get('/users/:userId/avatar', { preHandler: requireAuth }, async (request, reply) => {
    const viewer = currentUser(request);
    const { userId } = request.params as { userId: string };

    if (!isUuid(userId)) throw ApiError.notFound('Not found');

    if (viewer.id !== userId) {
      const [shared] = await db
        .select({ one: sql`1` })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.userId, viewer.id),
            memberNow(),
            sql`${workspaceMembers.workspaceId} in (
              select workspace_id from workspace_members
               where user_id = ${userId}::uuid and observer_since is null
            )`,
          ),
        )
        .limit(1);
      if (!shared) throw ApiError.notFound('Not found');
    }

    const [row] = await db
      .select({ kind: users.avatarKind, ref: users.avatarRef })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (row?.kind !== 'photo' || !row.ref) throw ApiError.notFound('Not found');

    const object = await storage.open(row.ref);
    if (!object) throw ApiError.notFound('Not found');

    return (
      reply
        .header('content-type', 'image/webp')
        // Private, short, and varying on the session: a shared cache must
        // never hand one member's view to another, and leaving a workspace
        // should stop showing the picture within minutes on a shared machine.
        .header('cache-control', 'private, max-age=300')
        .header('vary', 'Cookie')
        .header('x-content-type-options', 'nosniff')
        .header('cross-origin-resource-policy', 'same-site')
        .header('content-length', String(object.size))
        .send(object.stream)
    );
  });
}
