import { generateSessionToken, hashSessionToken } from '@robis/auth';
import {
  type Database,
  directDownloads,
  directMessages,
  HEADLINE_MARKS,
  HEADLINE_OPTIONS,
  headlineParts,
  recordAudit,
  users,
  workspaces,
} from '@robis/database';
import {
  contracts,
  DIRECT_DOWNLOAD_MAX_MESSAGES,
  DIRECT_DOWNLOAD_MINUTES,
  slugify,
} from '@robis/shared';
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { notThere, requireDirect } from './access.ts';
import { conversationsWire, myConversations } from './wire.ts';

/**
 * What is kept of direct messages, and how a person finds and takes away
 * their own: search across their conversations, a download of them, and
 * the owner's retention period. Each reads through the caller's own
 * current participant rows, as every direct route does; none takes a
 * workspace alone.
 */

/** Hits a search returns: the latest, which is what anyone looks for. */
const SEARCH_RESULTS = 20;
/** Searches a minute: someone typing, paused on every few letters. */
const SEARCHES_PER_MINUTE = 60;
/** A link's token, as `generateSessionToken` makes it: 32 bytes, base64url. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Every conversation a download holds: far beyond what anyone has. */
const DOWNLOAD_CONVERSATIONS = 10_000;

type SearchRow = {
  id: string;
  conversation_id: string;
  author_name: string;
  created_at: string | Date;
  snippet: string;
};

/**
 * Your messages matching `query`, the latest first. The same three
 * conditions as `loadConversation`, joined in: a conversation here, your
 * place in it not left, and that place no older than your membership.
 * Words by someone you blocked are left out, as they are folded away.
 */
async function searchMine(db: Database, workspaceId: string, me: string, query: string) {
  const typed = query.replaceAll('\u0000', '').trim();
  if (!typed) return [];
  const rows = await db.execute<SearchRow>(sql`
    with q as (select websearch_to_tsquery('english', ${typed}) as query),
    hits as (
      select m.id, m.conversation_id, m.author_id, m.body, m.created_at
        from direct_messages m
        join direct_participants p
          on p.conversation_id = m.conversation_id and p.user_id = ${me} and p.left_at is null
        join direct_conversations c
          on c.id = m.conversation_id and c.workspace_id = ${workspaceId}
        join workspace_members wm
          on wm.workspace_id = c.workspace_id and wm.user_id = ${me}
         and p.joined_at >= wm.created_at,
        q
       where m.workspace_id = ${workspaceId}
         and m.search_vector @@ q.query
         and not exists (
           select 1 from direct_blocks b
            where b.workspace_id = ${workspaceId}
              and b.blocker_id = ${me} and b.blocked_id = m.author_id
         )
       order by m.created_at desc, m.id desc
       limit ${SEARCH_RESULTS}
    )
    select h.id, h.conversation_id, u.name as author_name, h.created_at,
           ts_headline('english', translate(h.body, ${HEADLINE_MARKS}::text, ''), q.query,
                       ${HEADLINE_OPTIONS}::text) as snippet
      from hits h
      join users u on u.id = h.author_id, q
     order by h.created_at desc, h.id desc
  `);
  return [...rows].map((row) => ({
    messageId: row.id,
    conversationId: row.conversation_id,
    authorName: row.author_name,
    parts: headlineParts(row.snippet),
    createdAt: new Date(row.created_at),
  }));
}

/**
 * Refuse a download too large to build in one go: the messages in your
 * current conversations, counted through the same three conditions as
 * every read, past `DIRECT_DOWNLOAD_MAX_MESSAGES`.
 */
