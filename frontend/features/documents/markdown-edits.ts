import { shapeOf } from './editor-lines.ts';

/**
 * The text changes behind the editor's commands, as plain functions of the
 * words involved: tick a checklist item, turn a line into a list or a
 * heading, wrap words in `**`, carry a list on to the next line, and what
 * the slash menu puts in. Each returns new text and never changes its
 * input; the editor turns the result into one edit on the shared text.
 * No React and no editor here.
 */

/** What a line can be turned into from the toolbar, the slash menu or a shortcut. */
export type LineKind = 'h1' | 'h2' | 'h3' | 'bullet' | 'ordered' | 'task' | 'quote';

const PREFIX: Record<LineKind, string> = {
  h1: '# ',
  h2: '## ',
  h3: '### ',
  bullet: '- ',
  ordered: '1. ',
  task: '- [ ] ',
  quote: '> ',
};

/** The checklist line with its box ticked or cleared; null when it is not a checklist item. */
export function toggleTaskLine(line: string): string | null {
  const shape = shapeOf(line);
  if (shape.kind !== 'task') return null;
  const box = shape.checked ? '[ ]' : '[x]';
  return `${line.slice(0, shape.boxFrom)}${box}${line.slice(shape.boxFrom + 3)}`;
}

/** Where a line's own words start and how far in it is, past any heading, list or quote marker. */
function wordsOf(line: string): { indent: string; words: string; kind: LineKind | null } {
  const shape = shapeOf(line);
  switch (shape.kind) {
    case 'heading':
      return { indent: '', words: line.slice(shape.contentFrom), kind: `h${shape.level}` };
    case 'bullet':
    case 'task':
    case 'ordered':
      return {
        indent: line.slice(0, shape.indent),
        words: line.slice(shape.contentFrom),
        kind: shape.kind,
      };
    case 'quote':
      return { indent: '', words: line.slice(shape.contentFrom), kind: 'quote' };
    default:
      return { indent: '', words: line, kind: null };
  }
}

/**
 * The line turned into `kind`, keeping its words and its indent; a line
 * that already is one turns back into plain words, as a toolbar toggle does.
 */
export function setLineKind(line: string, kind: LineKind): string {
  const { indent, words, kind: was } = wordsOf(line);
  if (was === kind) return `${indent}${words}`;
  const keepsIndent = kind === 'bullet' || kind === 'ordered' || kind === 'task';
  return `${keepsIndent ? indent : ''}${PREFIX[kind]}${words}`;
}

/**
 * What Enter does at the end of a list item or quote: the next line starts
 * with the same marker (the next number, an empty box); an item with no
 * words yet ends the list instead. Null for any other line.
 */
export function continuation(line: string): { next: string } | { end: string } | null {
  const shape = shapeOf(line);
  switch (shape.kind) {
    case 'bullet':
    case 'task':
    case 'ordered': {
      const indent = line.slice(0, shape.indent);
      if (line.slice(shape.contentFrom).trim() === '') return { end: indent };
      if (shape.kind === 'task') return { next: `${indent}${line[shape.indent]} [ ] ` };
      if (shape.kind === 'ordered') {
        return { next: `${indent}${shape.number + 1}${shape.delimiter} ` };
      }
      return { next: line.slice(0, shape.contentFrom) };
    }
    case 'quote':
      if (line.slice(shape.contentFrom).trim() === '') return { end: '' };
      return { next: line.slice(0, shape.contentFrom) };
    default:
      return null;
  }
}

/** One edit to make, with where the selection lands, all as offsets from the selection's start. */
export type Wrapped = { from: number; to: number; insert: string; anchor: number; head: number };

/** How many `char` in a row end `text` (`fromEnd`) or start it. */
function runOf(text: string, char: string, fromEnd: boolean): number {
  let count = 0;
  const at = (index: number) => (fromEnd ? text[text.length - 1 - index] : text[index]);
  while (at(count) === char) count += 1;
  return count;
}

/** Whether a run of the mark's character holds the mark: `**` in two or more, `*` in an odd run. */
function holds(run: number, markLength: number): boolean {
  return markLength === 2 ? run >= 2 : run % 2 === 1;
}

/**
 * Wrap the selected words in `mark` (`**` for bold, `*` for italic), or
 * take it off when they already have it, just outside or just inside.
 * `before` and `after` are a few characters either side of the selection.
 */
export function toggleWrap(
  { before, selected, after }: { before: string; selected: string; after: string },
  mark: string,
): Wrapped {
  const length = mark.length;
  const char = mark[0]!;
  if (holds(runOf(before, char, true), length) && holds(runOf(after, char, false), length)) {
    return {
      from: -length,
      to: selected.length + length,
      insert: selected,
      anchor: -length,
      head: selected.length - length,
    };
  }
  const inner = selected.slice(length, selected.length - length);
  const wrappedInside =
    selected.length > length * 2 &&
    holds(runOf(selected, char, false), length) &&
    holds(runOf(selected, char, true), length);
  if (wrappedInside) {
    return { from: 0, to: selected.length, insert: inner, anchor: 0, head: inner.length };
  }
  return {
    from: 0,
    to: selected.length,
    insert: `${mark}${selected}${mark}`,
    anchor: length,
    head: length + selected.length,
  };
}

/** A link around the selected words, the address ready to type over; empty, a link to fill in. */
export function linkAround(selected: string): Wrapped {
  const placeholder = 'https://';
  const insert = `[${selected}](${placeholder})`;
  if (selected === '') return { from: 0, to: 0, insert, anchor: 1, head: 1 };
  const address = selected.length + 3;
  return {
    from: 0,
    to: selected.length,
    insert,
    anchor: address,
    head: address + placeholder.length,
  };
}

/** What the slash menu offers, in the order it lists them. */
export const SLASH_ITEMS = [
  'h1',
  'h2',
  'h3',
  'bullet',
  'ordered',
  'task',
  'quote',
  'divider',
  'code',
  'issue',
] as const;
export type SlashItem = (typeof SLASH_ITEMS)[number];

/** The words a slash item puts where the `/` was, and where the caret goes in them. */
export function slashInsertion(item: Exclude<SlashItem, 'issue'>): {
  text: string;
  caret: number;
} {
  switch (item) {
    case 'divider':
      return { text: '---\n', caret: 4 };
    case 'code':
      return { text: '```\n\n```', caret: 4 };
    default:
      return { text: PREFIX[item], caret: PREFIX[item].length };
  }
}

/** The most a slash command's search words run to before the menu gives up. */
const SLASH_QUERY_MAX = 24;
const SLASH = new RegExp(`^/([\\p{L}\\p{N}]{0,${SLASH_QUERY_MAX}})$`, 'u');

/**
 * The words typed after a `/` that opens a line, when the caret is right
 * after them and nothing follows on the line; null when the menu is not
 * being asked for.
 */
export function slashQuery(beforeCaret: string, afterCaret: string): string | null {
  if (afterCaret.trim() !== '') return null;
  const match = SLASH.exec(beforeCaret);
  return match ? match[1]!.toLocaleLowerCase() : null;
}

/** The slash items whose name or words start with what was typed, in the menu's order. */
export function slashMatches(
  query: string,
  wordsOf: (item: SlashItem) => string,
): readonly SlashItem[] {
  if (query === '') return SLASH_ITEMS;
  const typed = query.toLocaleLowerCase();
  return SLASH_ITEMS.filter((item) => {
    const words = wordsOf(item).toLocaleLowerCase();
    return (
      item.startsWith(typed) ||
      words.startsWith(typed) ||
      words.split(/\s+/).some((word) => word.startsWith(typed))
    );
  });
}
