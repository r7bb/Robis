import { MENTIONS_MAX } from './limits.ts';
import { parseMentions, resolveHandles } from './mentions.ts';
import { namingWords } from './message-marks.ts';

/**
 * Mentions in words that carry formatting (a message, a comment): only
 * the @names the app marks, read from the same words it draws them in
 * (`namingWords`). One inside code, a fence, an address or a link's words
 * is not marked, so it tells nobody: what is highlighted is who is told.
 */

/** Handles named where they show, lowercased, in first-seen order, the first `MENTIONS_MAX`. */
export function parseMessageMentions(text: string): string[] {
  const seen = new Set<string>();
  for (const words of namingWords(text)) {
    for (const handle of parseMentions(words)) {
      seen.add(handle);
      if (seen.size >= MENTIONS_MAX) return [...seen];
    }
  }
  return [...seen];
}

/** The members those handles mean, as `resolveMentions` reads them. */
export function resolveMessageMentions<T extends { id: string; username: string }>(
  text: string,
  members: readonly T[],
): T[] {
  return resolveHandles(parseMessageMentions(text), members);
}
