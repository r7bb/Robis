import type { HomeWidget } from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Tint } from '../../lib/tints.ts';

/**
 * What each card is called, and in a line what it shows, as Edit home lists
 * them: message keys, so both follow the chosen language. Each name is the
 * card's own title.
 */
export const WIDGET_NAMES: Record<HomeWidget, { name: MessageKey; about: MessageKey }> = {
  'catch-up': { name: 'catchUp.title', about: 'widget.catchUp.about' },
  assigned: { name: 'home.needsYou', about: 'widget.assigned.about' },
  'your-day': { name: 'day.title', about: 'widget.yourDay.about' },
  mentions: { name: 'home.mentions', about: 'widget.mentions.about' },
  meetings: { name: 'meetings.title', about: 'widget.meetings.about' },
  boards: { name: 'home.yoursByBoard', about: 'widget.boards.about' },
  decisions: { name: 'home.decisions', about: 'widget.decisions.about' },
};

/**
 * Each card's own tint, worn by a small dot beside its title, so a card is
 * found by its colour as well as its name. Only a card that needs action
 * (Needs you, with something waiting) fills its header with the tint, so
 * the home has at most one coloured band (`HomeCard`). There are more
 * cards than tints, so a card shares only with one far from it in the
 * usual order (Decisions to revisit, last, with Catch up, first); none
 * means anything: Needs you is not red.
 */
export const WIDGET_TINTS: Record<HomeWidget, Tint> = {
  'catch-up': 'lilac',
  assigned: 'lime',
  'your-day': 'sky',
  mentions: 'amber',
  meetings: 'sage',
  boards: 'coral',
  decisions: 'lilac',
};

/** Columns on a wide screen: three at most. */
const COLUMNS_MAX = 3;

/**
 * The shown cards split into columns for a wide screen, in reading order
 * down each column, the earlier columns taking any extra card: four make
 * two, one and one. On a phone the columns simply stack, so the order is
 * the same.
 */
export function columnsOf<T>(items: readonly T[]): T[][] {
  const count = Math.min(COLUMNS_MAX, items.length);
  const columns: T[][] = [];
  let start = 0;
  for (let column = 0; column < count; column++) {
    const size = Math.ceil((items.length - start) / (count - column));
    columns.push(items.slice(start, start + size));
    start += size;
  }
  return columns;
}

/** How much wider than the others the column holding Needs you is: it has the most to read. */
const NEEDS_YOU_SHARE = 1.4;

/**
 * The wide-screen grid's column widths, as a `grid-template-columns` value:
 * the column holding Needs you a little wider, the rest even.
 */
export function columnWidths(columns: readonly (readonly HomeWidget[])[]): string {
  return columns
    .map((column) => `minmax(0,${column.includes('assigned') ? NEEDS_YOU_SHARE : 1}fr)`)
    .join(' ');
}
