import {
  type Executor,
  messages,
  roomPollOptions,
  roomPolls,
  roomPollVotes,
} from '@robis/database';
import { isRoomPollClosed, isUuid, ROOM_POLL_VOTERS_SHOWN } from '@robis/shared';
import { and, asc, countDistinct, eq, inArray, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Room polls as the API shows them: finding one inside the workspace (or
 * 404, never another workspace's), and each poll on a page of messages, in
 * three queries however many polls the page holds.
 */

export type RoomPoll = {
  multiple: boolean;
  closesAt: Date | null;
  closedAt: Date | null;
  closed: boolean;
  voters: number;
  options: {
    id: string;
    label: string;
    votes: number;
    voterIds: string[];
    mine: boolean;
  }[];
};

export const pollNotFound = () => ApiError.notFound('Poll not found');

/**
 * The message a poll is, inside this workspace, with who started it; 404
 * for one elsewhere, a message that asks no poll, or nothing at all.
 */
export async function pollMessageIn(db: Executor, workspaceId: string, messageId: string) {
  if (!isUuid(messageId)) throw pollNotFound();
  const [row] = await db
    .select({ id: messages.id, channelId: messages.channelId, authorId: messages.authorId })
    .from(messages)
    .innerJoin(roomPolls, eq(roomPolls.messageId, messages.id))
    .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw pollNotFound();
  return row;
}

/** Each answer's votes: how many, whether one is `me`'s, and the earliest few voters. */
function votesOf(db: Executor, messageIds: string[], me: string) {
  return db
    .select({
      optionId: roomPollVotes.optionId,
      votes: sql<number>`count(*)::int`,
      mine: sql<boolean>`bool_or(${roomPollVotes.userId} = ${me})`,
      voterIds: sql<
        string[]
      >`array_to_json((array_agg(${roomPollVotes.userId} order by ${roomPollVotes.createdAt}, ${roomPollVotes.userId}))[1:${sql.raw(String(ROOM_POLL_VOTERS_SHOWN))}])`,
    })
    .from(roomPollVotes)
    .where(inArray(roomPollVotes.messageId, messageIds))
    .groupBy(roomPollVotes.optionId);
}

/** How many people voted in each poll, however many answers each picked. */
function votersOf(db: Executor, messageIds: string[]) {
  return db
    .select({ messageId: roomPollVotes.messageId, voters: countDistinct(roomPollVotes.userId) })
    .from(roomPollVotes)
    .where(inArray(roomPollVotes.messageId, messageIds))
    .groupBy(roomPollVotes.messageId);
}

/**
 * The polls among these messages, by message id, as `me` sees them; a
 * message that asks none is not in the map. Closed is as of `now`.
 */
export async function pollsFor(
  db: Executor,
  messageIds: readonly string[],
  me: string,
  now: Date = new Date(),
): Promise<Map<string, RoomPoll>> {
  const result = new Map<string, RoomPoll>();
  if (messageIds.length === 0) return result;
  const ids = [...messageIds];
  const polls = await db.select().from(roomPolls).where(inArray(roomPolls.messageId, ids));
  if (polls.length === 0) return result;
  const pollIds = polls.map((poll) => poll.messageId);
  const [options, votes, voters] = await Promise.all([
    db
      .select({
        id: roomPollOptions.id,
        messageId: roomPollOptions.messageId,
        label: roomPollOptions.label,
      })
      .from(roomPollOptions)
      .where(inArray(roomPollOptions.messageId, pollIds))
      .orderBy(asc(roomPollOptions.messageId), asc(roomPollOptions.position)),
    votesOf(db, pollIds, me),
    votersOf(db, pollIds),
  ]);
  const byOption = new Map(votes.map((row) => [row.optionId, row]));
  const peopleBy = new Map(voters.map((row) => [row.messageId, row.voters]));
  for (const poll of polls) {
    result.set(poll.messageId, {
      multiple: poll.multiple,
      closesAt: poll.closesAt,
      closedAt: poll.closedAt,
      closed: isRoomPollClosed(poll, now),
      voters: peopleBy.get(poll.messageId) ?? 0,
      options: options
        .filter((option) => option.messageId === poll.messageId)
        .map((option) => {
          const counted = byOption.get(option.id);
          return {
            id: option.id,
            label: option.label,
            votes: counted?.votes ?? 0,
            voterIds: counted?.voterIds ?? [],
            mine: Boolean(counted?.mine),
          };
        }),
    });
  }
  return result;
}

/** One poll, as `me` sees it; 404 if it went meanwhile. */
export async function pollOf(db: Executor, messageId: string, me: string): Promise<RoomPoll> {
  const poll = (await pollsFor(db, [messageId], me)).get(messageId);
  if (!poll) throw pollNotFound();
  return poll;
}
