import { chatBridges, type Database } from '@robis/database';
import { type ChatProvider, defangLinks, discordEscape, isUuid, slackEscape } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { type Asker, answerCommand, type Reply } from '../chat/answer.ts';
import {
  type ChatAsked,
  type ChatCommand,
  discordRequestOf,
  slackRequestOf,
} from '../chat/commands.ts';
import { postSlackReply } from '../chat/slack-reply.ts';
import { replayKey, type Verdict, verifyDiscord, verifySlack } from '../chat/verify.ts';
import { ApiError } from '../errors.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit, strike } from '../plugins/rate-limit.ts';

/**
 * Commands from Slack and Discord (`chat-bridge.ts`): `/robis new <title>`,
 * `/robis link` and `/robis unlink`, and the message action "Record as
 * decision in Robis" (X3), at a public address per workspace and app. Each is believed only when signed by the workspace's own app, over
 * the exact bytes sent, within five minutes, and never twice: a request
 * already seen (by its time and bytes, however its signature is written)
 * is refused, so one caught on the wire cannot be replayed. And only from
 * one Slack team or Discord server: the first signed command pins the
 * bridge to its team, and any other is refused. The same refusal whatever
 * is wrong, so the address says nothing about which workspaces are
 * connected. Neither body nor signature is logged. Discord's check of the
 * address (a ping) is answered once signed.
 */

/** The largest body read: a command is a few hundred bytes. */
const INBOUND_MAX_BYTES = 64 * 1024;
/** Commands one network may send a minute, signed or not. */
const PER_NETWORK_PER_MINUTE = 120;
/** How long a request is remembered: past the five minutes either way it is stale anyway. */
const SEEN_WINDOW_MS = 11 * 60_000;

/** Discord's answers: pong, and a message seen only by whoever typed the command. */
const DISCORD_PONG = 1;
const DISCORD_MESSAGE = 4;
const DISCORD_EPHEMERAL = 64;
/** A direct message names no server, so it cannot be told apart from another server's. */
const DIRECT_MESSAGE_REFUSAL =
  'Type /robis in a channel of your team’s Discord server, not in a direct message.';
const DIRECT_DECISION_REFUSAL =
  'Robis never records a decision from a direct message. Choose a message in a channel of your team’s Discord server.';

/** The answer from a Discord direct message, which names no server. */
const directRefusal = (command: ChatCommand): Reply => ({
  text: command.kind === 'decision' ? DIRECT_DECISION_REFUSAL : DIRECT_MESSAGE_REFUSAL,
});

const header = (request: FastifyRequest, name: string) => {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
};

function jsonOf(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    return null;
  }
}

