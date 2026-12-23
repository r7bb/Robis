/**
 * A message of a few emoji and nothing else is shown larger, as WhatsApp and
 * Slack have it: a lone 👍 at the size of words is easy to miss. Words, digits
 * or marks anywhere in it keep the usual size.
 */

/** The most emoji a message may hold and still be shown large. */
export const BIG_EMOJI_MAX = 3;

/**
 * One emoji as the eye sees it: drawn as an emoji by default, a symbol asked
 * to be drawn as one (U+FE0F, as in ❤️), or a keycap (1️⃣). A grapheme, so a
 * skin tone, a flag or a family joined by zero-width joiners counts once.
 */
const EMOJI_GRAPHEME = /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}️|[#*0-9]️?⃣)/u;
const SPACE = /^\s+$/u;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** True when the message is one to `BIG_EMOJI_MAX` emoji, with nothing but spaces beside them. */
export function isBigEmoji(body: string): boolean {
  let count = 0;
  for (const { segment } of graphemes.segment(body)) {
    if (SPACE.test(segment)) continue;
    if (!EMOJI_GRAPHEME.test(segment)) return false;
    count += 1;
    if (count > BIG_EMOJI_MAX) return false;
  }
  return count > 0;
}

/**
 * The classes for a message's words. Either way the author's line breaks are
 * kept and a long pasted address wraps rather than widening the column.
 */
export function messageWordsLook(
  body: string,
  /** Full strength in a chat bubble, which is a card of its own; quieter elsewhere. */
  ink: 'text-muted' | 'text-content' = 'text-muted',
): string {
  const size = isBigEmoji(body) ? 'text-3xl leading-snug' : 'text-sm leading-relaxed';
  return `whitespace-pre-wrap break-words ${size} ${ink}`;
}
