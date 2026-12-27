import { splitDecisionKeys } from './decisions.ts';
import { type Inline, parseInline } from './inline-marks.ts';
import { findWebLinks } from './web-addresses.ts';

/**
 * Light formatting in what people write to each other (chat, direct
 * messages, comments): **bold**, *italic*, `code` and [links](https://…)
 * inside a line, read by the documents' own reader (`inline-marks.ts`),
 * and a few shapes of whole lines: a fenced block of code, `> ` quotes,
 * and `- ` or `1. ` lists. Everything else stays as it was typed, line
 * breaks included. Text is only ever split into pieces, never treated as
 * markup. No React here.
 */

export type MessageBlock =
  /** Lines written one under another, kept so. */
  | { kind: 'lines'; lines: Inline[][] }
  | { kind: 'quote'; lines: Inline[][] }
  | { kind: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { kind: 'code'; text: string };

export type MessageMarks = {
  blocks: MessageBlock[];
  /**
   * How many bare addresses come before each one, by where it starts: a
   * workspace shows only the first few as named chips.
   */
  addressesBefore: ReadonlyMap<number, number>;
};

type Shape =
  | { kind: 'text' }
  | { kind: 'fence' }
  | { kind: 'quote'; from: number }
  | { kind: 'list'; ordered: boolean; number: number; from: number };

/** Three backticks on a line of their own, a language name after them allowed. */
const FENCE = /^\s*```[\w+#.-]*\s*$/;
const QUOTE = /^>(?: |$)/;
const BULLET = /^- /;
const ORDERED = /^(\d{1,9})\. /;

function shapeOf(line: string): Shape {
  if (FENCE.test(line)) return { kind: 'fence' };
  if (QUOTE.test(line)) return { kind: 'quote', from: Math.min(2, line.length) };
  if (BULLET.test(line)) return { kind: 'list', ordered: false, number: 1, from: 2 };
  const ordered = ORDERED.exec(line);
  if (ordered) {
    return { kind: 'list', ordered: true, number: Number(ordered[1]), from: ordered[0].length };
  }
  return { kind: 'text' };
}

/**
 * Each line's shape. A fence only counts with another below it to close
 * it: one left open is words, so a stray ``` does not swallow the rest.
 */
function shapesOf(lines: readonly string[], blocks: boolean): Shape[] {
  if (!blocks) return lines.map(() => ({ kind: 'text' }));
  const shapes = lines.map(shapeOf);
  const fences = shapes.flatMap((shape, index) => (shape.kind === 'fence' ? [index] : []));
  if (fences.length % 2 === 1) shapes[fences.at(-1)!] = { kind: 'text' };
  return shapes;
}

/** Whether `body` has a block of its own (code, a quote or a list), so it needs room for one. */
export function hasMessageBlocks(body: string): boolean {
  return shapesOf(body.split('\n'), true).some((shape) => shape.kind !== 'text');
}

type Options = {
  /** The workspace's board keys, so RB-142 is read as an issue. */
  prefixes?: ReadonlySet<string>;
  /** False where only words fit (a poll's question): every line is read as words. */
  blocks?: boolean;
};

/** The blocks of a message, and how many addresses come before each. */
export function messageMarks(
  body: string,
  { prefixes = new Set(), blocks: withBlocks = true }: Options = {},
): MessageMarks {
  const lines = body.split('\n');
  const shapes = shapesOf(lines, withBlocks);
  // Where each line starts in the message, so every piece's place is its own.
  const starts = lines.map(() => 0);
  for (let index = 1; index < lines.length; index += 1) {
    starts[index] = starts[index - 1]! + lines[index - 1]!.length + 1;
  }
  const read = (index: number) => {
    const line = lines[index]!;
    const shape = shapes[index]!;
    const from = 'from' in shape ? shape.from : 0;
    const base = starts[index]!;
    const pieces = parseInline(line.slice(from), prefixes, base + from, {
      addresses: findWebLinks,
    });
    return asWords(pieces, line, base);
  };
  const blocks = layOut(lines, shapes, read);
  const laidOut = blocks.some((block) => block.kind !== 'lines') ? blocks.flatMap(trimmed) : blocks;
  return { blocks: laidOut, addressesBefore: countAddresses(laidOut) };
}

function layOut(
  lines: readonly string[],
  shapes: readonly Shape[],
  read: (index: number) => Inline[],
): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  let code: string[] | null = null;
  for (const [index, line] of lines.entries()) {
    const shape = shapes[index]!;
    if (shape.kind === 'fence') {
      if (code) blocks.push({ kind: 'code', text: code.join('\n') });
      code = code ? null : [];
    } else if (code) {
      code.push(line);
    } else {
      addLine(blocks, shape, read(index));
    }
  }
  return blocks;
}

