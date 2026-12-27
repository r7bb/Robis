import { handleOf } from './link-code.ts';

/**
 * What someone typed in Slack or Discord, read from what each sends: who
 * they are there (and the team or server they typed it in), and which of `/robis new <title>`, `/robis link`,
 * `/robis unlink` they meant (anything else is a request for help). Only
 * called once the request's signature is good, and still careful: every
 * field is checked for its shape, and anything unexpected reads as nothing.
 */

export type ChatCommand =
  | { kind: 'new'; title: string }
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

/** Slack always names the team a command was typed in. */
export type SlackRequest = { kind: 'ssl_check' } | (ChatAsked & { teamId: string });

/**
 * A slash command as Slack posts it (form fields), or Slack checking the
 * address's certificate; null for anything else. The person is Slack's team
 * and user ids together ("T123:U456"), since a user id is only unique
 * within its team.
 */
export function slackRequestOf(body: Buffer): SlackRequest | null {
  const form = new URLSearchParams(body.toString('utf8'));
  if (form.get('ssl_check') === '1') return { kind: 'ssl_check' };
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

export type DiscordRequest = { kind: 'ping' } | ChatAsked;

type Option = { name?: unknown; type?: unknown; value?: unknown; options?: unknown };

const optionsOf = (value: unknown): Option[] =>
  Array.isArray(value) ? value.filter((o): o is Option => Boolean(o) && typeof o === 'object') : [];

/** Discord's interaction types: a ping, and an application command. */
const PING = 1;
const APPLICATION_COMMAND = 2;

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
    data?: { name?: unknown; options?: unknown };
    member?: { user?: { id?: unknown; username?: unknown } };
    user?: { id?: unknown; username?: unknown };
  };
  if (interaction.type === PING) return { kind: 'ping' };
  if (interaction.type !== APPLICATION_COMMAND || interaction.data?.name !== 'robis') return null;
  const who = interaction.member?.user ?? interaction.user;
  const id = who?.id;
  if (typeof id !== 'string' || !DISCORD_ID.test(id)) return null;
  const guild = guildOf(interaction.guild_id);
  if (guild === undefined) return null;
  return {
    kind: 'command',
    teamId: guild,
    externalId: id,
    handle: handleOf(who?.username),
    command: discordCommandOf(interaction.data.options),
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
