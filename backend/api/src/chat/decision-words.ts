import {
  type ChatProvider,
  DECISION_STATEMENT_MAX,
  DECISION_TITLE_MAX,
  withoutHiddenMarks,
} from '@robis/shared';

/**
 * The words of a Slack or Discord message recorded as a decision (X3):
 * read as plain text, then a title from its first line and the message as
 * the statement, each within the decision's limits. A mention keeps no one's
 * id, only "@someone" or the name Slack wrote beside it, so the decision
 * holds no more about people than the words they wrote.
 */

/** The most of a message read: past the statement's limit it would be cut anyway. */
const MESSAGE_READ_MAX = 8_000;

const ELLIPSIS = '…';

/** Slack's markup: `<@U1>`, `<#C1|name>`, `<!here>`, `<url|label>`, and its three escapes. */
function slackPlain(text: string): string {
  return text
    .replace(/<@[A-Za-z0-9]{1,32}\|([^<>]{1,200})>/g, '@$1')
    .replace(/<@[A-Za-z0-9]{1,32}>/g, '@someone')
    .replace(/<#[A-Za-z0-9]{1,32}\|([^<>]{1,200})>/g, '#$1')
    .replace(/<#[A-Za-z0-9]{1,32}>/g, '#a channel')
    .replace(/<!subteam\^[A-Za-z0-9]{1,32}\|([^<>]{1,200})>/g, '$1')
    .replace(/<!(here|channel|everyone)(\|[^<>]{0,200})?>/g, '@$1')
    .replace(/<![^|<>]{0,200}\|([^<>]{1,200})>/g, '$1')
    .replace(/<![^<>]{0,200}>/g, '')
    .replace(/<([a-z][a-z0-9+.-]{0,30}:[^|<>\s]{1,2000})\|([^<>]{1,200})>/gi, '$2 ($1)')
    .replace(/<([a-z][a-z0-9+.-]{0,30}:[^|<>\s]{1,2000})>/gi, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Discord's markup: `<@1>`, `<@!1>`, `<@&1>`, `<#1>` and custom emoji `<:name:1>`. */
function discordPlain(text: string): string {
  return text
    .replace(/<@!?\d{1,20}>/g, '@someone')
    .replace(/<@&\d{1,20}>/g, '@a role')
    .replace(/<#\d{1,20}>/g, '#a channel')
    .replace(/<a?:(\w{1,32}):\d{1,20}>/g, ':$1:');
}

/**
 * A message's words as plain text: its app's markup undone, control
 * characters but line breaks and tabs dropped, hidden marks gone, line
 * endings as `\n`, trimmed.
 */
export function plainMessageText(provider: ChatProvider, raw: string): string {
  const text = [...raw].slice(0, MESSAGE_READ_MAX).join('');
  const plain = provider === 'slack' ? slackPlain(text) : discordPlain(text);
  return (
    withoutHiddenMarks(plain.replace(/\r\n?/g, '\n'))
      // biome-ignore lint/suspicious/noControlCharactersInRegex: dropping them is the point.
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
  );
}

/**
 * At most `max` UTF-16 units, as the decision's own checks count them,
 * ending in an ellipsis when cut; never cutting a character in two.
 */
function bounded(text: string, max: number): string {
  if (text.length <= max) return text;
  let kept = '';
  for (const char of text) {
    if (kept.length + char.length > max - ELLIPSIS.length) break;
    kept += char;
  }
  return `${kept.trimEnd()}${ELLIPSIS}`;
}

/**
 * A decision's title and statement from a message's plain words: the first
 * line with something on it, spaces folded, as the title; the whole message
 * as the statement. Null for a message with no words.
 */
export function decisionWordsOf(words: string): { title: string; statement: string } | null {
  const statement = withoutHiddenMarks(words).trim();
  const firstLine = statement
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .find((line) => line.length > 0);
  if (!firstLine) return null;
  return {
    title: bounded(firstLine, DECISION_TITLE_MAX),
    statement: bounded(statement, DECISION_STATEMENT_MAX),
  };
}
