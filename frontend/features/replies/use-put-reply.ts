'use client';

import type { RefObject } from 'react';
import { insertReply } from './insert-reply.ts';

/**
 * Put a saved reply into a text box where its caret is, then hand the
 * caret back just after it, the box focused; `after` runs then too (a box
 * that grows with its words measures itself again).
 */
export function usePutReply(
  box: RefObject<HTMLTextAreaElement | null>,
  text: string,
  setText: (next: string) => void,
  after?: () => void,
): (words: string) => void {
  return (words) => {
    const element = box.current;
    const next = insertReply(text, element?.selectionStart ?? text.length, words);
    setText(next.text);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(next.caret, next.caret);
      after?.();
    });
  };
}
