import { type Database, messages, users } from '@robis/database';
import { isUuid, plainWords, REPLY_EXCERPT_MAX } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Replies in chat: a message may answer another in its room, and the one it
 * answers is quoted above it, who said it and the start of it, as WhatsApp
 * and Slack show it. The quote is read fresh each time, so an edit to the
 * original shows in the quote and a deleted original simply drops it.
 */

export type ReplyQuote = { id: string; authorName: string; excerpt: string; picture: boolean };

/** Characters as a reader counts them: a joined emoji such as a family is one. */
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * The start of a message for its quote: the first line as it reads (its
 * formatting marks off), cut to the limit with "…" when there is more.
 */
export function excerptOf(body: string): string {
  const lines = plainWords(body).trim().split('\n');
  const first = [...graphemes.segment((lines[0] ?? '').trim())].map((part) => part.segment);
  const cut = first.length > REPLY_EXCERPT_MAX;
  const text = cut ? first.slice(0, REPLY_EXCERPT_MAX).join('').trimEnd() : first.join('');
  return cut || lines.length > 1 ? `${text}…` : text;
}

/** The quotes for these answered messages, by id; any no longer there are left out. */
export async function replyQuotes(
  db: Database,
  workspaceId: string,
  ids: readonly (string | null)[],
): Promise<Map<string, ReplyQuote>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({
      id: messages.id,
      body: messages.body,
      imageKey: messages.imageKey,
      authorName: users.name,
    })
    .from(messages)
    .innerJoin(users, eq(users.id, messages.authorId))
    .where(and(inArray(messages.id, wanted), eq(messages.workspaceId, workspaceId)));
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        authorName: row.authorName,
        excerpt: excerptOf(row.body),
        picture: row.imageKey !== null,
      },
    ]),
  );
}

/** One message's quote from those read: null when it answers none, or the original is gone. */
export function quoteOf(quotes: ReadonlyMap<string, ReplyQuote>, replyToId: string | null) {
  return (replyToId && quotes.get(replyToId)) || null;
}

/** The message a new one answers: in this room of this workspace, or not found. */
export async function answeredIn(
  db: Database,
  workspaceId: string,
  channelId: string,
  replyToId: string,
): Promise<string> {
  const gone = () => ApiError.notFound('The message you are replying to is no longer there');
  if (!isUuid(replyToId)) throw gone();
  const [row] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.id, replyToId),
        eq(messages.channelId, channelId),
        eq(messages.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  if (!row) throw gone();
  return row.id;
}
