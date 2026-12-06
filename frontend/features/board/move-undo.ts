import type { IssueStatus } from '@robis/shared';

/**
 * The last card moved to another column, and where it came from, so the
 * move can be taken back: its old column, and its old place in it. A move
 * within one column is not kept: its card is still in sight.
 */
export type LastMove = {
  id: string;
  key: string;
  to: IssueStatus;
  back: { status: IssueStatus; position: string };
};

/** How long the offer to undo stays, unless a pointer or focus is on it. */
export const UNDO_SHOWN_MS = 6000;

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/**
 * Command-Z on a Mac, Control-Z elsewhere, and nothing more: with Shift it
 * is redo, and where something else has a use for it (a field, a dialog:
 * `busy`) it is theirs.
 */
export function isUndoKey(event: KeyLike, busy: boolean): boolean {
  if (busy || event.shiftKey || event.altKey) return false;
  return event.key.toLowerCase() === 'z' && (event.metaKey || event.ctrlKey);
}

/** Whether a move is worth offering to undo: to another column, and back is not where it is now. */
export function undoable(from: IssueStatus, to: IssueStatus): boolean {
  return from !== to;
}
