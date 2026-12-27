/**
 * Issue keys in what people write (REL-4). Only a prefix that is one of
 * the workspace's project keys counts, so "COVID-19" or "B-52" stays plain
 * text. The app links them; the formatting reader (`inline-marks.ts`)
 * reads them as pieces of their own.
 */

/** Where a key sits in a text, and the key as it is shown: capitals, no leading zeros. */
export type KeyMatch = { start: number; end: number; key: string };

/** Letters and digits, a hyphen, a number, as a whole word. */
const KEY = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{0,9})-(\d{1,9})(?![A-Za-z0-9])/g;

/** Every key in `text` whose prefix is one of `prefixes`, in order. */
export function findIssueKeys(text: string, prefixes: ReadonlySet<string>): KeyMatch[] {
  if (prefixes.size === 0) return [];
  const found: KeyMatch[] = [];
  for (const match of text.matchAll(KEY)) {
    const prefix = match[1]!.toUpperCase();
    if (!prefixes.has(prefix)) continue;
    const start = match.index!;
    found.push({ start, end: start + match[0].length, key: `${prefix}-${Number(match[2])}` });
  }
  return found;
}
