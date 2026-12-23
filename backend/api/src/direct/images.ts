import { randomUUID } from 'node:crypto';
import {
  type Database,
  directConversations,
  directMessages,
  directParticipants,
} from '@robis/database';
import { contracts } from '@robis/shared';
import type { MediaStorage } from '@robis/storage';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { acceptImageBodies, assertRoomFor, IMAGE_CSP } from '../media/admit-upload.ts';
import { discardUpload } from '../media/discard-upload.ts';
import {
  MAX_UPLOAD_BYTES,
  type ProcessedImage,
  toAttachment,
  UnreadableImageError,
} from '../media/images.ts';
import { attachUser, currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import {
  assertOpen,
  loadConversation,
  loadDirectMessage,
  notThere,
  requireDirect,
} from './access.ts';
import { tellDirect } from './tell.ts';
import { readDirectMessage } from './wire.ts';

/** As a room's: a burst of screenshots is normal, a sustained stream is not. */
const PICTURES_PER_MINUTE = 30;

type Hook = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

/**
 * Every check a picture passes before its body is read: its size, then who
 * is sending it and where, as the route's own gate decides it. Run as the
 * request arrives, so nobody outside the conversation, an admin or an
 * agent's token included, has eight megabytes read on their behalf, and
 * all of them get the one 404.
 */
function admitDirectUpload(db: Database): Hook {
  const attach = attachUser(db) as unknown as Hook;
  const gate = requireDirect(db, 'workspace:read') as unknown as Hook;
  return async (request, reply) => {
    const incoming = Number(request.headers['content-length'] ?? 0);
    if (incoming > MAX_UPLOAD_BYTES) {
      throw new ApiError(413, 'payload_too_large', 'That file is larger than 8 MB');
    }
    await attach(request, reply);
    if (!request.user) throw ApiError.unauthorized();
    await gate(request, reply);
    const { workspaceId, conversationId } = request.params as {
      workspaceId: string;
      conversationId: string;
    };
    assertOpen(await loadConversation(db, workspaceId, request.user.id, conversationId));
    await assertRoomFor(db, workspaceId, incoming);
  };
}

async function processed(body: Uint8Array, declared: string): Promise<ProcessedImage> {
  try {
    return await toAttachment(body, declared);
  } catch (error) {
    if (error instanceof UnreadableImageError) {
      throw ApiError.badRequest(error.message, 'unreadable_image');
    }
    throw error;
  }
}

/**
 * Pictures in direct messages: sent as their own message, by the same path
 * as a room's (re-encoded without metadata, within the workspace's
 * storage), and served to the conversation's participants only. Unlike a
 * room's, sending one is not audited: the trail would say who sent whom a
 * picture, which is the conversation's business alone.
 */
export async function directImageRoutes(
  app: FastifyInstance,
  opts: { db: Database; storage: MediaStorage },
) {
  const { db, storage } = opts;
  acceptImageBodies(app);
  const pictureLimit = rateLimit({
    name: 'direct-picture',
    limit: PICTURES_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['direct.createImage'],
    {
      onRequest: [admitDirectUpload(db), pictureLimit],
      preHandler: [requireAuth, requireDirect(db, 'workspace:read')],
    },
    async (request, { params: { conversationId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const conversation = await loadConversation(db, workspaceId, user.id, conversationId);
      assertOpen(conversation);
      const body = request.body;
      if (!(body instanceof Uint8Array) || body.byteLength === 0) {
        throw new ApiError(415, 'unsupported_media_type', 'Upload a JPEG, PNG, WebP or AVIF image');
      }

      const image = await processed(body, request.headers['content-type'] ?? '');
      await assertRoomFor(db, workspaceId, image.bytes.byteLength);
      const key = `direct/${workspaceId}/${randomUUID()}.${image.extension}`;
      await storage.put(key, image.bytes, image.contentType);
      let id: string;
      try {
        id = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(directMessages)
            .values({
              workspaceId,
              conversationId: conversation.id,
              authorId: user.id,
              body: '',
              imageKey: key,
              imageContentType: image.contentType,
              imageBytes: image.bytes.byteLength,
              imageWidth: image.width,
              imageHeight: image.height,
            })
            .returning({ id: directMessages.id });
          // As the database holds it, to the microsecond (see `direct.send`).
          const writtenAt = sql`(select created_at from direct_messages where id = ${row!.id}::uuid)`;
          await tx
            .update(directConversations)
            .set({ lastMessageAt: writtenAt })
            .where(eq(directConversations.id, conversation.id));
          await tx
            .update(directParticipants)
            .set({ lastReadAt: writtenAt })
            .where(
              and(
                eq(directParticipants.conversationId, conversation.id),
                eq(directParticipants.userId, user.id),
              ),
            );
          return row!.id;
        });
      } catch (error) {
        await discardUpload(storage, key, request.log);
        throw error;
      }

      await tellDirect(
        db,
        { workspaceId, conversationId: conversation.id, actorId: user.id },
        request.log,
      );
      const message = await readDirectMessage(db, {
        workspaceId,
        conversationId: conversation.id,
        me: user.id,
        messageId: id,
      });
      if (!message) throw notThere();
      return { message };
    },
  );

  /**
   * A direct message's picture, streamed, to the conversation's current
   * participants only; anyone else, an owner included, gets the 404 every
   * direct route gives. Never cached by anything shared.
   */
  app.get(
    '/workspaces/:workspaceId/direct-messages/:messageId/image',
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
    async (request, reply) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const { messageId } = request.params as { messageId: string };
      const message = await loadDirectMessage(db, workspaceId, me, messageId);
      const [row] = await db
        .select({ key: directMessages.imageKey, contentType: directMessages.imageContentType })
        .from(directMessages)
        .where(eq(directMessages.id, message.id))
        .limit(1);
      const object = row?.key ? await storage.open(row.key) : null;
      if (!object || !row?.contentType) throw notThere();
      return reply
        .header('content-type', row.contentType)
        .header('content-length', String(object.size))
        .header('content-disposition', `inline; filename="picture-${message.id}"`)
        .header('cache-control', 'private, no-store')
        .header('vary', 'Cookie')
        .header('x-content-type-options', 'nosniff')
        .header('cross-origin-resource-policy', 'same-site')
        .header('content-security-policy', IMAGE_CSP)
        .send(object.stream);
    },
  );
}
