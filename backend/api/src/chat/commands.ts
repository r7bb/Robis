import {
  CHAT_DECISION_ACTION,
  type ChatProvider,
  chatMessageLink,
  SLACK_DECISION_CALLBACK,
} from '@robis/shared';
import { plainMessageText } from './decision-words.ts';
import { handleOf } from './link-code.ts';
import { isSlackResponseUrl } from './slack-reply.ts';

/**
 * What someone typed in Slack or Discord, read from what each sends: who
 * they are there (and the team or server they typed it in), and which of `/robis new <title>`, `/robis link`,
 * `/robis unlink` they meant (anything else is a request for help), or the
 * message they chose to record as a decision (X3). Only
 * called once the request's signature is good, and still careful: every
 * field is checked for its shape, and anything unexpected reads as nothing.
 */

/**
 * A message someone chose to record as a decision: where it lives, its
 * words as plain text, and the link back to it. Never who wrote it.
 */
export type ChatMessage = {
  channelId: string;
  messageId: string;
  words: string;
  /** Slack's or Discord's own page for it; null when the app sent too little to build one. */
  link: string | null;
  /** A direct message, which can never be where a decision came from. */
  direct: boolean;
};

export type ChatCommand =
  | { kind: 'new'; title: string }
  | { kind: 'decision'; message: ChatMessage }
  | { kind: 'link' }
  | { kind: 'unlink' }
  | { kind: 'help' };

/** The longest command text read; a title is at most 200 characters. */
const TEXT_MAX = 1_000;

/** Slack's ids: a team, a user or an enterprise, letters and digits. */
const SLACK_ID = /^[A-Za-z0-9]{1,32}$/;
/** Discord's ids: snowflakes, digits. */
const DISCORD_ID = /^\d{1,20}$/;

/** The command in the words after `/robis`: its first word, and for `new`, the rest as a title. */
export function commandOf(text: string): ChatCommand {
  const trimmed = text.slice(0, TEXT_MAX).trim();
  const [word = '', ...rest] = trimmed.split(/\s+/);
  switch (word.toLowerCase()) {
    case 'new':
      return { kind: 'new', title: trimmed.slice(word.length).trim() };
    case 'link':
      return rest.length === 0 ? { kind: 'link' } : { kind: 'help' };
    case 'unlink':
      return rest.length === 0 ? { kind: 'unlink' } : { kind: 'help' };
    default:
      return { kind: 'help' };
  }
}

/** A command, whoever sent it. */
export type ChatAsked = {
  kind: 'command';
  /** The Slack team or Discord server it was typed in; null for a Discord direct message. */
  teamId: string | null;
  /** Who typed it, by their id there. */
  externalId: string;
  /** Their name there as sent, to show on the page that confirms a link; null if none. */
  handle: string | null;
  command: ChatCommand;
};

/**
 * Slack always names the team a command was typed in. A message shortcut
 * comes with the address its answer is posted to, since Slack takes none
 * in the reply.
 */
export type SlackRequest =
  | { kind: 'ssl_check' }
  | (ChatAsked & { teamId: string; responseUrl?: string });

/**
 * A slash command as Slack posts it (form fields), or Slack checking the
 * address's certificate; null for anything else. The person is Slack's team
 * and user ids together ("T123:U456"), since a user id is only unique
 * within its team.
 */
export function slackRequestOf(body: Buffer): SlackRequest | null {
  const form = new URLSearchParams(body.toString('utf8'));
  if (form.get('ssl_check') === '1') return { kind: 'ssl_check' };
  const payload = form.get('payload');
  if (payload !== null) return slackShortcutOf(payload);
  const team = form.get('team_id') ?? '';
  const user = form.get('user_id') ?? '';
  if (!SLACK_ID.test(team) || !SLACK_ID.test(user)) return null;
  return {
    kind: 'command',
    teamId: team,
    externalId: `${team}:${user}`,
    handle: handleOf(form.get('user_name')),
    command: commandOf(form.get('text') ?? ''),
  };
}

const objectOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const stringOf = (value: unknown) => (typeof value === 'string' ? value : '');

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Slack's message ids are times: seconds, a dot, microseconds. */
const SLACK_TS = /^\d{10}\.\d{6}$/;

/** A Slack direct message: its channel id starts with D, or a group one is named mpdm-. */
const isSlackDirect = (channelId: string, name: string) =>
  channelId.startsWith('D') || name === 'directmessage' || name.startsWith('mpdm-');

/**
 * Our message shortcut, as Slack posts it: the JSON in the `payload`
 * field, of type `message_action` with our callback id. Null for any other
 * interaction, an answer address that is not Slack's own, or an id of the
 * wrong shape. Of the message, only its words and where it lives are read;
 * who wrote it is never kept.
 */
