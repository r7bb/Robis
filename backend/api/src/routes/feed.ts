import {
  type Database,
  messages,
  postSaves,
  posts,
  spaceFollows,
  spaces,
  spaceThreads,
  workspaceMembers,
} from '@robis/database';
import { can, contracts, isUuid } from '@robis/shared';
import {
  type AnyColumn,
  and,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  notInArray,
  sql,
} from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { postsWire } from '../feed/post-wire.ts';
import { weekStart } from '../feed/week.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { feedChoices } from './follows.ts';

/** Items on a page of the feed. More are one Show earlier away, never loaded on their own. */
const FEED_PAGE = 20;

/** The last item of a page: when (in microseconds since 1970, as text) and its id. */
type Cursor = { at: string; id: string };

/** Microseconds since 1970, exact: a JavaScript Date would drop the last three digits. */
const micros = (column: AnyColumn) =>
  sql<string>`((extract(epoch from ${column}) * 1000000)::bigint)::text`;

/** Where the next page starts, opaque to the client. */
function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.at}|${cursor.id}`).toString('base64url');
}

/** A cursor this server made, or null: anything else starts from the newest. */
function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  const [at, id] = Buffer.from(raw, 'base64url').toString().split('|');
  return at && /^\d{1,20}$/.test(at) && id && isUuid(id) ? { at, id } : null;
}

/**
 * Rows before the cursor, by exact time then id. The time travels in the
 * cursor, so a page still follows on when its last item has since gone.
 */
function before(createdAt: AnyColumn, id: AnyColumn, cursor: Cursor | null) {
  if (!cursor) return undefined;
  return sql`((extract(epoch from ${createdAt}) * 1000000)::bigint, ${id}) < (${cursor.at}::bigint, ${cursor.id}::uuid)`;
}

/** Whose items a page holds: only these authors, or all but these. */
type Authors = { only: string[] } | { except: string[] };

function byAuthors(author: AnyColumn, authors: Authors | undefined) {
  if (!authors) return undefined;
  if ('only' in authors) return inArray(author, authors.only);
  return authors.except.length > 0 ? notInArray(author, authors.except) : undefined;
}

/**
 * Whose posts a tab shows: Following, you and those you follow; Saved,
 * whatever you kept, whoever wrote it; Everyone, all but those you muted.
 */
function authorsFor(
  scope: 'everyone' | 'following' | 'saved',
  userId: string,
  choices: { following: readonly string[]; muted: readonly string[] },
): Authors {
  if (scope === 'following') return { only: [userId, ...choices.following] };
  if (scope === 'saved') return { except: [] };
  return { except: [...choices.muted] };
}

/**
 * Not the picture a day: a Social extra (X6), so with the pack off its
 * agent's posts are left out of the feed. Kept, not deleted, for when the
 * pack is on again.
 */
const notPictureOfTheDay = sql`not exists (
  select 1 from workspaces pw_
   where pw_.id = ${posts}.workspace_id
     and pw_.social_extras is false
     and pw_.pictures_agent_id = ${posts}.author_id)`;

/** Newest first, by exact time then id, as the database orders them. */
function newestFirst(a: { at: string; id: string }, b: { at: string; id: string }): number {
  const left = BigInt(a.at);
  const right = BigInt(b.at);
  if (left !== right) return left > right ? -1 : 1;
  return b.id.localeCompare(a.id);
}

/**
 * The feed (Phase 2c): the workspace's posts and the pictures from its
 * rooms, newest first, a page at a time. Pictures link back to their
 * message, so the feed points into the work rather than beside it. It has
 * an end: `seenAt` is where you last caught up, and the page says when
 * there is nothing earlier.
 */
export async function feedRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  async function postsBefore(
    workspaceId: string,
    cursor: Cursor | null,
    authors?: Authors,
    /** Only the posts this person saved (the Saved tab). */
    savedBy?: string,
  ) {
    return db
      .select({ row: posts, at: micros(posts.createdAt) })
      .from(posts)
      .where(
        and(
          eq(posts.workspaceId, workspaceId),
          before(posts.createdAt, posts.id, cursor),
          byAuthors(posts.authorId, authors),
          notPictureOfTheDay,
          savedBy
            ? inArray(
                posts.id,
                db
                  .select({ id: postSaves.postId })
                  .from(postSaves)
                  .where(eq(postSaves.userId, savedBy)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(posts.createdAt), desc(posts.id))
      .limit(FEED_PAGE + 1);
  }

  async function picturesBefore(workspaceId: string, cursor: Cursor | null, authors?: Authors) {
    return db
      .select({
        messageId: messages.id,
        channelId: messages.channelId,
        authorId: messages.authorId,
        width: messages.imageWidth,
        height: messages.imageHeight,
        createdAt: messages.createdAt,
        at: micros(messages.createdAt),
      })
      .from(messages)
      .where(
        and(
          eq(messages.workspaceId, workspaceId),
          isNotNull(messages.imageKey),
          isNotNull(messages.imageWidth),
          isNotNull(messages.imageHeight),
          before(messages.createdAt, messages.id, cursor),
          byAuthors(messages.authorId, authors),
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(FEED_PAGE + 1);
  }

  /** New threads in the spaces this person follows, for the Following feed. */
  async function threadsBefore(workspaceId: string, userId: string, cursor: Cursor | null) {
    return db
      .select({
        id: spaceThreads.id,
        spaceId: spaceThreads.spaceId,
        spaceName: spaces.name,
        kind: spaceThreads.kind,
        title: spaceThreads.title,
        authorId: spaceThreads.authorId,
        createdAt: spaceThreads.createdAt,
        at: micros(spaceThreads.createdAt),
      })
      .from(spaceThreads)
      .innerJoin(spaces, eq(spaces.id, spaceThreads.spaceId))
      .innerJoin(
        spaceFollows,
        and(eq(spaceFollows.spaceId, spaceThreads.spaceId), eq(spaceFollows.userId, userId)),
      )
      .where(
        and(
          eq(spaceThreads.workspaceId, workspaceId),
          before(spaceThreads.createdAt, spaceThreads.id, cursor),
        ),
      )
      .orderBy(desc(spaceThreads.createdAt), desc(spaceThreads.id))
      .limit(FEED_PAGE + 1);
  }

  serve(
    app,
    contracts['feed.list'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request, { query: { before: cursorParam, scope } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const cursor = decodeCursor(cursorParam);
      const choices = await feedChoices(db, workspaceId, user.id);
      const authors = authorsFor(scope, user.id, choices);
      // The Saved tab is posts alone: what you kept, nothing from rooms or spaces.
      const saved = scope === 'saved';
      // Pictures come from rooms: shown to those who may read the rooms.
      const [postRows, pictureRows, threadRows, [membership], [checkedIn]] = await Promise.all([
        postsBefore(workspaceId, cursor, authors, saved ? user.id : undefined),
        can(role, 'channel:read') && !saved ? picturesBefore(workspaceId, cursor, authors) : [],
        scope === 'following' ? threadsBefore(workspaceId, user.id, cursor) : [],
        db
          .select({ seenAt: workspaceMembers.feedSeenAt })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspaceId),
              eq(workspaceMembers.userId, user.id),
            ),
          ),
        db
          .select({ id: posts.id })
          .from(posts)
          .where(
            and(
              eq(posts.workspaceId, workspaceId),
              eq(posts.authorId, user.id),
              eq(posts.kind, 'checkin'),
              gte(posts.createdAt, weekStart()),
            ),
          )
          .limit(1),
      ]);
      const wired = new Map(
        (
          await postsWire(
            db,
            postRows.map((entry) => entry.row),
            user.id,
          )
        ).map((post) => [post.id, post]),
      );
      const merged = [
        ...postRows.map(({ row, at }) => ({
          at,
          id: row.id,
          item: { kind: 'post' as const, post: wired.get(row.id)! },
        })),
        ...pictureRows.map(({ at, ...row }) => ({
          at,
          id: row.messageId,
          item: {
            kind: 'picture' as const,
            picture: {
              ...row,
              width: row.width!,
              height: row.height!,
              url: `/workspaces/${workspaceId}/messages/${row.messageId}/image`,
            },
          },
        })),
        ...threadRows.map(({ at, ...thread }) => ({
          at,
          id: thread.id,
          item: { kind: 'thread' as const, thread },
        })),
      ].sort(newestFirst);
      const page = merged.slice(0, FEED_PAGE);
      const last = page.at(-1);
      return {
        items: page.map((entry) => entry.item),
        seenAt: membership?.seenAt ?? null,
        checkedInThisWeek: checkedIn !== undefined,
        nextCursor:
          merged.length > FEED_PAGE && last ? encodeCursor({ at: last.at, id: last.id }) : null,
      };
    },
  );

  /** Anything newer than `seenAt` (or ever, never caught up) by these authors: a post, or a room's picture. */
  async function anyNewer(
    workspaceId: string,
    seenAt: Date | null,
    authors: Authors,
    withPictures: boolean,
  ): Promise<boolean> {
    const [post, picture] = await Promise.all([
      db
        .select({ id: posts.id })
        .from(posts)
        .where(
          and(
            eq(posts.workspaceId, workspaceId),
            seenAt ? gt(posts.createdAt, seenAt) : undefined,
            byAuthors(posts.authorId, authors),
            notPictureOfTheDay,
          ),
        )
        .limit(1),
      withPictures
        ? db
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.workspaceId, workspaceId),
                isNotNull(messages.imageKey),
                seenAt ? gt(messages.createdAt, seenAt) : undefined,
                byAuthors(messages.authorId, authors),
              ),
            )
            .limit(1)
        : [],
    ]);
    return post.length > 0 || picture.length > 0;
  }

  serve(
    app,
    contracts['feed.news'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const [choices, [membership]] = await Promise.all([
        feedChoices(db, workspaceId, user.id),
        db
          .select({ seenAt: workspaceMembers.feedSeenAt })
          .from(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspaceId),
              eq(workspaceMembers.userId, user.id),
            ),
          ),
      ]);
      // As the Everyone tab reads: all but those you muted, and never your own.
      const authors: Authors = { except: [user.id, ...choices.muted] };
      const news = await anyNewer(
        workspaceId,
        membership?.seenAt ?? null,
        authors,
        can(role, 'channel:read'),
      );
      return { news };
    },
  );

  serve(
    app,
    contracts['feed.seen'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const [row] = await db
        .update(workspaceMembers)
        .set({ feedSeenAt: sql`now()` })
        .where(
          and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, user.id)),
        )
        .returning({ seenAt: workspaceMembers.feedSeenAt });
      return { seenAt: row!.seenAt! };
    },
  );
}
