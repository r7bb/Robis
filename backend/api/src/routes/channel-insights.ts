import { type Database, messageReactions, messages, users } from '@robis/database';
import { contracts, plainWords } from '@robis/shared';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';
import { loadChannel } from './channels.ts';

/** Days the activity covers, today last. */
const DAYS = 14;
/** How far back the most-reacted messages and the busiest people are looked for. */
const WINDOW_DAYS = 30;
/** How many of each are shown. */
const SHOWN = 3;
/** A message's opening words, for the list: long enough to recognise it. */
const EXCERPT = 140;

const DAY_MS = 86_400_000;

/** The last `count` days in UTC, oldest first, as YYYY-MM-DD. */
function lastDays(count: number, now: Date): string[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, at) =>
    new Date(today - (count - 1 - at) * DAY_MS).toISOString().slice(0, 10),
  );
}

/** "Opening words…", one line, as they read without their formatting marks. */
function excerptOf(body: string): string {
  const flat = plainWords(body).replace(/\s+/g, ' ').trim();
  return flat.length > EXCERPT ? `${flat.slice(0, EXCERPT - 1)}…` : flat;
}

/**
 * A room's insights, as Slack shows a channel's: how busy it has been, the
 * messages people reacted to most, and who writes there most. Read with the
 * room's own permission; a room that is not here is a 404, as its messages are.
 */
export async function channelInsightRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['channels.insights'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId } }) => {
      const { workspaceId } = currentMembership(request);
      await loadChannel(db, workspaceId, channelId);
      const inRoom = and(eq(messages.workspaceId, workspaceId), eq(messages.channelId, channelId));
      const since = (days: number) => sql`now() - make_interval(days => ${days})`;
      const day = sql<string>`to_char(${messages.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;

      const [perDay, top, people] = await Promise.all([
        db
          .select({ day, count: sql<number>`count(*)::int` })
          .from(messages)
          // A day more than shown, so the first day shown is whole; only shown days are kept.
          .where(and(inRoom, gte(messages.createdAt, since(DAYS + 1))))
          .groupBy(sql`1`),
        db
          .select({
            messageId: messages.id,
            authorName: users.name,
            body: messages.body,
            reactions: sql<number>`count(*)::int`,
            createdAt: messages.createdAt,
          })
          .from(messageReactions)
          .innerJoin(messages, eq(messages.id, messageReactions.messageId))
          .innerJoin(users, eq(users.id, messages.authorId))
          .where(and(inRoom, gte(messages.createdAt, since(WINDOW_DAYS))))
          .groupBy(messages.id, users.name)
          .orderBy(desc(sql`count(*)`), desc(messages.createdAt))
          .limit(SHOWN),
        db
          .select({ userId: users.id, name: users.name, messages: sql<number>`count(*)::int` })
          .from(messages)
          .innerJoin(users, eq(users.id, messages.authorId))
          .where(and(inRoom, gte(messages.createdAt, since(WINDOW_DAYS))))
          .groupBy(users.id, users.name)
          .orderBy(desc(sql`count(*)`), users.name)
          .limit(SHOWN),
      ]);

      const counts = new Map(perDay.map((row) => [row.day, row.count]));
      return {
        days: lastDays(DAYS, new Date()).map((d) => ({ day: d, count: counts.get(d) ?? 0 })),
        top: top.map(({ body, ...row }) => ({ ...row, excerpt: excerptOf(body) })),
        people,
      };
    },
  );
}
