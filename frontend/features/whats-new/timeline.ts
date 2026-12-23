import type { Tint } from '../../lib/tints.ts';
import type { Area } from '../landing/changelog.ts';

/**
 * The list's shape on What's new: entries in months, newest first, each
 * area in a colour of its own. No React, so tested alone.
 */

export type MonthGroup<T> = {
  /** `2026-12`: the section's anchor and the rail's key. */
  key: string;
  /** "December 2026". */
  label: string;
  items: readonly T[];
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function monthLabel(key: string): string {
  return `${MONTHS[Number(key.slice(5, 7)) - 1] ?? ''} ${key.slice(0, 4)}`;
}

/** The section a month is drawn in, by its key: `month-2026-12`. */
export const monthAnchor = (key: string) => `month-${key}`;

/**
 * Runs of the same month, in the order given. The changelog is newest
 * first, so this keeps it that way and never sorts: a month that appeared
 * twice apart would show twice, as it was written.
 */
export function groupByMonth<T>(items: readonly T[], dateOf: (item: T) => string): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  for (const item of items) {
    const key = dateOf(item).slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.key === key) groups[groups.length - 1] = { ...last, items: [...last.items, item] };
    else groups.push({ key, label: monthLabel(key), items: [item] });
  }
  return groups;
}

/**
 * Whether an entry opens its day in the list: the date is printed once per
 * day, so a busy day reads as one block rather than a column of repeats.
 */
export function opensDay<T>(items: readonly T[], index: number, dateOf: (item: T) => string) {
  const before = items[index - 1];
  return !before || dateOf(before) !== dateOf(items[index]!);
}

/**
 * Each area's colour. Identity only, like every tint: the area's name is
 * always printed beside it, so the colour is never the only way to tell.
 */
export const AREA_TINT: Record<Area, Tint> = {
  Product: 'sky',
  Security: 'amber',
  ML: 'lilac',
  Site: 'lime',
};