function slackShortcutOf(payload: string): SlackRequest | null {
  const action = objectOf(jsonOf(payload));
  if (action.type !== 'message_action' || action.callback_id !== SLACK_DECISION_CALLBACK) {
    return null;
  }
  const team = objectOf(action.team);
  const user = objectOf(action.user);
  const channel = objectOf(action.channel);
  const message = objectOf(action.message);
  const teamId = stringOf(team.id);
  const userId = stringOf(user.id);
  const channelId = stringOf(channel.id);
  const messageId = stringOf(message.ts);
  // A reply in a thread names the message that started it; any other shape is ignored.
  const threadTs = stringOf(message.thread_ts);
  const responseUrl = stringOf(action.response_url);
  if (![teamId, userId, channelId].every((id) => SLACK_ID.test(id))) return null;
  if (!SLACK_TS.test(messageId) || !isSlackResponseUrl(responseUrl)) return null;
  const domain = typeof team.domain === 'string' ? team.domain : null;
  return {
    kind: 'command',
    teamId,
    externalId: `${teamId}:${userId}`,
    handle: handleOf(user.username ?? user.name),
    responseUrl,
    command: {
      kind: 'decision',
      message: chatMessageOf('slack', {
        teamId,
        teamDomain: domain,
        channelId,
        messageId,
        threadId: SLACK_TS.test(threadTs) ? threadTs : null,
        text: stringOf(message.text),
        direct: isSlackDirect(channelId, stringOf(channel.name)),
      }),
    },
  };
}

function chatMessageOf(
  provider: ChatProvider,
  place: {
    teamId: string | null;
    teamDomain?: string | null;
    channelId: string;
    messageId: string;
    threadId?: string | null;
    text: string;
    direct: boolean;
  },
): ChatMessage {
  const { teamId, text, direct, ...where } = place;
  return {
    channelId: place.channelId,
    messageId: place.messageId,
    words: plainMessageText(provider, text),
    link: teamId === null || direct ? null : chatMessageLink(provider, { teamId, ...where }),
    direct,
  };
}

export type DiscordRequest = { kind: 'ping' } | ChatAsked;

type Option = { name?: unknown; type?: unknown; value?: unknown; options?: unknown };

const optionsOf = (value: unknown): Option[] =>
  Array.isArray(value) ? value.filter((o): o is Option => Boolean(o) && typeof o === 'object') : [];

/** Discord's interaction types: a ping, and an application command. */
const PING = 1;
const APPLICATION_COMMAND = 2;
/** Discord's command types: a slash command, and a command on a message's menu. */
const CHAT_INPUT = 1;
const MESSAGE_COMMAND = 3;

/**
 * An interaction as Discord posts it: its check of the address (a ping), or
 * `/robis` with a sub-command (`new` with a `title`, `link`, `unlink`);
 * null for anything else. The person is their Discord user id, whether in a
 * server (`member.user`, with the server's `guild_id`) or a direct message
 * (`user`, and no server).
 */
export function discordRequestOf(body: unknown): DiscordRequest | null {
  if (!body || typeof body !== 'object') return null;
  const interaction = body as {
    type?: unknown;
    guild_id?: unknown;
    channel_id?: unknown;
    data?: {
      name?: unknown;
      type?: unknown;
      options?: unknown;
      target_id?: unknown;
      resolved?: unknown;
    };
    member?: { user?: { id?: unknown; username?: unknown } };
    user?: { id?: unknown; username?: unknown };
  };
  if (interaction.type === PING) return { kind: 'ping' };
  if (interaction.type !== APPLICATION_COMMAND || !interaction.data) return null;
  const who = interaction.member?.user ?? interaction.user;
  const id = who?.id;
  if (typeof id !== 'string' || !DISCORD_ID.test(id)) return null;
  const guild = guildOf(interaction.guild_id);
  if (guild === undefined) return null;
  const command = discordCommandFrom(interaction.data, guild);
  if (!command) return null;
  return {
    kind: 'command',
    teamId: guild,
    externalId: id,
    handle: handleOf(who?.username),
    command,
  };
}

/**
 * `/robis` and its sub-command, or our message command and the message
 * Discord resolved for it; null for any other command.
 */
function discordCommandFrom(
  data: {
    name?: unknown;
    type?: unknown;
    options?: unknown;
    target_id?: unknown;
    resolved?: unknown;
  },
  guild: string | null,
): ChatCommand | null {
  const type = data.type ?? CHAT_INPUT;
  if (type === CHAT_INPUT && data.name === 'robis') return discordCommandOf(data.options);
  if (type !== MESSAGE_COMMAND || data.name !== CHAT_DECISION_ACTION) return null;
  const target = stringOf(data.target_id);
  if (!DISCORD_ID.test(target)) return null;
  const messages = objectOf(objectOf(data.resolved).messages);
  const message = objectOf(Object.hasOwn(messages, target) ? messages[target] : null);
  const channelId = stringOf(message.channel_id);
  if (stringOf(message.id) !== target || !DISCORD_ID.test(channelId)) return null;
  return {
    kind: 'decision',
    message: chatMessageOf('discord', {
      teamId: guild,
      channelId,
      messageId: target,
      text: stringOf(message.content),
      direct: guild === null,
    }),
  };
}

/** The server a command was typed in: its id, null for none, undefined for one of the wrong shape. */
function guildOf(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' && DISCORD_ID.test(value) ? value : undefined;
}

/** `/robis`'s sub-command, as Discord sends its options; anything else is a request for help. */
function discordCommandOf(options: unknown): ChatCommand {
  const [sub] = optionsOf(options);
  const name = typeof sub?.name === 'string' ? sub.name : '';
  if (name === 'link') return { kind: 'link' };
  if (name === 'unlink') return { kind: 'unlink' };
  if (name !== 'new') return { kind: 'help' };
  const title = optionsOf(sub?.options).find((o) => o.name === 'title')?.value;
  return { kind: 'new', title: typeof title === 'string' ? title.slice(0, TEXT_MAX).trim() : '' };
}