function addLine(blocks: MessageBlock[], shape: Shape, words: Inline[]) {
  const last = blocks.at(-1);
  if (shape.kind === 'quote') {
    if (last?.kind === 'quote') last.lines.push(words);
    else blocks.push({ kind: 'quote', lines: [words] });
    return;
  }
  if (shape.kind === 'list') {
    if (last?.kind === 'list' && last.ordered === shape.ordered) last.items.push(words);
    else blocks.push({ kind: 'list', ordered: shape.ordered, start: shape.number, items: [words] });
    return;
  }
  if (last?.kind === 'lines') last.lines.push(words);
  else blocks.push({ kind: 'lines', lines: [words] });
}

/** Lines beside a block lose the blank ones at their edges: the block's own gap stands for them. */
function trimmed(block: MessageBlock): MessageBlock[] {
  if (block.kind !== 'lines') return [block];
  const blank = (line: Inline[]) =>
    line.every((piece) => piece.kind === 'text' && !piece.text.trim());
  const first = block.lines.findIndex((line) => !blank(line));
  if (first === -1) return [];
  let last = block.lines.length - 1;
  while (blank(block.lines[last]!)) last -= 1;
  return [{ kind: 'lines', lines: block.lines.slice(first, last + 1) }];
}

/**
 * A link whose address may not be one stays as it was typed, brackets
 * and address too, so the reader sees where it claimed to go.
 */
function asWords(pieces: Inline[], line: string, base: number): Inline[] {
  return pieces.map((piece) => {
    if (piece.kind === 'link' && piece.href === null) {
      const text = line.slice(piece.from - base, piece.to - base);
      return { kind: 'text', from: piece.from, to: piece.to, text };
    }
    if (piece.kind === 'strong' || piece.kind === 'em') {
      return { ...piece, children: asWords(piece.children, line, base) };
    }
    return piece;
  });
}

/** Each bare address's place among them, in reading order; those inside a link's words are words. */
function countAddresses(blocks: readonly MessageBlock[]): Map<number, number> {
  const order = new Map<number, number>();
  const visit = (pieces: readonly Inline[]) => {
    for (const piece of pieces) {
      if (piece.kind === 'url') order.set(piece.from, order.size);
      if (piece.kind === 'strong' || piece.kind === 'em') visit(piece.children);
    }
  };
  for (const block of blocks) {
    if (block.kind === 'lines' || block.kind === 'quote') block.lines.forEach(visit);
    if (block.kind === 'list') block.items.forEach(visit);
  }
  return order;
}

/**
 * The words of a message the app marks @names in, each run as it is
 * handed over to be drawn: outside code and fences, outside addresses and
 * a link's words, and apart from decision keys. The server tells only
 * whoever these name, so nobody is told by a name the reader cannot see.
 */
export function namingWords(body: string): string[] {
  return messageMarks(body).blocks.flatMap((block) => {
    if (block.kind === 'code') return [];
    const rows = block.kind === 'list' ? block.items : block.lines;
    return rows.flatMap(wordsBetweenMarks);
  });
}

/** The runs of plain words in a line, inside bold and italic too, split apart at decision keys. */
function wordsBetweenMarks(pieces: readonly Inline[]): string[] {
  return pieces.flatMap((piece) => {
    if (piece.kind === 'strong' || piece.kind === 'em') return wordsBetweenMarks(piece.children);
    if (piece.kind !== 'text') return [];
    return splitDecisionKeys(piece.text).flatMap((part) => ('text' in part ? [part.text] : []));
  });
}
