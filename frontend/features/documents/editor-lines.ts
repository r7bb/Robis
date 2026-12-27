/**
 * How each line of a document reads in its editor: a `#` heading, an echo
 * of the title already shown above it, or plain text. The editor draws
 * these behind its text box (see `DocumentEditor`); the stored text is
 * never changed. Headings are found as the contents finds them
 * (`outline.ts`): a run of `#`, a space, then words, and never inside a
 * fenced code block. No React here.
 */

export type EditorLine =
  | { kind: 'text'; text: string }
  /** A first line that only repeats the title shown above the text. */
  | { kind: 'echo'; text: string }
  /** `marks` is the `#` run with the spaces after it; `words` the rest of the line. */
  | { kind: 'heading'; level: 1 | 2 | 3; marks: string; words: string };

const HEADING = /^(#{1,6}[ \t]+)(\S.*)$/;
const FENCE = /^\s*(```|~~~)/;
/** Deeper headings than this read as the third level, as the contents lists them. */
const DEEPEST = 3;

/** The line's words without any `#` marks, trimmed and in one case, to compare with a title. */
function plainWords(line: string): string {
  return line
    .replace(/^#{1,6}[ \t]+/, '')
    .trim()
    .toLocaleLowerCase();
}

/** Whether `line` only repeats `title` (with or without `#` marks before it). */
export function echoesTitle(line: string, title: string | null): boolean {
  if (!title) return false;
  const words = plainWords(line);
  return words.length > 0 && words === title.trim().toLocaleLowerCase();
}

/** Each line of `text`, in order, with how it reads. Joined by `\n`, their text is `text` again. */
export function editorLines(text: string, title: string | null): EditorLine[] {
  let inCode = false;
  return text.split('\n').map((line, index): EditorLine => {
    if (FENCE.test(line)) {
      inCode = !inCode;
      return { kind: 'text', text: line };
    }
    if (index === 0 && echoesTitle(line, title)) return { kind: 'echo', text: line };
    if (inCode) return { kind: 'text', text: line };
    const match = HEADING.exec(line);
    if (!match) return { kind: 'text', text: line };
    const marks = match[1]!;
    const hashes = marks.trimEnd().length;
    return {
      kind: 'heading',
      level: Math.min(hashes, DEEPEST) as 1 | 2 | 3,
      marks,
      words: match[2]!,
    };
  });
}

/** The text an editor line stands for, so the lines can be checked to add up to the document. */
export function lineText(line: EditorLine): string {
  return line.kind === 'heading' ? `${line.marks}${line.words}` : line.text;
}
