import type { IssuePriority, IssueStatus } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The last card moved to another column, and where it came from, so the
 * move can be taken back: its old column, and its old place in it. A move
 * within one column is not kept: its card is still in sight.
 */
export type LastMove = {
  id: string;
  key: string;
  /** The category it went to. */
  to: IssueStatus;
  /** The column it went to, by key, when that is one of the board's own; its category otherwise. */
  column?: string;
  /** That column's name, for one of the board's own; null or none for a built-in one. */
  toName?: string | null;
  back: { status: IssueStatus; stateId?: string | null; position: string };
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

/** Whether a move is worth offering to undo: to another column (by key), and back is not where it is now. */
export function undoable(from: string, to: string): boolean {
  return from !== to;
}

/** The last card given another priority, and the one it had, so it can be put back. */
export type LastPriority = {
  kind: 'priority';
  id: string;
  key: string;
  to: IssuePriority;
  back: IssuePriority;
};

/** The last change the board offers to undo: a move to another column, or a new priority. */
export type LastChange = LastMove | LastPriority;

/** A card's priority changing, as an offer to undo; nothing when it is the one it has. */
export function priorityChange(
  card: { id: string; key: string; priority: IssuePriority },
  to: IssuePriority,
): LastPriority | null {
  if (card.priority === to) return null;
  return { kind: 'priority', id: card.id, key: card.key, to, back: card.priority };
}

/** What the undo note says of the change. */
export function changeSaying(
  change: LastChange,
  names: { status: (s: IssueStatus) => string; priority: (p: IssuePriority) => string },
  locale: Locale = 'en',
): string {
  if ('kind' in change) {
    return translate(locale, 'card.nowPriority', {
      key: change.key,
      priority: names.priority(change.to),
    });
  }
  return translate(locale, 'card.moved', {
    key: change.key,
    status: change.toName ?? names.status(change.to),
  });
}
