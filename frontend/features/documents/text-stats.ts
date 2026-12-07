/**
 * How long a document is, in the words people use: its word count and
 * about how long it takes to read. No React here, so it is tested alone.
 */

/** Words a minute, for an estimate of reading time: a common silent-reading pace. */
const WORDS_PER_MINUTE = 230;

/** Words: runs of characters between spaces, in any script. */
export function wordCount(text: string): number {
  return text.match(/\S+/gu)?.length ?? 0;
}

/** "No words yet", "1 word", or "1,234 words · about 6 minutes to read". */
export function textStats(text: string, locale = 'en-GB'): string {
  const words = wordCount(text);
  if (words === 0) return 'No words yet';
  const count = `${new Intl.NumberFormat(locale).format(words)} ${words === 1 ? 'word' : 'words'}`;
  if (words < WORDS_PER_MINUTE) return `${count} · under a minute to read`;
  const minutes = Math.round(words / WORDS_PER_MINUTE);
  return `${count} · about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} to read`;
}
