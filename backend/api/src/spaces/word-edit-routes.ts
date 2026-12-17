import {
  type Database,
  enqueue,
  NOTIFY_SPACE_JOB,
  recordAudit,
  type SpaceJob,
  spaceReplies,
  spaceThreads,
} from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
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
import { notifyThreadMentions } from './thread-mentions.ts';
import { assertSpaceOpen, replyIn, threadIn } from './wire.ts';

/**
 * Edits a person may make in an hour, on top of the write limit. An edit
 * can name new people, so this keeps edits from becoming a way to ping
 * many people over and over.
 */
const EDITS_PER_HOUR = 30;
const HOUR_MS = 3_600_000;

type Notify = (request: FastifyRequest, spaceId: string, threadId: string | null) => Promise<void>;

/** Only whoever wrote it may change its words: an admin may take it down, not rewrite it. */
function assertWriter(authorId: string, userId: string): void {
  if (authorId !== userId) throw ApiError.forbidden();
}

/** The change a thread edit asks for, without what already reads that way. */
function threadChange(
  current: { title: string; body: string },
  asked: { title?: string; body?: string },
): { title?: string; body?: string } {
  return {
    ...(asked.title !== undefined && asked.title !== current.title ? { title: asked.title } : {}),
    ...(asked.body !== undefined && asked.body !== current.body ? { body: asked.body } : {}),
  };
}

/**
 * Changing your own words in a space: a thread's title or details, or a
 * reply. Each is marked as edited. An edit runs the mention notices again,
 * and those tell each person once, so only someone newly named hears of it.
 */
export async function spaceWordEditRoutes(
  app: FastifyInstance,
  opts: { db: Database; notify: Notify; writeLimit: preHandlerHookHandler },
) {
  const { db, notify, writeLimit } = opts;
  const editLimit = rateLimit({ name: 'space-edits', limit: EDITS_PER_HOUR, windowMs: HOUR_MS });

  serve(
    app,
    contracts['spaces.editThread'],
    { preHandler: [requireAuth, requireMembership(db, 'post:create'), writeLimit, editLimit] },
    async (request, { params: { threadId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const thread = await threadIn(db, workspaceId, threadId);
      assertWriter(thread.authorId, user.id);
      await assertSpaceOpen(db, thread.spaceId);
      const change = threadChange(thread, body);
      if (Object.keys(change).length === 0) {
        const { id, title, body: words, editedAt } = thread;
        return { thread: { id, title, body: words, editedAt } };
      }
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(spaceThreads)
          .set({ ...change, editedAt: new Date() })
          .where(and(eq(spaceThreads.id, thread.id), eq(spaceThreads.authorId, user.id)))
          .returning();
        if (!updated) throw ApiError.notFound('Thread not found');
        // What changed, never the words, as for a new thread.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_thread',
          entityId: thread.id,
          eventType: 'space.thread_edited',
          payload: {
            spaceId: thread.spaceId,
            ...(change.title !== undefined ? { titleChanged: true } : {}),
            ...(change.body !== undefined ? { bodyChanged: true } : {}),
          },
        });
        return updated;
      });
      if (change.body !== undefined) {
        try {
          await notifyThreadMentions(db, {
            workspaceId,
            actorId: user.id,
            threadId: row.id,
            title: row.title,
            body: row.body,
          });
        } catch (error) {
          // The edit is saved: a missed notice must not make it look failed.
          request.log.error({ err: error, threadId: row.id }, 'thread mention notices failed');
        }
      }
      await notify(request, thread.spaceId, thread.id);
      return { thread: { id: row.id, title: row.title, body: row.body, editedAt: row.editedAt } };
    },
  );

  serve(
    app,
    contracts['spaces.editReply'],
    { preHandler: [requireAuth, requireMembership(db, 'post:comment'), writeLimit, editLimit] },
    async (request, { params: { replyId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const reply = await replyIn(db, workspaceId, replyId);
      if (!reply || reply.deletedAt) throw ApiError.notFound('Reply not found');
      assertWriter(reply.authorId, user.id);
      const thread = await threadIn(db, workspaceId, reply.threadId);
      await assertSpaceOpen(db, thread.spaceId);
      if (body.body === reply.body) {
        return { reply: { id: reply.id, body: reply.body, editedAt: reply.editedAt } };
      }
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(spaceReplies)
          .set({ body: body.body, editedAt: new Date() })
          .where(
            and(
              eq(spaceReplies.id, reply.id),
              eq(spaceReplies.authorId, user.id),
              isNull(spaceReplies.deletedAt),
            ),
          )
          .returning();
        // Taken down while being edited: it stays down.
        if (!updated) throw ApiError.notFound('Reply not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'space_reply',
          entityId: reply.id,
          eventType: 'space.reply_edited',
          payload: { threadId: thread.id },
        });
        const job: SpaceJob = { replyId: reply.id, event: 'reply', actorId: user.id, edit: true };
        await enqueue(tx, NOTIFY_SPACE_JOB, job);
        return updated;
      });
      await notify(request, thread.spaceId, thread.id);
      return { reply: { id: row.id, body: row.body, editedAt: row.editedAt } };
    },
  );
}
