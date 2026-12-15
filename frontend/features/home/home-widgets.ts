import type { HomeWidget } from '@robis/shared';

/** What each card is called, and in a line what it shows, as Edit home lists them. */
export const WIDGET_NAMES: Record<HomeWidget, { name: string; about: string }> = {
  'catch-up': { name: 'Catch me up', about: 'What changed since you last looked' },
  assigned: { name: 'Needs you', about: 'What was asked of you, then your open issues, due first' },
  'your-day': { name: 'Your day', about: 'Meetings and focus time until six' },
  mentions: { name: 'Mentions', about: 'Where someone wrote your @username' },
  meetings: { name: 'Meetings today', about: 'Every meeting today, with a way in' },
  boards: { name: 'Yours by board', about: 'How many of your issues each board holds' },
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
