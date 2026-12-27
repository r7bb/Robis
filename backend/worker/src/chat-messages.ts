import {
  CHAT_EXCERPT_MAX,
  type ChatEvent,
  type ChatProvider,
  defangLinks,
  discordEscape,
  slackEscape,
} from '@robis/shared';

/**
 * What a board's feed posts to Slack or Discord (`chat-bridge.ts`), in each
 * one's own shape: Slack's Block Kit, Discord's embed, and a line of plain
 * text either shows where it cannot show the rest (a notification, say).
 * Everything that came from a person (a title, a name, a comment) is
 * escaped so it reads as text and can never mention a whole channel or
 * someone, or dress up a link, and any address in it is broken so neither
 * app makes it a link (only the issue's own link is whole); Discord is also
 * told to ping nobody. A description or comment is cut to its first two
 * hundred characters.
 */

export type ChatPostFacts = {
  kind: ChatEvent;
  /** WEB-12. */
  key: string;
  title: string;
  /** The issue in Robis. */
  url: string;
  board: string;
  /** Who did it, by name; null for Robis's own change. */
  actor: string | null;
  /** The status it moved to, as people read it. */
  status: string;
  /** The description of a new issue, or the words of a comment; cut before it is posted. */
  excerpt: string | null;
  at: Date;
};

const STATUS_LABELS: Readonly<Record<string, string>> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELED: 'Cancelled',
};

/** A status as people read it: the board's own name if it has one, else the category's. */
export function statusLabel(category: unknown, own: unknown): string {
  if (typeof own === 'string' && own.trim()) return own.trim();
  return typeof category === 'string' ? (STATUS_LABELS[category] ?? category) : '';
}

/** Whitespace folded to single spaces, and no more than the most a post carries. */
export function excerptOf(text: string | null | undefined, max = CHAT_EXCERPT_MAX): string | null {
  if (!text) return null;
  const folded = text.replace(/\s+/g, ' ').trim();
  if (!folded) return null;
  if (folded.length <= max) return folded;
  return `${folded.slice(0, max - 1).trimEnd()}…`;
}

/** The one line that says what happened, in plain words, with any address in it broken. */
export function headline(facts: ChatPostFacts): string {
  const who = facts.actor ?? 'Robis';
  return defangLinks(spoken(facts, who));
}

function spoken(facts: ChatPostFacts, who: string): string {
  switch (facts.kind) {
    case 'issue_created':
      return `${who} filed ${facts.key}: ${facts.title}`;
    case 'status_changed':
      return `${who} moved ${facts.key} to ${facts.status}: ${facts.title}`;
    case 'issue_done':
      return `${who} finished ${facts.key}: ${facts.title}`;
    case 'approval_asked':
      return `${facts.key} is waiting for approval: ${facts.title}`;
    case 'comment':
      return `${who} commented on ${facts.key}: ${facts.title}`;
  }
}

/** A description or comment as a post carries it: cut, and any address in it broken. */
const snippetOf = (text: string | null | undefined) => {
  const excerpt = excerptOf(text);
  return excerpt ? defangLinks(excerpt) : null;
};

/**
 * Text escaped for Discord and no longer than `max` once escaped: the
 * words are cut before escaping, so a cut never splits an escape in two.
 */
function discordFitted(text: string, max: number): string {
  const whole = discordEscape(text);
  if (whole.length <= max) return whole;
  const characters = [...text];
  let end = Math.min(characters.length, max - 1);
  while (end > 0 && discordEscape(`${characters.slice(0, end).join('')}…`).length > max) end--;
  return discordEscape(`${characters.slice(0, end).join('').trimEnd()}…`);
}

/** The plain text either provider shows where it cannot show the rest. */
export const plainText = (facts: ChatPostFacts) => `${headline(facts)} ${facts.url}`;

/** A link Slack can hold: no character that would end it early. */
const slackLink = (url: string, label: string) =>
  `<${url.replace(/[<>|]/g, '')}|${slackEscape(label)}>`;

export function slackMessage(facts: ChatPostFacts) {
  const excerpt = snippetOf(facts.excerpt);
  return {
    text: slackEscape(plainText(facts)),
    blocks: [
      {
        type: 'section',
        text: { type: 'mrkdwn', text: slackEscape(headline(facts)) },
      },
      ...(excerpt
        ? [{ type: 'section', text: { type: 'plain_text', text: excerpt, emoji: false } }]
        : []),
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `${slackEscape(defangLinks(facts.board))} · ${slackLink(facts.url, `Open ${facts.key} in Robis`)}`,
          },
        ],
      },
    ],
    unfurl_links: false,
    unfurl_media: false,
  };
}

/** Discord's embed colours: lime for finished, amber for waiting, grey for the rest. */
const DISCORD_COLOURS: Readonly<Record<ChatEvent, number>> = {
  issue_done: 0x84cc16,
  approval_asked: 0xf59e0b,
  issue_created: 0x64748b,
  status_changed: 0x64748b,
  comment: 0x64748b,
};
const DISCORD_TITLE_MAX = 256;

export function discordMessage(facts: ChatPostFacts) {
  const excerpt = snippetOf(facts.excerpt);
  const title = defangLinks(`${facts.key} ${facts.title}`);
  return {
    content: discordEscape(headline(facts)),
    embeds: [
      {
        title: discordFitted(title, DISCORD_TITLE_MAX),
        url: facts.url,
        ...(excerpt ? { description: discordEscape(excerpt) } : {}),
        color: DISCORD_COLOURS[facts.kind],
        footer: { text: defangLinks(facts.board) },
        timestamp: facts.at.toISOString(),
      },
    ],
    // Nobody is pinged by a post, whatever its words say.
    allowed_mentions: { parse: [] as string[] },
  };
}

export const chatMessage = (provider: ChatProvider, facts: ChatPostFacts) =>
  provider === 'slack' ? slackMessage(facts) : discordMessage(facts);
