import type { KeyboardEvent } from 'react';
import { toggleWrap } from '../features/documents/markdown-edits.ts';

/**
 * Bold and italic from the keyboard in a plain text box (the chat box, a
 * comment box): Mod+B and Mod+I put `**` or `*` round the selected words,
 * or take them off when they already have them, as the document editor
 * does. No toolbar: the marks are what gets sent, and the reader draws them.
 */

/** What the box tells a screen reader it answers to. */
export const MARK_SHORTCUTS = 'Meta+B Control+B Meta+I Control+I';

/** How far either side of the selection is looked at for marks already there. */
const AROUND = 4;

type Keys = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;

/** The mark a key press asks for: Mod+B bold, Mod+I italic; null for any other. */
export function markForKey(event: Keys): '**' | '*' | null {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'b') return '**';
  if (key === 'i') return '*';
  return null;
}

/** The words with the selection from `start` to `end` wrapped in `mark` (or unwrapped), and the new selection. */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  mark: string,
): { value: string; start: number; end: number } {
  const wrapped = toggleWrap(
    {
      before: value.slice(Math.max(0, start - AROUND), start),
      selected: value.slice(start, end),
      after: value.slice(end, end + AROUND),
    },
    mark,
  );
  return {
    value: `${value.slice(0, start + wrapped.from)}${wrapped.insert}${value.slice(start + wrapped.to)}`,
    start: start + wrapped.anchor,
    end: start + wrapped.head,
  };
}

/**
 * Mod+B or Mod+I in a text box: the words change through `setValue` and
 * the selection is put back round the same words. True when it was one.
 */
export function wrapOnMarkKey(
  event: KeyboardEvent<HTMLTextAreaElement>,
  setValue: (next: string) => void,
  after?: () => void,
): boolean {
  const mark = markForKey(event);
  if (!mark || event.nativeEvent.isComposing) return false;
  event.preventDefault();
  const box = event.currentTarget;
  const next = wrapSelection(box.value, box.selectionStart, box.selectionEnd, mark);
  setValue(next.value);
  requestAnimationFrame(() => {
    box.setSelectionRange(next.start, next.end);
    after?.();
  });
  return true;
}
