import { editorLines, type LineShape } from './editor-lines.ts';
import { type Inline, parseInline } from './inline-marks.ts';

/**
 * A document's text laid out for reading: headings, paragraphs, lists,
 * checklists, quotes, code and dividers, from the same line shapes the
 * editor draws (`editor-lines.ts`). The read-only views (a shared page,
 * history, a template, paper) render these (`markdown-view.tsx`). Lines
 * written one under another stay one under another, as they were typed.
 * No React here.
 */

export type ListItem = {
  /** How far in it is written, in steps of two spaces (a tab counts as one step). */
  depth: number;
  /** A checklist item's state; null for a plain item. */
  done: boolean | null;
  inline: Inline[];
};

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; inline: Inline[] }
  | { kind: 'paragraph'; lines: Inline[][] }
  | { kind: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { kind: 'quote'; lines: Inline[][] }
  | { kind: 'code'; text: string }
  | { kind: 'rule' };

/** Spaces that make one step in. */
const STEP = 2;
/** The most steps in a list item is drawn, so a long indent cannot push it off a phone. */
const DEEPEST_STEP = 4;

type Options = { title?: string | null; prefixes?: ReadonlySet<string> };

/** The blocks of `text`, in order. A first line that repeats `title` is left out. */
export function blocksOf(
  text: string,
  { title = null, prefixes = new Set() }: Options = {},
): Block[] {
  const blocks: Block[] = [];
  let code: string[] | null = null;
  const inline = (line: string, from = 0) => parseInline(line.slice(from), prefixes);

  for (const { text: line, shape } of editorLines(text, title)) {
    if (shape.kind === 'fence') {
      if (code) blocks.push({ kind: 'code', text: code.join('\n') });
      code = code ? null : [];
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    addLine(blocks, line, shape, inline);
  }
  // A block left open at the end is still code.
  if (code) blocks.push({ kind: 'code', text: code.join('\n') });
  return blocks;
}

function addLine(
  blocks: Block[],
  line: string,
  shape: LineShape,
  inline: (line: string, from?: number) => Inline[],
) {
  const last = blocks.at(-1);
  switch (shape.kind) {
    case 'blank':
    case 'echo':
    case 'fence':
    case 'code':
      return;
    case 'rule':
      blocks.push({ kind: 'rule' });
      return;
    case 'heading':
      blocks.push({ kind: 'heading', level: shape.level, inline: inline(line, shape.contentFrom) });
      return;
    case 'quote': {
      const words = inline(line, shape.contentFrom);
      if (last?.kind === 'quote') last.lines.push(words);
      else blocks.push({ kind: 'quote', lines: [words] });
      return;
    }
    case 'bullet':
    case 'task':
    case 'ordered':
      addItem(blocks, line, shape, inline);
      return;
    case 'text': {
      const words = inline(line);
      if (last?.kind === 'paragraph') last.lines.push(words);
      else blocks.push({ kind: 'paragraph', lines: [words] });
    }
  }
}

function addItem(
  blocks: Block[],
  line: string,
  shape: Extract<LineShape, { kind: 'bullet' | 'task' | 'ordered' }>,
  inline: (line: string, from?: number) => Inline[],
) {
  const ordered = shape.kind === 'ordered';
  const item: ListItem = {
    depth: depthOf(line.slice(0, shape.indent)),
    done: shape.kind === 'task' ? shape.checked : null,
    inline: inline(line, shape.contentFrom),
  };
  const last = blocks.at(-1);
  if (last?.kind === 'list' && last.ordered === ordered) {
    last.items.push(item);
    return;
  }
  const start = shape.kind === 'ordered' ? shape.number : 1;
  blocks.push({ kind: 'list', ordered, start, items: [item] });
}

function depthOf(indent: string): number {
  const steps = indent.replaceAll('\t', ' '.repeat(STEP)).length / STEP;
  return Math.min(Math.floor(steps), DEEPEST_STEP);
}
