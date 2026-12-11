/**
 * Quoting what you selected into a comment, as R does on GitHub: each line
 * of the selection after "> ", then a blank line for your answer. Whatever
 * was already in the box stays, above the quote. Text only: the quote is
 * plain characters, shown as written like the rest of a comment.
 */

/** Longer selections are cut here: a quote points at words, it does not repeat a page. */
export const QUOTE_MAX_LENGTH = 1000;

export function quoteForReply(draft: string, selected: string): string {
  const words = selected.replace(/\r\n?/g, '\n').trim();
  if (!words) return draft;
  const cut = words.length > QUOTE_MAX_LENGTH ? `${words.slice(0, QUOTE_MAX_LENGTH)}…` : words;
  const quote = cut
    .split('\n')
    // Runs of empty lines become one quoted gap.
    .filter((line, index, lines) => line.trim() !== '' || lines[index - 1]?.trim() !== '')
    .map((line) => (line.trim() === '' ? '>' : `> ${line.trimEnd()}`))
    .join('\n');
  const before = draft.trimEnd();
  return `${before ? `${before}\n\n` : ''}${quote}\n\n`;
}
