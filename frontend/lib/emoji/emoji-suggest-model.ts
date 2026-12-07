import { SHORTCODES } from './shortcodes.ts';

/**
 * Emoji by short name while writing: which `:word` the caret is in, the
 * emoji it could mean, and the text with one put in. Plain text work, so
 * it is tested without a browser.
 */

/** A `:word` being written: where its colon is, and what follows it so far. */
export type Shortcode = { start: number; query: string };

export type EmojiChoice = { emoji: string; name: string };

/** Suggested at once, at most: enough to choose from at a glance. */
const SHOWN = 6;

/** Letters typed after the colon before anything is suggested. */
const QUERY_MIN = 2;

const NAME = '[a-z0-9_+-]';

/**
 * The `:word` ending at the caret, if the caret is in one: at the start or
 * after a space or a bracket, so a time (10:30), an address (http://) or a
 * ratio (3:1) is never taken for one.
 */
export function activeShortcode(text: string, caret: number): Shortcode | null {
  const match = new RegExp(`(^|[\\s([{]):(${NAME}*)$`, 'i').exec(text.slice(0, caret));
  if (!match || match[2]!.length < QUERY_MIN) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]!.toLowerCase() };
}

/** The emoji a name could mean: names starting with it first, then names holding it. */
export function matchingEmoji(query: string): EmojiChoice[] {
  const wanted = query.toLowerCase();
  const starts: EmojiChoice[] = [];
  const holds: EmojiChoice[] = [];
  for (const [emoji, ...names] of SHORTCODES) {
    const first = names.find((name) => name.startsWith(wanted));
    if (first) starts.push({ emoji, name: first });
    else {
      const inside = names.find((name) => name.includes(wanted));
      if (inside) holds.push({ emoji, name: inside });
    }
  }
  return [...starts, ...holds].slice(0, SHOWN);
}

/** The emoji with exactly this name, if there is one. */
export function emojiNamed(name: string): string | null {
  const wanted = name.toLowerCase();
  return SHORTCODES.find(([, ...names]) => names.includes(wanted))?.[0] ?? null;
}

/** The text with the `:word` replaced by the emoji, and where the caret goes. */
export function insertEmoji(
  text: string,
  code: Shortcode,
  emoji: string,
): { text: string; caret: number } {
  const end = code.start + 1 + code.query.length;
  return {
    text: text.slice(0, code.start) + emoji + text.slice(end),
    caret: code.start + emoji.length,
  };
}

/**
 * A `:name:` just finished at the caret, turned into its emoji, as Slack
 * does; null when the name is not one, so the colons stay as typed.
 */
export function closedShortcode(
  text: string,
  caret: number,
): { text: string; caret: number } | null {
  const match = new RegExp(`(^|[\\s([{]):(${NAME}+):$`, 'i').exec(text.slice(0, caret));
  if (!match) return null;
  const emoji = emojiNamed(match[2]!);
  if (!emoji) return null;
  const start = caret - match[2]!.length - 2;
  return {
    text: text.slice(0, start) + emoji + text.slice(caret),
    caret: start + emoji.length,
  };
}
