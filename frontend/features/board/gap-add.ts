import type { IssuePriority, IssueStatus } from '@robis/shared';
import { positionInGap } from '../../lib/board-order.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { readPriority } from '../capture/quick-add.ts';

/**
 * Adding an issue in the gap between two cards (gap-list.tsx). Gap 0 is
 * above a column's first card and gap n below its nth, as a drop counts
 * them (drop-gap.ts). The rules are here, apart from the screen, so they
 * can be tested alone.
 */

/** A card as the gaps around it need it. */
export type GapCard = {
  id: string;
  key: string;
  title: string;
  status: IssueStatus;
  position: string | null;
  pending: boolean;
};

/**
 * Whether the board offers it at all: ordered by hand (sorted, a place
 * would mean nothing), to someone who may add issues, with a pointer to
 * hover with (a phone keeps the add at the top), and not while a card is
 * being moved.
 */
export function offersGapAdd({
  manual,
  canCreate,
  touchFirst,
  dragging,
  lifted,
}: {
  manual: boolean;
  canCreate: boolean;
  touchFirst: boolean;
  /** The card being dragged by a pointer or a finger, if any. */
  dragging: string | null;
  /** The card lifted by the keyboard, if any. */
  lifted: { id: string } | null;
}): boolean {
  return manual && canCreate && !touchFirst && dragging === null && lifted === null;
}

/** What a column has its attention on: the pointer, a focused card, a field open in a gap. */
export type GapAttention = {
  hovered: boolean;
  /** The index of the card holding focus, or of the one a control inside it belongs to. */
  focused: number | null;
  /** The gap whose field is open. */
  open: number | null;
};

/**
 * Whether gap `gap` shows its button. Every gap while the pointer is over
 * the column; from the keyboard only the two beside the focused card, so a
 * long column adds two stops to Tab, not one for every card.
 */
export function gapShown(gap: number, { hovered, focused, open }: GapAttention): boolean {
  if (open === gap || hovered) return true;
  return focused !== null && (gap === focused || gap === focused + 1);
}

/** A card as a button names it: its key, or its title while it has no key yet. */
function nameOf(card: GapCard): string {
  return card.pending ? `“${card.title}”` : card.key;
}

/** Where the gap is, in words: between which cards, or in which column. */
export function gapPlace(
  column: readonly GapCard[],
  gap: number,
  columnName: string,
  locale: Locale = 'en',
): string {
  const above = column[gap - 1];
  const below = column[gap];
  if (above && below) {
    return translate(locale, 'gap.between', { above: nameOf(above), below: nameOf(below) });
  }
  if (below) return translate(locale, 'gap.above', { card: nameOf(below) });
  if (above) return translate(locale, 'gap.below', { card: nameOf(above) });
  return translate(locale, 'gap.to', { column: columnName });
}

/** The gap's button, named by the cards either side: "Add an issue between GTM-3 and GTM-7". */
export function gapLabel(
  column: readonly GapCard[],
  gap: number,
  columnName: string,
  locale: Locale = 'en',
): string {
  return translate(locale, 'gap.add', { place: gapPlace(column, gap, columnName, locale) });
}

/**
 * What a key in the gap's field does: Enter files it (the form's own
 * submit), Escape or Shift-Enter put it away; nothing while a word is
 * still being composed.
 */
export function gapFieldKey(event: {
  key: string;
  shiftKey: boolean;
  isComposing: boolean;
}): 'file' | 'cancel' | null {
  if (event.isComposing) return null;
  if (event.key === 'Escape') return 'cancel';
  if (event.key === 'Enter') return event.shiftKey ? 'cancel' : 'file';
  return null;
}

/**
 * What is filed from the gap's field: the title, a priority typed as
 * `!high` and the like (as quick capture reads them), the column's status,
 * and the place a card dropped in that gap would take. Null when there is
 * no title left to file.
 */
export function gapIssueInput(
  typed: string,
  status: IssueStatus,
  column: readonly GapCard[],
  gap: number,
): { title: string; status: IssueStatus; position: string; priority?: IssuePriority } | null {
  const { title, priority } = readPriority(typed);
  if (!title) return null;
  return {
    title,
    status,
    position: positionInGap(column, gap),
    ...(priority ? { priority } : {}),
  };
}

/**
 * Which gap an open field is in, kept by the card below it (null below the
 * last), so a card arriving above it meanwhile does not move the field. If
 * that card has gone (moved away by someone else), the field is below the last.
 */
export function gapOf(ids: readonly string[], before: string | null): number {
  const at = before === null ? -1 : ids.indexOf(before);
  return at === -1 ? ids.length : at;
}
