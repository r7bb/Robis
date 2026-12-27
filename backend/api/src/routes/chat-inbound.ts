import { createHash } from 'node:crypto';
import { chatBridges, type Database } from '@robis/database';
import { type ChatProvider, discordEscape, isUuid, slackEscape } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { answerCommand } from '../chat/answer.ts';
import { discordRequestOf, slackRequestOf } from '../chat/commands.ts';
import { type Verdict, verifyDiscord, verifySlack } from '../chat/verify.ts';
import { ApiError } from '../errors.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit, strike } from '../plugins/rate-limit.ts';

/**
 * Commands from Slack and Discord (`chat-bridge.ts`): `/robis new <title>`,
 * `/robis link` and `/robis unlink`, at a public address per workspace and
 * app. Each is believed only when signed by the workspace's own app, over
 * the exact bytes sent, within five minutes, and never twice: a signature
 * already seen is refused, so a request caught on the wire cannot be
 * replayed. The same refusal whatever is wrong, so the address says nothing
 * about which workspaces are connected. Neither body nor signature is
 * logged. Discord's check of the address (a ping) is answered once signed.
 */

/** The largest body read: a command is a few hundred bytes. */
const INBOUND_MAX_BYTES = 64 * 1024;
/** Commands one network may send a minute, signed or not. */
const PER_NETWORK_PER_MINUTE = 120;
/** How long a signature is remembered: past the five minutes either way it is stale anyway. */
const SEEN_WINDOW_MS = 11 * 60_000;

/** Discord's answers: pong, and a message seen only by whoever typed the command. */
const DISCORD_PONG = 1;
const DISCORD_MESSAGE = 4;
const DISCORD_EPHEMERAL = 64;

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

  /** Refused unless good, and refused if this signature has been seen before. */
  async function believe(request: FastifyRequest, verdict: Verdict, signature: string) {
    if (verdict !== 'ok') throw ApiError.unauthorized();
    const seen = createHash('sha256').update(signature).digest('base64url');
    if ((await strike(app.rateStore, 'chat-seen', seen, SEEN_WINDOW_MS)) > 1) {
      request.log.warn('chat command refused: a signature seen before');
      throw ApiError.unauthorized();
    }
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
        const signature = header(request, 'x-slack-signature') ?? '';
        const verdict = verifySlack({
          secret: bridge.verifyKey,
          timestamp: header(request, 'x-slack-request-timestamp'),
          signature,
          body: request.body,
        });
        await believe(request, verdict, signature);
        const asked = slackRequestOf(request.body);
        if (!asked) throw ApiError.badRequest('Not a slash command', 'bad_command');
        if (asked.kind === 'ssl_check') return reply.code(200).send();
        const answer = await answerCommand(
          deps(request),
          {
            workspaceId: bridge.workspaceId,
            provider: 'slack',
            externalId: asked.externalId,
            defaultProjectId: bridge.defaultProjectId,
          },
          asked.command,
        );
        const text = [answer.text, answer.link].filter(Boolean).join(' ');
        return reply.code(200).send({ response_type: 'ephemeral', text: slackEscape(text) });
      },
    );

    hook.post(
      '/chat/discord/:workspaceId',
      { bodyLimit: INBOUND_MAX_BYTES, preHandler: limit },
      async (request, reply) => {
        const { workspaceId } = request.params as { workspaceId: string };
        const bridge = await bridgeOf(workspaceId, 'discord');
        if (!bridge || !(request.body instanceof Buffer)) throw ApiError.unauthorized();
        const signature = header(request, 'x-signature-ed25519') ?? '';
        const verdict = verifyDiscord({
          publicKey: bridge.verifyKey,
          timestamp: header(request, 'x-signature-timestamp'),
          signature,
          body: request.body,
        });
        await believe(request, verdict, signature);
        const asked = discordRequestOf(jsonOf(request.body));
        if (!asked) throw ApiError.badRequest('Not a Robis command', 'bad_command');
        if (asked.kind === 'ping') return reply.code(200).send({ type: DISCORD_PONG });
        const answer = await answerCommand(
          deps(request),
          {
            workspaceId: bridge.workspaceId,
            provider: 'discord',
            externalId: asked.externalId,
            defaultProjectId: bridge.defaultProjectId,
          },
          asked.command,
        );
        return reply.code(200).send({
          type: DISCORD_MESSAGE,
          data: {
            // Our own link stays as it is, so Discord can open it.
            content: [discordEscape(answer.text), answer.link].filter(Boolean).join(' '),
            flags: DISCORD_EPHEMERAL,
            allowed_mentions: { parse: [] },
          },
        });
      },
    );
  });
}
