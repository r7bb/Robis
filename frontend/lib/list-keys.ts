/**
 * Moving through a list of links by keyboard (the inbox, search results),
 * as Linear has it: up and down (or J and K) between entries, Home and End
 * to the ends, and in the inbox E or Delete for done and Z to undo it. No React,
 * so it is tested alone.
 */

import { keyLines } from './key-lines.ts';

const STEPS: Record<string, 1 | -1> = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };

/**
 * Where focus goes among `count` entries from the one at `at` (-1 when it
 * is outside the list, as on the tabs or the field above) for `key`; null
 * for a key that does not move, or nothing to move to.
 */
export function listStep(key: string, at: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const step = STEPS[key];
  if (step === undefined) return null;
  if (at < 0) return 0;
  return Math.min(Math.max(at + step, 0), count - 1);
}

/** H, as Linear has it: put the inbox entry in hand off till later. */
export function isSnoozeKey(key: string): boolean {
  return key === 'h' || key === 'H';
}

/** R, as mail has it: answer the inbox entry in hand where it was said. */
export function isReplyKey(key: string): boolean {
  return key === 'r' || key === 'R';
}

/**
 * E, as mail has it for done, or Delete (Backspace as a Mac's delete key
 * is): the entry in hand is done and leaves the inbox.
 */
export function isDismissKey(key: string): boolean {
  return key === 'e' || key === 'E' || key === 'Delete' || key === 'Backspace';
}

/** Z: take back what was just marked done, while Undo is offered. */
export function isUndoKey(key: string): boolean {
  return key === 'z' || key === 'Z';
}

/** The inbox's keys as the ? list shows them on the Inbox page, in each language. */
export const inboxShortcuts = keyLines([
  { word: 'keys.inbox.step', keys: ['↓', '↑'] },
  { word: 'keys.inbox.open', keys: ['Enter'] },
  { word: 'keys.inbox.reply', keys: ['R'] },
  { word: 'keys.inbox.done', keys: ['E'] },
  { word: 'keys.inbox.snooze', keys: ['H'] },
  { word: 'keys.inbox.undo', keys: ['Z'] },
]);

/** The same in English. */
export const INBOX_SHORTCUTS = inboxShortcuts();
