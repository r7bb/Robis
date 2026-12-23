import { channels, type Database } from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { messageWire } from './channels.ts';
import { announceBroadcast, storeMessage } from './message-post.ts';

/** Sent to several rooms a minute: a few announcements, not a script fanning out. */
const BROADCASTS_PER_MINUTE = 6;
const MINUTE_MS = 60_000;

/**
 * One message to several rooms at once (an announcement, or the same
 * heads-up to a few teams). Each room gets a message of its own, written
 * as it would be in that room alone, so it is read, quoted, pinned and
 * searched like any other. Whoever may post a message may do this; every
 * room must be in the caller's workspace, and one that is not refuses the
 * lot as not found, without saying which. Stored together, or not at all.
 * Words only: no picture, poll, reply or send later. Whoever the words
 * name is told once, at the first room, not once a room.
 */
export async function messageBroadcastRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'message-broadcasts',
    limit: BROADCASTS_PER_MINUTE,
    windowMs: MINUTE_MS,
  });

  serve(
    app,
    contracts['messages.broadcast'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), limited] },
    async (request, { body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const wanted = input.channelIds.map((id) => id.toLowerCase());

      const posted = await db.transaction(async (tx) => {
        // Held while the messages go in, so none of the rooms is deleted between.
        const rooms = await tx
          .select({ id: channels.id, name: channels.name })
          .from(channels)
          .where(and(eq(channels.workspaceId, workspaceId), inArray(channels.id, wanted)))
          .for('share');
        const byId = new Map(rooms.map((room) => [room.id, room]));
        if (wanted.some((id) => !byId.has(id))) throw ApiError.notFound('Channel not found');

        const made = [];
        for (const id of wanted) {
          const room = byId.get(id)!;
          const row = await storeMessage(tx, {
            workspaceId,
            channelId: room.id,
            authorId: user.id,
            body: input.body,
          });
          made.push({ row, room });
        }
        return made;
      });

      await announceBroadcast(
        db,
        {
          workspaceId,
          actorId: user.id,
          text: input.body,
          rooms: posted.map(({ row, room }) => ({
            channelId: room.id,
            channelName: room.name,
            messageId: row.id,
          })),
        },
        request.log,
      );

      return {
        messages: posted.map(({ row }) => ({
          ...messageWire(row),
          authorName: user.name,
          replyTo: null,
        })),
      };
    },
  );
}
