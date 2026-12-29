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

/** Whether a stored name is one of the two apps. */
export const isChatProvider = (value: string): value is ChatProvider =>
  (CHAT_PROVIDERS as readonly string[]).includes(value);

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
/**
 * The short code `/robis link` shows beside its link, which the person
 * types on the page that confirms it: six characters with no 0 and O, or
 * 1, I and L, to tell apart.
 */
export const CHAT_LINK_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CHAT_LINK_CODE_LENGTH = 6;
/** Wrong codes a link takes before it is void. */
export const CHAT_LINK_ATTEMPTS = 5;
/** The longest Slack or Discord name kept beside a link while it waits. */
export const CHAT_HANDLE_MAX = 80;

/** A code as typed: capitals, with spaces and dashes left out. */
export const normaliseChatLinkCode = (typed: string) => typed.toUpperCase().replace(/[\s-]/g, '');

/** Whether a typed code has the code's shape, once normalised. */
export function isChatLinkCode(code: string): boolean {
  if (code.length !== CHAT_LINK_CODE_LENGTH) return false;
  return [...code].every((char) => CHAT_LINK_CODE_ALPHABET.includes(char));
}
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

/**
 * Discord's markdown characters escaped, so a title cannot dress up a link
 * or a heading, and its angle brackets too, so `<@id>`, `<#id>` and the
 * like read as text rather than a mention of someone or somewhere.
 */
export const discordEscape = (text: string) => text.replace(/[\\*_~`|<>#[\]()]/g, '\\$&');

/**
 * An address someone wrote, broken with a zero-width space after its
 * "://", so neither Slack nor Discord turns it into a link that looks as
 * if Robis sent it. It reads the same; only Robis's own links stay whole.
 */
export const defangLinks = (text: string) => text.replace(/:\/\//g, '://\u200B');

/**
 * The message action that records a decision from Slack or Discord (X3):
 * a message shortcut in Slack, a message command in Discord, both named
 * this. It proposes a decision with the message as its source.
 */
export const CHAT_DECISION_ACTION = 'Record as decision in Robis';
/** The callback id the Slack shortcut is made with, which says it is ours. */
export const SLACK_DECISION_CALLBACK = 'robis_decision';

/** Slack's channel ids: letters and digits, at most 32, as the database keeps them. */
const SLACK_PART = /^[A-Za-z0-9]{1,32}$/;
/** A Slack message's id is its time: seconds, a dot, then microseconds. */
const SLACK_TS = /^\d{10}\.\d{6}$/;
/** A Slack workspace's own subdomain. */
const SLACK_DOMAIN = /^[a-z0-9][a-z0-9-]{0,62}$/;
const DISCORD_SNOWFLAKE = /^\d{1,20}$/;
/** The longest link back the database keeps (`decision_chat_sources_link`). */
const CHAT_LINK_MAX = 200;

/** Where a message in Slack or Discord lives, by the ids each sends. */
export type ChatMessagePlace = {
  teamId: string;
  /** Slack's own subdomain for the team, which its links use; none for Discord. */
  teamDomain?: string | null;
  channelId: string;
  messageId: string;
  /** A Slack reply's thread: the time of the message that started it. None for a message in the channel itself. */
  threadId?: string | null;
};

/**
 * The link back to a message, built only from ids of the right shape and
 * only on Slack's or Discord's own pages; null when the parts do not allow
 * one (a Slack team that sent no domain, say). A Slack reply in a thread
 * links into its thread, as Slack's own links to a reply do, unless that
 * would be longer than the database keeps: then to the message alone.
 */
export function chatMessageLink(provider: ChatProvider, place: ChatMessagePlace): string | null {
  if (provider === 'slack') {
    const domain = place.teamDomain ?? '';
    if (!SLACK_DOMAIN.test(domain) || !SLACK_PART.test(place.channelId)) return null;
    if (!SLACK_TS.test(place.messageId)) return null;
    const link = `https://${domain}.slack.com/archives/${place.channelId}/p${place.messageId.replace('.', '')}`;
    const thread = place.threadId;
    if (!thread || thread === place.messageId || !SLACK_TS.test(thread)) return link;
    const inThread = `${link}?thread_ts=${thread}&cid=${place.channelId}`;
    return inThread.length <= CHAT_LINK_MAX ? inThread : link;
  }
  const parts = [place.teamId, place.channelId, place.messageId];
  if (!parts.every((part) => DISCORD_SNOWFLAKE.test(part))) return null;
  return `https://discord.com/channels/${parts.join('/')}`;
}

/**
 * A Slack link `chatMessageLink` builds: a message, and for a reply its
 * thread, in the same channel the link names.
 */
const SLACK_LINK =
  /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.slack\.com\/archives\/([A-Za-z0-9]{1,32})\/p\d{16}(?:\?thread_ts=\d{10}\.\d{6}&cid=\1)?$/;

/** Whether a link is one `chatMessageLink` could have built: only ever Slack's or Discord's. */
export function isChatMessageLink(provider: ChatProvider, url: string): boolean {
  return provider === 'slack'
    ? url.length <= CHAT_LINK_MAX && SLACK_LINK.test(url)
    : /^https:\/\/discord\.com\/channels\/\d{1,20}\/\d{1,20}\/\d{1,20}$/.test(url);
}
