import { APPROVAL_REASON } from './approval.ts';

/**
 * Slack and Discord, both ways, for a workspace whose admin sets them up.
 * Out: a board's news posted to a Slack or Discord channel through the
 * channel's own incoming webhook. In: `/robis new <title>` typed in Slack
 * or Discord files an issue on the board the admin chose, as the Robis
 * member the person there linked themselves to. Nothing is on until an
 * admin turns it on, and only Slack's and Discord's own webhook addresses
 * are taken.
 */

export const CHAT_PROVIDERS = ['slack', 'discord'] as const;
export type ChatProvider = (typeof CHAT_PROVIDERS)[number];

/** How each is named to people. */
export const CHAT_PROVIDER_NAMES: Readonly<Record<ChatProvider, string>> = {
  slack: 'Slack',
  discord: 'Discord',
};

/** What a board can post, most particular first: a feed posts an event once, as the first of these it listens for. */
export const CHAT_EVENTS = [
  'approval_asked',
  'issue_done',
  'status_changed',
  'issue_created',
  'comment',
] as const;
export type ChatEvent = (typeof CHAT_EVENTS)[number];

/** Feeds one workspace may have. */
export const CHAT_FEEDS_MAX = 20;
/** How long a link made by `/robis link` works. */
export const CHAT_LINK_TTL_MS = 10 * 60_000;
/** The most of a description or comment a post carries. */
export const CHAT_EXCERPT_MAX = 200;
/** How far a signed request's time may be from ours, either way. */
export const CHAT_SIGNATURE_TOLERANCE_S = 5 * 60;

type Payload = Record<string, unknown> | null | undefined;

/**
 * The kinds of news an audit event is, for a board's feed; none for an
 * event no feed posts. An issue arriving in triage is not on the board yet,
 * so it counts as new when accepted; a move to Done held for approval is an
 * approval asked, not a finish.
 */
export function chatEventsOf(eventType: string, payload: Payload): ChatEvent[] {
  const held = payload?.reason === APPROVAL_REASON;
  switch (eventType) {
    case 'issue.created':
      return payload?.triage === true ? [] : ['issue_created'];
    case 'issue.triage_accepted':
      return ['issue_created'];
    case 'comment.created':
      return ['comment'];
    case 'issue.updated':
      return held ? ['approval_asked'] : [];
    case 'issue.status_changed':
      if (held) return ['approval_asked', 'status_changed'];
      return payload?.to === 'DONE' ? ['issue_done', 'status_changed'] : ['status_changed'];
    default:
      return [];
  }
}

/** Of the kinds an event is, the one a feed listening for `wanted` posts it as; null for none. */
export function chatEventFor(kinds: readonly ChatEvent[], wanted: readonly string[]) {
  return CHAT_EVENTS.find((kind) => kinds.includes(kind) && wanted.includes(kind)) ?? null;
}

/** Discord's hosts for webhooks, the current one and the one it had before. */
const DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com']);

/**
 * Whether an address is the provider's own incoming webhook: Slack's at
 * hooks.slack.com/services/..., Discord's at discord.com/api/webhooks/...
 * (or discordapp.com). https on the default port, no name or password, no
 * query, nothing else: a feed can only ever post to Slack or Discord.
 */
export function isChatWebhookUrl(provider: ChatProvider, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '') return false;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
  if (provider === 'slack') {
    return (
      parsed.hostname === 'hooks.slack.com' &&
      /^\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/.test(parsed.pathname)
    );
  }
  return (
    DISCORD_HOSTS.has(parsed.hostname) &&
    /^\/api\/(v\d+\/)?webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(parsed.pathname)
  );
}

/** The last four characters of a secret, the only part ever shown again. */
export const keyEnding = (secret: string) => secret.slice(-4);

/** Slack's signing secret as Slack shows it: letters and digits. */
export const SLACK_SIGNING_SECRET = /^[A-Za-z0-9]{16,128}$/;
/** Discord's application public key: 32 bytes, as 64 hexadecimal digits. */
export const DISCORD_PUBLIC_KEY = /^[0-9a-fA-F]{64}$/;

/** Whether a key fits the provider: Slack's signing secret, or Discord's public key. */
export const isChatVerifyKey = (provider: ChatProvider, key: string) =>
  (provider === 'slack' ? SLACK_SIGNING_SECRET : DISCORD_PUBLIC_KEY).test(key);

/** Slack's three control characters, escaped as Slack asks, so text cannot form a mention or link. */
export const slackEscape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Discord's markdown characters escaped, so a title cannot dress up a link or a heading. */
export const discordEscape = (text: string) => text.replace(/[\\*_~`|>#[\]()]/g, '\\$&');
