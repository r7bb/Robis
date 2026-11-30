import {
  cleanPublicText,
  PUBLIC_NOTES_MAX,
  PUBLIC_TITLE_MAX,
  publicTextProblem,
} from '@robis/shared';

/**
 * A public page's notes, read as plain text: runs of "- " lines are a list,
 * anything else a paragraph, a blank line between blocks. Nothing is a link
 * and nothing is markup, so the text shows exactly as it was written.
 */
export type NoteBlock = { kind: 'list'; items: string[] } | { kind: 'paragraph'; text: string };

export function noteBlocks(notes: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const line of notes.split('\n')) {
    const last = blocks.at(-1);
    if (line.trim() === '') {
      blocks.push({ kind: 'paragraph', text: '' });
      continue;
    }
    if (line.startsWith('- ')) {
      const item = line.slice(2).trim();
      if (last?.kind === 'list') last.items.push(item);
      else blocks.push({ kind: 'list', items: [item] });
      continue;
    }
    if (last?.kind === 'paragraph' && last.text !== '') last.text = `${last.text}\n${line}`;
    else blocks.push({ kind: 'paragraph', text: line });
  }
  return blocks.filter((block) => block.kind === 'list' || block.text !== '');
}

/** Why the text cannot go public yet, as the server will judge it, or null. */
export function draftProblem(title: string, notes: string): string | null {
  const cleanTitle = cleanPublicText(title).replace(/\n+/g, ' ');
  if (!cleanTitle) return 'Give the page a title.';
  return (
    publicTextProblem(cleanTitle, PUBLIC_TITLE_MAX) ??
    publicTextProblem(cleanPublicText(notes), PUBLIC_NOTES_MAX)
  );
}
