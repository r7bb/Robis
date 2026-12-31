import {
  channels,
  claimAnswerReminder,
  type Database,
  directMessages,
  directParticipants,
  type Executor,
  memberNow,
  messages,
  NO_ANSWER_JOB,
  type NoAnswerJob,
  notify,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { and, asc, eq, gte, isNull, ne } from 'drizzle-orm';
import type { JobHandler } from './runner.ts';

/** Names a notice spells out before it counts the rest. */
const NAMES_SHOWN = 2;

type Claimed = NonNullable<Awaited<ReturnType<typeof claimAnswerReminder>>>;

/** Where the notice leads, and what it calls the place. Null when it may not go there. */
type Place = { payload: Record<string, string>; entityType: string; entityId: string };

/** Whether the author is still a member of the workspace, and since when. */
async function memberSince(tx: Executor, workspaceId: string, userId: string) {
  const [row] = await tx
    .select({ since: workspaceMembers.createdAt })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .limit(1);
  return row?.since ?? null;
}

/** A room's message: every member reads the workspace's rooms, so membership is the check. */
async function roomPlace(
  tx: Executor,
  reminder: Claimed,
  messageId: string,
): Promise<Place | null> {
  if (!(await memberSince(tx, reminder.workspaceId, reminder.userId))) return null;
  const [row] = await tx
    .select({ channelId: channels.id, name: channels.name })
    .from(messages)
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!row) return null;
  return {
    entityType: 'message',
    entityId: messageId,
    payload: { channelId: row.channelId, messageId, title: `#${row.name}` },
  };
}

/** "Ana", "Ana and Sam", "Ana, Sam and 2 others". */
function namesLine(names: readonly string[]): string {
  if (names.length === 0) return 'your conversation';
  if (names.length === 1) return names[0]!;
  if (names.length <= NAMES_SHOWN) return `${names[0]} and ${names[1]}`;
  const rest = names.length - NAMES_SHOWN;
  return `${names.slice(0, NAMES_SHOWN).join(', ')} and ${rest} ${rest === 1 ? 'other' : 'others'}`;
}

/**
 * A direct message: only while direct messages are on in the workspace and
 * the author is still in the conversation, as the API decides
 * (`loadConversation`): a current place, no older than their membership.
 * The notice names who else is in it, never a word of what was said.
 */
async function directPlace(
  tx: Executor,
  reminder: Claimed,
  directMessageId: string,
): Promise<Place | null> {
  const since = await memberSince(tx, reminder.workspaceId, reminder.userId);
  if (!since) return null;
  const [workspace] = await tx
    .select({ on: workspaces.directMessagesEnabled })
    .from(workspaces)
    .where(eq(workspaces.id, reminder.workspaceId))
    .limit(1);
  if (!workspace?.on) return null;
  const [message] = await tx
    .select({ conversationId: directMessages.conversationId })
    .from(directMessages)
    .where(eq(directMessages.id, directMessageId))
    .limit(1);
  if (!message) return null;
  const [place] = await tx
    .select({ userId: directParticipants.userId })
    .from(directParticipants)
    .where(
      and(
        eq(directParticipants.conversationId, message.conversationId),
        eq(directParticipants.userId, reminder.userId),
        isNull(directParticipants.leftAt),
        gte(directParticipants.joinedAt, since),
      ),
    )
    .limit(1);
  if (!place) return null;
  const others = await tx
    .select({ name: users.name })
    .from(directParticipants)
    .innerJoin(users, eq(users.id, directParticipants.userId))
    .where(
      and(
        eq(directParticipants.conversationId, message.conversationId),
        ne(directParticipants.userId, reminder.userId),
        isNull(directParticipants.leftAt),
      ),
    )
    .orderBy(asc(users.name));
  return {
    entityType: 'direct_message',
    entityId: directMessageId,
    payload: {
      conversationId: message.conversationId,
      messageId: directMessageId,
      title: namesLine(others.map((row) => row.name)),
    },
  };
}

/**
 * Remind me if no one answers, at its moment: the reminder is claimed by
 * deleting it, and its author is told only if nobody else has written in
 * that room or conversation since (`answered`), and they may still read
 * it. Answered, cancelled or gone, nothing is said. One transaction, so a
 * failure leaves the reminder for the job's next try, and the dedupe key
 * keeps a retry from telling twice.
 */
export const notifyNoAnswer: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<NoAnswerJob>;
  if (typeof job.id !== 'string') throw new Error(`${NO_ANSWER_JOB}: id is required`);
  const id = job.id;
  await db.transaction(async (tx) => {
    const reminder = await claimAnswerReminder(tx, id);
    if (!reminder || reminder.answered) return;
    const place = reminder.messageId
      ? await roomPlace(tx, reminder, reminder.messageId)
      : reminder.directMessageId
        ? await directPlace(tx, reminder, reminder.directMessageId)
        : null;
    if (!place) return;
    await notify(tx, [
      {
        userId: reminder.userId,
        workspaceId: reminder.workspaceId,
        actorId: null,
        kind: 'no_answer',
        entityType: place.entityType,
        entityId: place.entityId,
        dedupeKey: `no_answer:${reminder.id}`,
        payload: place.payload,
      },
    ]);
  });
};
