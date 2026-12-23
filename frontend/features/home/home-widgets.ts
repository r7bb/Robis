import type { HomeWidget } from '@robis/shared';
import type { Tint } from '../../lib/tints.ts';

/** What each card is called, and in a line what it shows, as Edit home lists them. */
export const WIDGET_NAMES: Record<HomeWidget, { name: string; about: string }> = {
  'catch-up': { name: 'Catch me up', about: 'What changed since you last looked' },
  assigned: { name: 'Needs you', about: 'What was asked of you, then your open issues, due first' },
  'your-day': { name: 'Your day', about: 'Meetings and focus time until six' },
  mentions: { name: 'Mentions', about: 'Where someone wrote your @username' },
  meetings: { name: 'Meetings today', about: 'Every meeting today, with a way in' },
  boards: { name: 'Yours by board', about: 'How many of your issues each board holds' },
};

/**
 * Each card's own tint, worn by its title band, so the home reads as a set
 * of coloured tiles and a card is found by its colour as well as its name.
 * No two share one, and none means anything: Needs you is not red.
 */
export const WIDGET_TINTS: Record<HomeWidget, Tint> = {
  'catch-up': 'lilac',
  assigned: 'lime',
  'your-day': 'sky',
  mentions: 'amber',
  meetings: 'sage',
  boards: 'coral',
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