export async function chatInboundRoutes(
  app: FastifyInstance,
  opts: { db: Database; webOrigin: string },
) {
  const { db, webOrigin } = opts;

  async function bridgeOf(workspaceId: string, provider: ChatProvider) {
    if (!isUuid(workspaceId)) return null;
    const [row] = await db
      .select()
      .from(chatBridges)
      .where(and(eq(chatBridges.workspaceId, workspaceId), eq(chatBridges.provider, provider)));
    return row ?? null;
  }

  type Bridge = typeof chatBridges.$inferSelect;

  /** Refused unless good, and refused if this very request has been seen before. */
  async function believe(
    request: FastifyRequest,
    verdict: Verdict,
    bridge: Bridge,
    timestamp: string,
    body: Buffer,
  ) {
    if (verdict !== 'ok') throw ApiError.unauthorized();
    const seen = replayKey(bridge.provider as ChatProvider, bridge.workspaceId, timestamp, body);
    if ((await strike(app.rateStore, 'chat-seen', seen, SEEN_WINDOW_MS)) > 1) {
      request.log.warn('chat command refused: a request seen before');
      throw ApiError.unauthorized();
    }
  }

  /**
   * Whether a command comes from the team or server this bridge answers.
   * The first signed command pins it; after that, any other is refused.
   */
  async function fromPinnedTeam(request: FastifyRequest, bridge: Bridge, teamId: string) {
    if (bridge.teamId !== null) return bridge.teamId === teamId;
    const [pinned] = await db
      .update(chatBridges)
      .set({ teamId })
      .where(
        and(
          eq(chatBridges.workspaceId, bridge.workspaceId),
          eq(chatBridges.provider, bridge.provider),
          isNull(chatBridges.teamId),
          // Not if the key changed since this command was checked against it.
          eq(chatBridges.verifyKey, bridge.verifyKey),
        ),
      )
      .returning({ teamId: chatBridges.teamId });
    if (pinned) {
      request.log.info({ provider: bridge.provider }, 'chat bridge pinned to its first team');
      return true;
    }
    // Another command got there first: it decides.
    const fresh = await bridgeOf(bridge.workspaceId, bridge.provider as ChatProvider);
    return fresh?.teamId === teamId;
  }

  /** The answer to a believed command, once it is known to come from the pinned team. */
  async function answerFrom(
    request: FastifyRequest,
    bridge: Bridge,
    asked: ChatAsked & { teamId: string },
  ): Promise<Reply> {
    if (!(await fromPinnedTeam(request, bridge, asked.teamId))) {
      request.log.warn({ provider: bridge.provider }, 'chat command refused: another team');
      throw ApiError.unauthorized();
    }
    const asker: Asker = {
      workspaceId: bridge.workspaceId,
      provider: bridge.provider as ChatProvider,
      teamId: asked.teamId,
      externalId: asked.externalId,
      handle: asked.handle,
      defaultProjectId: bridge.defaultProjectId,
    };
    return answerCommand(deps(request), asker, asked.command);
  }

  const deps = (request: FastifyRequest) => ({
    db,
    rateStore: app.rateStore,
    webOrigin,
    requestId: request.id,
  });

  app.register(async (hook) => {
    // The bytes as sent, since the signatures are over exactly those.
    const raw = { parseAs: 'buffer' as const, bodyLimit: INBOUND_MAX_BYTES };
    hook.removeContentTypeParser('application/json');
    hook.addContentTypeParser('application/json', raw, (_request, body, done) => done(null, body));
    hook.addContentTypeParser('application/x-www-form-urlencoded', raw, (_request, body, done) =>
      done(null, body),
    );
    const limit = rateLimit({
      name: 'chat-inbound',
      limit: PER_NETWORK_PER_MINUTE,
      windowMs: 60_000,
      key: (request) => networkOf(request.ip),
    });

    hook.post(
      '/chat/slack/:workspaceId',
      { bodyLimit: INBOUND_MAX_BYTES, preHandler: limit },
      async (request, reply) => {
        const { workspaceId } = request.params as { workspaceId: string };
        const bridge = await bridgeOf(workspaceId, 'slack');
        if (!bridge || !(request.body instanceof Buffer)) throw ApiError.unauthorized();
        const timestamp = header(request, 'x-slack-request-timestamp') ?? '';
        const verdict = verifySlack({
          secret: bridge.verifyKey,
          timestamp,
          signature: header(request, 'x-slack-signature'),
          body: request.body,
        });
        await believe(request, verdict, bridge, timestamp, request.body);
        const asked = slackRequestOf(request.body);
        if (!asked) throw ApiError.badRequest('Not a slash command', 'bad_command');
        if (asked.kind === 'ssl_check') return reply.code(200).send();
        const answer = await answerFrom(request, bridge, asked);
        // Words that came from people have their addresses broken; our own link stays whole.
        const text = [slackEscape(defangLinks(answer.text)), answer.link].filter(Boolean).join(' ');
        if (asked.responseUrl === undefined) {
          return reply.code(200).send({ response_type: 'ephemeral', text });
        }
        // A shortcut takes no words in its reply: they go to Slack's answer
        // address once the quick 200 Slack waits for is on its way.
        void postSlackReply(request.log, asked.responseUrl, text);
        return reply.code(200).send();
      },
    );

    hook.post(
      '/chat/discord/:workspaceId',
      { bodyLimit: INBOUND_MAX_BYTES, preHandler: limit },
      async (request, reply) => {
        const { workspaceId } = request.params as { workspaceId: string };
        const bridge = await bridgeOf(workspaceId, 'discord');
        if (!bridge || !(request.body instanceof Buffer)) throw ApiError.unauthorized();
        const timestamp = header(request, 'x-signature-timestamp') ?? '';
        const verdict = verifyDiscord({
          publicKey: bridge.verifyKey,
          timestamp,
          signature: header(request, 'x-signature-ed25519'),
          body: request.body,
        });
        await believe(request, verdict, bridge, timestamp, request.body);
        const asked = discordRequestOf(jsonOf(request.body));
        if (!asked) throw ApiError.badRequest('Not a Robis command', 'bad_command');
        if (asked.kind === 'ping') return reply.code(200).send({ type: DISCORD_PONG });
        const answer: Reply =
          asked.teamId === null
            ? directRefusal(asked.command)
            : await answerFrom(request, bridge, { ...asked, teamId: asked.teamId });
        return reply.code(200).send({
          type: DISCORD_MESSAGE,
          data: {
            // Our own link stays as it is, so Discord can open it.
            content: [discordEscape(defangLinks(answer.text)), answer.link]
              .filter(Boolean)
              .join(' '),
            flags: DISCORD_EPHEMERAL,
            allowed_mentions: { parse: [] },
          },
        });
      },
    );
  });
}
