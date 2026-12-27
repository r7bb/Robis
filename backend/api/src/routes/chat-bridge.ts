import { hashSessionToken } from '@robis/auth';
import {
  chatBridges,
  chatFeeds,
  chatIdentities,
  chatLinkRequests,
  type Database,
  holdLock,
  recordAudit,
} from '@robis/database';
import {
  CHAT_FEEDS_MAX,
  CHAT_PROVIDER_NAMES,
  type ChatEvent,
  type ChatProvider,
  contracts,
  isChatVerifyKey,
  keyEnding,
} from '@robis/shared';
import { and, count, eq, gt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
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
import { loadProject } from './projects.ts';

/**
 * Slack and Discord (`chat-bridge.ts`), for admins: connect each app with
 * its key and the board issues filed from it go on, disconnect it, and add,
 * change or remove a board's feed to a channel. A key or webhook address
 * goes in and only its last four characters ever come back. Every change is
 * in the audit trail, without the key or address. And for each member: confirm
 * the link `/robis link` made, see which apps they are linked to, and unlink.
 */

/** Settings changes a minute, per admin: far past anyone clicking. */
const CHANGES_PER_MINUTE = 30;
/** Links confirmed a minute, per person. */
const CONFIRMS_PER_MINUTE = 10;

const inboundPath = (provider: ChatProvider, workspaceId: string) =>
  `/api/chat/${provider}/${workspaceId}`;

const feedWire = (row: typeof chatFeeds.$inferSelect) => ({
  id: row.id,
  projectId: row.projectId,
  provider: row.provider as ChatProvider,
  urlEnding: keyEnding(row.url),
  events: row.events as ChatEvent[],
  enabled: row.enabled,
  lastSentAt: row.lastSentAt,
  lastError: row.lastError,
  createdAt: row.createdAt,
});

export async function chatBridgeRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const changes = rateLimit({
    name: 'chat-settings',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });
  const admin = [requireAuth, requireMembership(db, 'webhook:manage')];
  const adminWrite = [...admin, changes];
  const member = [requireAuth, requireMembership(db, 'workspace:read')];

  async function linkedCount(workspaceId: string, provider: ChatProvider) {
    const [{ n } = { n: 0 }] = await db
      .select({ n: count() })
      .from(chatIdentities)
      .where(
        and(eq(chatIdentities.workspaceId, workspaceId), eq(chatIdentities.provider, provider)),
      );
    return n;
  }

  async function bridgeWire(row: typeof chatBridges.$inferSelect) {
    const provider = row.provider as ChatProvider;
    return {
      provider,
      keyEnding: keyEnding(row.verifyKey),
      defaultProjectId: row.defaultProjectId,
      inboundPath: inboundPath(provider, row.workspaceId),
      linkedPeople: await linkedCount(row.workspaceId, provider),
      createdAt: row.createdAt,
    };
  }

  async function feedIn(workspaceId: string, feedId: string) {
    const [row] = await db
      .select()
      .from(chatFeeds)
      .where(and(eq(chatFeeds.id, feedId), eq(chatFeeds.workspaceId, workspaceId)));
    if (!row) throw ApiError.notFound('Feed not found');
    return row;
  }

  serve(app, contracts['chat.settings'], { preHandler: admin }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const [bridges, feeds] = await Promise.all([
      db.select().from(chatBridges).where(eq(chatBridges.workspaceId, workspaceId)),
      db
        .select()
        .from(chatFeeds)
        .where(eq(chatFeeds.workspaceId, workspaceId))
        .orderBy(chatFeeds.createdAt),
    ]);
    return {
      bridges: await Promise.all(bridges.map(bridgeWire)),
      feeds: feeds.map(feedWire),
    };
  });

  serve(
    app,
    contracts['chat.connect'],
    { preHandler: adminWrite },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const { provider } = params;
      const key = body.verifyKey ?? null;
      if (key !== null && !isChatVerifyKey(provider, key)) {
        throw ApiError.badRequest(
          provider === 'slack'
            ? 'Paste the Signing Secret from your Slack app’s Basic Information page.'
            : 'Paste the Public Key from your Discord app’s General Information page: 64 letters and digits.',
          'bad_key',
        );
      }
      if (body.defaultProjectId) await loadProject(db, workspaceId, body.defaultProjectId);
      const saved = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ provider: chatBridges.provider })
          .from(chatBridges)
          .where(and(eq(chatBridges.workspaceId, workspaceId), eq(chatBridges.provider, provider)));
        if (!existing && key === null) {
          throw ApiError.badRequest('Paste the app’s key to connect it', 'key_required');
        }
        const [row] = await tx
          .insert(chatBridges)
          .values({
            workspaceId,
            provider,
            verifyKey: key ?? '',
            defaultProjectId: body.defaultProjectId,
            createdBy: currentUser(request).id,
          })
          .onConflictDoUpdate({
            target: [chatBridges.workspaceId, chatBridges.provider],
            set: {
              ...(key === null ? {} : { verifyKey: key }),
              defaultProjectId: body.defaultProjectId,
              updatedAt: new Date(),
            },
          })
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: existing ? 'chat.updated' : 'chat.connected',
          payload: { app: CHAT_PROVIDER_NAMES[provider], keyChanged: key !== null },
        });
        return row!;
      });
      return { bridge: await bridgeWire(saved) };
    },
  );

  serve(
    app,
    contracts['chat.disconnect'],
    { preHandler: adminWrite },
    async (request, { params }, reply) => {
      const { workspaceId } = currentMembership(request);
      const { provider } = params;
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(chatBridges)
          .where(and(eq(chatBridges.workspaceId, workspaceId), eq(chatBridges.provider, provider)))
          .returning({ provider: chatBridges.provider });
        if (gone.length === 0)
          throw ApiError.notFound(`Not connected to ${CHAT_PROVIDER_NAMES[provider]}`);
        // Nobody stays linked to an app the workspace no longer uses.
        await tx
          .delete(chatIdentities)
          .where(
            and(eq(chatIdentities.workspaceId, workspaceId), eq(chatIdentities.provider, provider)),
          );
        await tx
          .delete(chatLinkRequests)
          .where(
            and(
              eq(chatLinkRequests.workspaceId, workspaceId),
              eq(chatLinkRequests.provider, provider),
            ),
          );
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'chat.disconnected',
          payload: { app: CHAT_PROVIDER_NAMES[provider] },
        });
      });
      return reply.code(204).send();
    },
  );

  serve(
    app,
    contracts['chat.feeds.create'],
    { preHandler: adminWrite },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, body.projectId);
      const created = await db.transaction(async (tx) => {
        // One at a time per workspace, so two adds cannot both pass the cap.
        await holdLock(tx, `chat-feeds:${workspaceId}`);
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(chatFeeds)
          .where(eq(chatFeeds.workspaceId, workspaceId));
        if (n >= CHAT_FEEDS_MAX) {
          throw ApiError.conflict(
            `A workspace has at most ${CHAT_FEEDS_MAX} Slack and Discord feeds.`,
            'chat_feeds_max',
          );
        }
        const [row] = await tx
          .insert(chatFeeds)
          .values({
            workspaceId,
            projectId: project.id,
            provider: body.provider,
            url: body.url,
            events: [...new Set(body.events)],
            createdBy: currentUser(request).id,
          })
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: project.id,
          eventType: 'chat.feed_added',
          payload: {
            app: CHAT_PROVIDER_NAMES[body.provider],
            name: project.name,
            events: row!.events,
          },
        });
        return row!;
      });
      return { feed: feedWire(created) };
    },
  );

  serve(
    app,
    contracts['chat.feeds.update'],
    { preHandler: adminWrite },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const feed = await feedIn(workspaceId, params.feedId);
      // Nothing asked for, nothing changed or recorded.
      if (body.enabled === undefined && !body.events) return { feed: feedWire(feed) };
      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(chatFeeds)
          .set({
            ...(body.enabled === undefined ? {} : { enabled: body.enabled }),
            ...(body.events ? { events: [...new Set(body.events)] } : {}),
          })
          .where(and(eq(chatFeeds.id, feed.id), eq(chatFeeds.workspaceId, workspaceId)))
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: feed.projectId,
          eventType: 'chat.feed_changed',
          payload: {
            app: CHAT_PROVIDER_NAMES[feed.provider as ChatProvider],
            enabled: row!.enabled,
            events: row!.events,
          },
        });
        return row!;
      });
      return { feed: feedWire(updated) };
    },
  );

  serve(
    app,
    contracts['chat.feeds.delete'],
    { preHandler: adminWrite },
    async (request, { params }, reply) => {
      const { workspaceId } = currentMembership(request);
      const feed = await feedIn(workspaceId, params.feedId);
      await db.transaction(async (tx) => {
        await tx
          .delete(chatFeeds)
          .where(and(eq(chatFeeds.id, feed.id), eq(chatFeeds.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: feed.projectId,
          eventType: 'chat.feed_removed',
          payload: { app: CHAT_PROVIDER_NAMES[feed.provider as ChatProvider] },
        });
      });
      return reply.code(204).send();
    },
  );

  serve(
    app,
    contracts['chat.link.confirm'],
    {
      preHandler: [
        ...member,
        rateLimit({ name: 'chat-link-confirm', limit: CONFIRMS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind !== 'human') {
        throw ApiError.forbidden('Only a person links their own Slack or Discord account');
      }
      const provider = await db.transaction(async (tx) => {
        // Spent as it is read, so the same link cannot be confirmed twice.
        const [spent] = await tx
          .delete(chatLinkRequests)
          .where(
            and(
              eq(chatLinkRequests.linkHash, hashSessionToken(body.token)),
              eq(chatLinkRequests.workspaceId, workspaceId),
              gt(chatLinkRequests.expiresAt, new Date()),
            ),
          )
          .returning();
        if (!spent) {
          throw ApiError.notFound(
            'That link has expired or was already used. Type /robis link again for a new one.',
          );
        }
        const chosen = spent.provider as ChatProvider;
        // One account there per member, and one member per account there: an
        // older link on either side gives way to this one.
        await tx
          .delete(chatIdentities)
          .where(
            and(
              eq(chatIdentities.workspaceId, workspaceId),
              eq(chatIdentities.provider, chosen),
              eq(chatIdentities.userId, user.id),
            ),
          );
        await tx
          .delete(chatIdentities)
          .where(
            and(
              eq(chatIdentities.workspaceId, workspaceId),
              eq(chatIdentities.provider, chosen),
              eq(chatIdentities.externalId, spent.externalId),
            ),
          );
        await tx.insert(chatIdentities).values({
          workspaceId,
          provider: chosen,
          externalId: spent.externalId,
          userId: user.id,
        });
        // Which app, never the id there: that is kept beside the link alone.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'member',
          entityId: user.id,
          eventType: 'chat.member_linked',
          payload: { app: CHAT_PROVIDER_NAMES[chosen] },
        });
        return chosen;
      });
      return { provider };
    },
  );

  serve(app, contracts['chat.link.mine'], { preHandler: member }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const rows = await db
      .select({ provider: chatIdentities.provider })
      .from(chatIdentities)
      .where(
        and(
          eq(chatIdentities.workspaceId, workspaceId),
          eq(chatIdentities.userId, currentUser(request).id),
        ),
      );
    return { linked: rows.map((row) => row.provider as ChatProvider) };
  });

  serve(
    app,
    contracts['chat.link.forget'],
    { preHandler: [...member, changes] },
    async (request, { params }, reply) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(chatIdentities)
          .where(
            and(
              eq(chatIdentities.workspaceId, workspaceId),
              eq(chatIdentities.provider, params.provider),
              eq(chatIdentities.userId, user.id),
            ),
          )
          .returning({ userId: chatIdentities.userId });
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'member',
          entityId: user.id,
          eventType: 'chat.member_unlinked',
          payload: { app: CHAT_PROVIDER_NAMES[params.provider] },
        });
      });
      return reply.code(204).send();
    },
  );
}
