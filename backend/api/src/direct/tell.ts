import {
  type Database,
  directParticipants,
  type Executor,
  notifications,
  notify,
  publishEvent,
} from '@robis/database';
import { and, eq, isNull } from 'drizzle-orm';
import { loggableError } from '../errors.ts';
import { blockersOf } from './blocks.ts';

/**
 * Telling a conversation's participants, and nobody else, that something
 * happened in it: a personal event each (ids only, as every event is) and,
 * for a new message, a notification that names who wrote and nothing they
 * wrote. No excerpt in the inbox, a mail or a push.
 */

/** The current participants of a conversation. */
async function participantsOf(db: Executor, conversationId: string) {
  return db
    .select({
      userId: directParticipants.userId,
      muted: directParticipants.muted,
      lastReadAt: directParticipants.lastReadAt,
    })
    .from(directParticipants)
    .where(
      and(eq(directParticipants.conversationId, conversationId), isNull(directParticipants.leftAt)),
    );
}

/** One personal event to each participant (or to these only), so their open pages read again. */
export async function announce(
  db: Executor,
  workspaceId: string,
  conversationId: string,
  only?: readonly string[],
): Promise<void> {
  const people = only ?? (await participantsOf(db, conversationId)).map((row) => row.userId);
  for (const userId of people) {
    await publishEvent(db, { type: 'direct.changed', workspaceId, userId, conversationId });
  }
}

/**
 * "Sam sent you a message": to each other participant who has not muted
 * the conversation or blocked Sam, one per unread spell. The key names the moment they
 * last read it, so however many messages arrive before they read again,
 * even two at once, they make one entry in the inbox rather than a column
 * of them. No message id is kept: the notice points at the conversation.
 */
export async function notifyDirect(
  db: Database,
  input: { workspaceId: string; conversationId: string; actorId: string },
): Promise<void> {
  const others = (await participantsOf(db, input.conversationId)).filter(
    (row) => row.userId !== input.actorId && !row.muted,
  );
  // Nobody hears of someone they blocked (a group they still share with them).
  const blocking = await blockersOf(
    db,
    input.workspaceId,
    input.actorId,
    others.map((row) => row.userId),
  );
  const people = others.filter((row) => !blocking.has(row.userId));
  if (people.length === 0) return;
  await notify(
    db,
    people.map((row) => ({
      userId: row.userId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      kind: 'direct_message',
      entityType: 'direct_conversation',
      entityId: input.conversationId,
      dedupeKey: `direct_message:${input.conversationId}:${row.lastReadAt?.toISOString() ?? 'never'}`,
      payload: { conversationId: input.conversationId },
    })),
  );
}

/** Tell them without ever failing the message: it is stored already, so a failure is logged. */
export async function tellDirect(
  db: Database,
  input: Parameters<typeof notifyDirect>[1],
  log: { warn: (details: object, message: string) => void },
): Promise<void> {
  try {
    await announce(db, input.workspaceId, input.conversationId);
    await notifyDirect(db, input);
  } catch (error) {
    // Ids only: a log line never carries what was said.
    log.warn(
      { err: loggableError(error), conversationId: input.conversationId },
      'direct notice not sent',
    );
  }
}

/** Someone read a conversation: its waiting notices for them are read too. */
export async function readNotices(db: Executor, userId: string, conversationId: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.kind, 'direct_message'),
        eq(notifications.entityId, conversationId),
        isNull(notifications.readAt),
      ),
    );
}
