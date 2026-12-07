/**
 * A document's outline: its headings, written the Markdown way (`# Plan`,
 * `## Risks`), with where each starts, for a contents list to jump by.
 * Lines inside a fenced code block are code, not headings. No React here.
 */

export type Heading = { level: 1 | 2 | 3; title: string; offset: number };

/** Headings deeper than this are detail, not contents. */
const DEEPEST = 3;
const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t#]*$/;
const FENCE = /^\s*(```|~~~)/;

/** The headings of `text`, in order, each with the offset its line starts at. */
export function outlineOf(text: string): Heading[] {
  const headings: Heading[] = [];
  let offset = 0;
  let inCode = false;
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) inCode = !inCode;
    else if (!inCode) {
      const match = HEADING.exec(line);
      if (match && match[1]!.length <= DEEPEST && match[2]!.trim()) {
        headings.push({
          level: match[1]!.length as Heading['level'],
          title: match[2]!.trim(),
          offset,
        });
      }
    }
    offset += line.length + 1;
  }
  return headings;
}

/** The heading whose section the caret is in, by index, or -1 before the first. */
export function currentHeading(headings: readonly Heading[], caret: number): number {
  let found = -1;
  for (const [index, heading] of headings.entries()) {
    if (heading.offset <= caret) found = index;
    else break;
  }
  return found;
}
