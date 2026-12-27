/**
 * What each line of a document is, read the Markdown way: a heading, a
 * list item, a checklist item, a quote, a divider, code, or plain words.
 * The editor draws lines by this (`live-preview.ts`) and the read-only
 * views lay them out by it (`markdown-blocks.ts`), so both agree; the
 * stored text is never changed. Offsets are within the line. Headings are
 * found as the contents finds them (`outline.ts`): a run of `#`, a space,
 * then words, and never inside a fenced code block. No React here.
 */

export type LineShape =
  | { kind: 'text' }
  | { kind: 'blank' }
  /** A first line that only repeats the title shown above the text. */
  | { kind: 'echo' }
  /** `contentFrom`: where the words start, after the `#` run and its spaces. */
  | { kind: 'heading'; level: 1 | 2 | 3; contentFrom: number }
  /** The marker is `indent` up to `contentFrom`: `- `, `* ` or `+ `. */
  | { kind: 'bullet'; indent: number; contentFrom: number }
  | { kind: 'ordered'; indent: number; number: number; delimiter: '.' | ')'; contentFrom: number }
  /** `- [ ] ` or `- [x] `; `boxFrom` is where the `[` is. */
  | { kind: 'task'; indent: number; checked: boolean; boxFrom: number; contentFrom: number }
  | { kind: 'quote'; contentFrom: number }
  | { kind: 'rule' }
  /** A line that opens or closes a fenced code block. */
  | { kind: 'fence' }
  /** A line inside a fenced code block. */
  | { kind: 'code' };

export type ShapedLine = { text: string; shape: LineShape };

const HEADING = /^(#{1,6})[ \t]+\S/;
const HEADING_MARKS = /^#{1,6}[ \t]+/;
const FENCE = /^\s*(```|~~~)/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const TASK = /^([ \t]*)[-*+][ \t]+(\[[ xX]\])(?:[ \t]+|$)/;
const BULLET = /^([ \t]*)[-*+](?:[ \t]+|$)/;
const ORDERED = /^([ \t]*)(\d{1,9})([.)])(?:[ \t]+|$)/;
const QUOTE = /^ {0,3}>[ \t]?/;
/** Deeper headings than this read as the third level, as the contents lists them. */
const DEEPEST = 3;

/** Whether a line opens or closes a fenced code block. */
function isFence(line: string): boolean {
  return FENCE.test(line);
}

/** What one line is, outside a code block. A bare `-` is a list item waiting for words. */
export function shapeOf(line: string): LineShape {
  if (line.trim() === '') return { kind: 'blank' };
  if (isFence(line)) return { kind: 'fence' };
  const heading = HEADING.exec(line);
  if (heading) {
    const level = Math.min(heading[1]!.length, DEEPEST) as 1 | 2 | 3;
    return { kind: 'heading', level, contentFrom: HEADING_MARKS.exec(line)![0].length };
  }
  if (RULE.test(line)) return { kind: 'rule' };
  return listShape(line) ?? quoteShape(line) ?? { kind: 'text' };
}

function listShape(line: string): LineShape | null {
  const task = TASK.exec(line);
  if (task) {
    const indent = task[1]!.length;
    return {
      kind: 'task',
      indent,
      checked: task[2]!.toLowerCase() === '[x]',
      boxFrom: line.indexOf('[', indent),
      contentFrom: task[0].length,
    };
  }
  const bullet = BULLET.exec(line);
  if (bullet) return { kind: 'bullet', indent: bullet[1]!.length, contentFrom: bullet[0].length };
  const ordered = ORDERED.exec(line);
  if (ordered) {
    return {
      kind: 'ordered',
      indent: ordered[1]!.length,
      number: Number(ordered[2]),
      delimiter: ordered[3] as '.' | ')',
      contentFrom: ordered[0].length,
    };
  }
  return null;
}

function quoteShape(line: string): LineShape | null {
  const quote = QUOTE.exec(line);
  return quote ? { kind: 'quote', contentFrom: quote[0].length } : null;
}

/** The line's words without any `#` marks, trimmed and in one case, to compare with a title. */
function plainWords(line: string): string {
  return line.replace(HEADING_MARKS, '').trim().toLocaleLowerCase();
}

/** Whether `line` only repeats `title` (with or without `#` marks before it). */
export function echoesTitle(line: string, title: string | null): boolean {
  if (!title) return false;
  const words = plainWords(line);
  return words.length > 0 && words === title.trim().toLocaleLowerCase();
}

/** Each line of `text`, in order, with what it is. Joined by `\n`, their text is `text` again. */
export function editorLines(text: string, title: string | null): ShapedLine[] {
  let inCode = false;
  return text.split('\n').map((line, index): ShapedLine => {
    if (isFence(line)) {
      inCode = !inCode;
      return { text: line, shape: { kind: 'fence' } };
    }
    if (inCode) return { text: line, shape: { kind: 'code' } };
    if (index === 0 && echoesTitle(line, title)) return { text: line, shape: { kind: 'echo' } };
    return { text: line, shape: shapeOf(line) };
  });
}

/**
 * The numbers (counted from 1) of the lines that open or close a fenced
 * code block, in order, so the editor can tell whether a line it draws is
 * code without reading everything above it again.
 */
export function fenceLineNumbers(lines: Iterable<string>): number[] {
  const fences: number[] = [];
  let number = 0;
  for (const line of lines) {
    number += 1;
    if (isFence(line)) fences.push(number);
  }
  return fences;
}

/** Whether line `number` is a fence, inside a code block, or neither, from `fenceLineNumbers`. */
export function codeStateAt(fences: readonly number[], number: number): 'fence' | 'code' | null {
  let low = 0;
  let high = fences.length;
  // How many fences come before this line: an odd count means a block is open.
  while (low < high) {
    const middle = (low + high) >> 1;
    if (fences[middle]! < number) low = middle + 1;
    else high = middle;
  }
  if (fences[low] === number) return 'fence';
  return low % 2 === 1 ? 'code' : null;
}
