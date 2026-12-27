import { z } from 'zod';
import {
  CHAT_EVENTS,
  CHAT_PROVIDERS,
  type ChatProvider,
  isChatWebhookUrl,
} from '../chat-bridge.ts';
import { uuid } from '../schemas.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Slack and Discord (see `chat-bridge.ts`), for admins: connect each with
 * its app's key and a board for issues filed from there, and add feeds
 * that post a board's news to a channel. Keys and webhook addresses go in
 * and never come back out: only their last four characters are shown.
 * And for anyone: confirm the link a person asked for with `/robis link`.
 */

const workspaceParams = z.object({ workspaceId: uuid });
const providerParams = workspaceParams.extend({ provider: z.enum(CHAT_PROVIDERS) });
const feedParams = workspaceParams.extend({ feedId: uuid });

const events = z
  .array(z.enum(CHAT_EVENTS))
  .min(1, 'Choose at least one kind of news')
  .max(CHAT_EVENTS.length);

const bridge = z.object({
  provider: z.enum(CHAT_PROVIDERS),
  /** The last four characters of the signing secret or public key. */
  keyEnding: z.string(),
  defaultProjectId: uuid.nullable(),
  /** Where Slack or Discord sends commands, relative to the site. */
  inboundPath: z.string(),
  /** How many people here have linked their account there. */
  linkedPeople: z.number().int(),
  /**
   * The Slack team or Discord server it answers, set by the first signed
   * command; null until then, and again once the key changes.
   */
  teamId: z.string().nullable(),
  createdAt: timestamp,
});

const feed = z.object({
  id: uuid,
  projectId: uuid,
  provider: z.enum(CHAT_PROVIDERS),
  /** The last four characters of the webhook address. */
  urlEnding: z.string(),
  events: z.array(z.enum(CHAT_EVENTS)),
  enabled: z.boolean(),
  lastSentAt: timestamp.nullable(),
  lastError: z.string().nullable(),
  createdAt: timestamp,
});

const newFeed = z
  .object({
    projectId: uuid,
    provider: z.enum(CHAT_PROVIDERS),
    /** Named so the API's logs redact it wherever it sits: the address is the channel's secret. */
    webhookUrl: z.string().trim().max(500),
    events,
  })
  .refine((body) => isChatWebhookUrl(body.provider as ChatProvider, body.webhookUrl), {
    message:
      'Paste the webhook address Slack or Discord gave you: https://hooks.slack.com/services/… or https://discord.com/api/webhooks/…',
    path: ['webhookUrl'],
  });

/** The link `/robis link` gave, sent in a body so it never sits in a logged address. */
const linkToken = z.string().min(1).max(200);

export const chatBridgeContracts = {
  'chat.settings': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/chat',
    summary:
      'How this workspace is connected to Slack and Discord, and its board feeds, never a key or address in full. Admins only.',
    params: workspaceParams,
    response: z.object({
      bridges: z.array(bridge),
      feeds: z.array(feed),
    }),
  }),
  'chat.connect': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/chat/:provider',
    summary:
      "Connect Slack or Discord with its app's signing secret or public key, or change the board issues are filed on. Admins only.",
    params: providerParams,
    body: z
      .object({
        /** Slack's signing secret or Discord's public key; leave out to keep the one saved. */
        verifyKey: z.string().trim().max(200).optional(),
        defaultProjectId: uuid.nullable(),
      })
      .strict(),
    response: z.object({ bridge }),
  }),
  'chat.disconnect': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/chat/:provider',
    summary:
      'Disconnect Slack or Discord: its commands are refused and every link to a person there is forgotten. Admins only.',
    params: providerParams,
    status: 204,
    response: null,
  }),
  'chat.feeds.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/chat/feeds',
    summary:
      "Post a board's chosen news to a Slack or Discord channel through the channel's incoming webhook. Admins only.",
    params: workspaceParams,
    body: newFeed,
    status: 201,
    response: z.object({ feed }),
  }),
  'chat.feeds.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/chat/feeds/:feedId',
    summary: 'Turn a feed on or off, or change its news. Admins only.',
    params: feedParams,
    body: z.object({ enabled: z.boolean().optional(), events: events.optional() }).strict(),
    response: z.object({ feed }),
  }),
  'chat.feeds.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/chat/feeds/:feedId',
    summary: 'Remove a feed. Admins only.',
    params: feedParams,
    status: 204,
    response: null,
  }),
  'chat.link.preview': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/chat/link/preview',
    summary:
      'Which app and which name there asked for a link with `/robis link`, before you confirm it. Spends nothing.',
    params: workspaceParams,
    body: z.object({ token: linkToken }).strict(),
    response: z.object({
      provider: z.enum(CHAT_PROVIDERS),
      /** Their name in Slack or Discord as it was sent; null if none came. */
      handle: z.string().nullable(),
      expiresAt: timestamp,
    }),
  }),
  'chat.link.confirm': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/chat/link',
    summary:
      'Link your Slack or Discord account to you here, from the link and code `/robis link` gave you: it works once, for ten minutes, and five wrong codes void it.',
    params: workspaceParams,
    body: z.object({ token: linkToken, code: z.string().trim().min(1).max(20) }).strict(),
    response: z.object({ provider: z.enum(CHAT_PROVIDERS) }),
  }),
  'chat.link.forget': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/chat/link/:provider',
    summary: 'Unlink your own Slack or Discord account here.',
    params: providerParams,
    status: 204,
    response: null,
  }),
  'chat.link.mine': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/chat/link',
    summary: 'Which of Slack and Discord your account here is linked to.',
    params: workspaceParams,
    response: z.object({ linked: z.array(z.enum(CHAT_PROVIDERS)) }),
  }),
};
