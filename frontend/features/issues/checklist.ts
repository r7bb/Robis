/**
 * Checklists in an issue's description, written as GitHub has them:
 * `- [ ] Write the migration`, `- [x] Agree the names`. Only these lines
 * mean anything; the rest of the description stays plain text. No React.
 */

const ITEM = /^(\s*[-*]\s+\[)([ xX])(\]\s+)(.*)$/;

export type ChecklistLine =
  | { kind: 'text'; text: string }
  | { kind: 'item'; index: number; done: boolean; text: string; indent: number };

/** The description line by line: plain text, or a checklist item with its place among them. */
export function checklistLines(text: string): ChecklistLine[] {
  let index = 0;
  return text.split('\n').map((line) => {
    const match = ITEM.exec(line);
    if (!match || !match[4]!.trim()) return { kind: 'text', text: line };
    const indent = match[1]!.length - match[1]!.trimStart().length;
    return {
      kind: 'item',
      index: index++,
      done: match[2] !== ' ',
      text: match[4]!.trim(),
      indent,
    };
  });
}

/** How many items are ticked, of how many; null for a description with none. */
export function checklistProgress(
  text: string | null | undefined,
): { done: number; total: number } | null {
  if (!text) return null;
  const items = checklistLines(text).filter((line) => line.kind === 'item');
  if (items.length === 0) return null;
  return { done: items.filter((item) => item.done).length, total: items.length };
}

/** The description with item `index` ticked or unticked, every other character as it was. */
export function toggleChecklistItem(text: string, index: number): string {
  let seen = 0;
  return text
    .split('\n')
    .map((line) => {
      const match = ITEM.exec(line);
      if (!match || !match[4]!.trim()) return line;
      if (seen++ !== index) return line;
      const mark = match[2] === ' ' ? 'x' : ' ';
      return `${match[1]}${mark}${match[3]}${match[4]}`;
    })
    .join('\n');
}