async function assertDownloadable(db: Database, workspaceId: string, me: string) {
  const [row] = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from (
      select 1
        from direct_messages m
        join direct_participants p
          on p.conversation_id = m.conversation_id and p.user_id = ${me} and p.left_at is null
        join direct_conversations c
          on c.id = m.conversation_id and c.workspace_id = ${workspaceId}
        join workspace_members wm
          on wm.workspace_id = c.workspace_id and wm.user_id = ${me}
         and p.joined_at >= wm.created_at
       where m.workspace_id = ${workspaceId}
       limit ${DIRECT_DOWNLOAD_MAX_MESSAGES + 1}
    ) mine
  `);
  if ((row?.n ?? 0) > DIRECT_DOWNLOAD_MAX_MESSAGES) {
    throw ApiError.conflict(
      `A download holds up to ${DIRECT_DOWNLOAD_MAX_MESSAGES.toLocaleString('en-GB')} messages, and you have more. Leave or tidy some conversations first.`,
      'direct_download_too_large',
    );
  }
}

/** Everything of yours a download holds: your current conversations and every word in them. */
async function downloadOf(db: Database, workspaceId: string, me: string) {
  const rows = await myConversations(db, workspaceId, me, undefined, DOWNLOAD_CONVERSATIONS);
  const conversations = await conversationsWire(db, rows, me);
  const ids = conversations.map((conversation) => conversation.id);
  const messages =
    ids.length === 0
      ? []
      : await db
          .select({
            id: directMessages.id,
            conversationId: directMessages.conversationId,
            authorName: users.name,
            body: directMessages.body,
            createdAt: directMessages.createdAt,
            editedAt: directMessages.editedAt,
            replyToId: directMessages.replyToId,
            imageKey: directMessages.imageKey,
          })
          .from(directMessages)
          .innerJoin(users, eq(users.id, directMessages.authorId))
          .where(
            and(
              eq(directMessages.workspaceId, workspaceId),
              inArray(directMessages.conversationId, ids),
            ),
          )
          .orderBy(asc(directMessages.createdAt), asc(directMessages.id));
  const byConversation = new Map<string, typeof messages>();
  // Built up here and nowhere else; copying each list per message would be quadratic.
  for (const message of messages) {
    const list = byConversation.get(message.conversationId);
    if (list) list.push(message);
    else byConversation.set(message.conversationId, [message]);
  }
  return conversations.map((conversation) => ({
    id: conversation.id,
    isGroup: conversation.isGroup,
    with: conversation.people.map((person) => person.name),
    readOnly: conversation.readOnly,
    createdAt: conversation.createdAt,
    messages: (byConversation.get(conversation.id) ?? []).map((message) => ({
      id: message.id,
      author: message.authorName,
      body: message.body,
      createdAt: message.createdAt,
      editedAt: message.editedAt,
      replyToId: message.replyToId,
      // The picture stays where it is; the download says one was there.
      picture: message.imageKey !== null,
    })),
  }));
}

export async function directArchiveRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /*
   * The owner's retention period: how long any direct message here is
   * kept. The trail records the setting, never what it deletes.
   */
  serve(
    app,
    contracts['workspaces.setDirectRetention'],
    { preHandler: [requireAuth, requireDirect(db, 'direct:configure', { whenOff: true })] },
    async (request, { body: { days } }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(workspaces)
          .set({ directRetentionDays: days, updatedAt: new Date() })
          .where(eq(workspaces.id, workspaceId))
          .returning({ id: workspaces.id });
        if (!row) throw notThere();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.direct_retention',
          payload: { days },
        });
      });
      return { directRetentionDays: days };
    },
  );

  serve(
    app,
    contracts['direct.search'],
    {
      preHandler: [
        requireAuth,
        requireDirect(db, 'workspace:read'),
        rateLimit({ name: 'direct-search', limit: SEARCHES_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { query: { q } }) => {
      const { workspaceId } = currentMembership(request);
      return { results: await searchMine(db, workspaceId, currentUser(request).id, q) };
    },
  );

  /*
   * A link to download your own messages, made on request: only its hash
   * is kept, and it works for minutes, once, and only in your session, so a
   * copied or logged address is no use to anyone. Asking for one is not
   * in the trail: what you take of your own words is your business.
   */
  serve(
    app,
    contracts['direct.downloadLink'],
    {
      preHandler: [
        requireAuth,
        requireDirect(db, 'workspace:read'),
        rateLimit({ name: 'direct-download', limit: 10, windowMs: 60_000 }),
      ],
    },
    async (request, _input, reply) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      await assertDownloadable(db, workspaceId, me);
      const token = generateSessionToken();
      const expiresAt = new Date(Date.now() + DIRECT_DOWNLOAD_MINUTES * 60_000);
      await db.transaction(async (tx) => {
        // One link at a time: a new one replaces any you had.
        await tx
          .delete(directDownloads)
          .where(and(eq(directDownloads.workspaceId, workspaceId), eq(directDownloads.userId, me)));
        await tx
          .insert(directDownloads)
          .values({ workspaceId, userId: me, linkHash: hashSessionToken(token), expiresAt });
      });
      reply.status(201);
      return { url: `/api/workspaces/${workspaceId}/direct/download/${token}`, expiresAt };
    },
  );

  /*
   * The download. The token is spent in the one statement that finds it,
   * so two requests with one link cannot both have it; it must be the
   * caller's own, here, unexpired. No HEAD: a prefetch or a scanner must
   * not spend the link, and nor may another site. Every failure is the
   * same 404 as everything else here.
   */
  app.get(
    '/workspaces/:workspaceId/direct/download/:token',
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')], exposeHeadRoute: false },
    async (request, reply) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const { token } = request.params as { token: string };
      if (!TOKEN.test(token)) throw notThere();
      if (request.headers['sec-fetch-site'] === 'cross-site') throw notThere();
      // Before the link is spent, so one refused for its size can be tried again.
      await assertDownloadable(db, workspaceId, me);

      const [spent] = await db
        .delete(directDownloads)
        .where(
          and(
            eq(directDownloads.linkHash, hashSessionToken(token)),
            eq(directDownloads.workspaceId, workspaceId),
            eq(directDownloads.userId, me),
            gt(directDownloads.expiresAt, new Date()),
          ),
        )
        .returning({ id: directDownloads.id });
      if (!spent) throw notThere();

      const [workspace] = await db
        .select({ name: workspaces.name, slug: workspaces.slug })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      const body = JSON.stringify(
        {
          workspace: workspace?.name ?? '',
          downloadedAt: new Date(),
          conversations: await downloadOf(db, workspaceId, me),
        },
        null,
        2,
      );
      const name = `${slugify(workspace?.slug ?? 'workspace') || 'workspace'}-direct-messages.json`;
      return reply
        .header('content-type', 'application/json; charset=utf-8')
        .header('content-disposition', `attachment; filename="${name}"`)
        .header('cache-control', 'private, no-store')
        .header('x-content-type-options', 'nosniff')
        .send(body);
    },
  );
}
