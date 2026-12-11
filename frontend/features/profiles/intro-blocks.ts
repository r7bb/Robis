/**
 * A profile's intro read as a README is: lines starting with #, ## or ###
 * are headings, lines starting with "- " or "* " a list, anything else
 * paragraphs, a blank line between them. The text is split, never parsed
 * as markup, so nothing written can become anything but words and links.
 */

export type IntroBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'paragraph'; text: string };

const HEADING = /^(#{1,3})\s+(.+?)\s*#*\s*$/;
const ITEM = /^\s*[-*]\s+(.+)$/;

/** One line's block, before neighbours are joined. */
function lineBlock(line: string): IntroBlock | null {
  const heading = HEADING.exec(line);
  if (heading) {
    const level = heading[1]!.length as 1 | 2 | 3;
    return { kind: 'heading', level, text: heading[2]! };
  }
  const item = ITEM.exec(line);
  if (item) return { kind: 'list', items: [item[1]!.trim()] };
  return line.trim() ? { kind: 'paragraph', text: line.trimEnd() } : null;
}

export function introBlocks(text: string): IntroBlock[] {
  const blocks: IntroBlock[] = [];
  let gap = true;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const block = lineBlock(line);
    if (!block) {
      gap = true;
      continue;
    }
    const last = blocks.at(-1);
    if (block.kind === 'list' && last?.kind === 'list' && !gap) last.items.push(...block.items);
    else if (block.kind === 'paragraph' && last?.kind === 'paragraph' && !gap)
      last.text = `${last.text}\n${block.text}`;
    else blocks.push(block);
    gap = false;
  }
  return blocks;
}
