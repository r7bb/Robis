import { isOverdue, type MilestoneCounts } from '@robis/shared';
import { dayLine } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * A board's milestones in words, and the small sums behind the line that
 * shows them: how far along each is, what its day says, which one is next
 * and the order after one moves. No React here, so it is tested on its own.
 */

/** As much of a milestone as its words need. */
export type MilestoneFacts = MilestoneCounts & {
  id: string;
  name: string;
  targetOn: string | null;
};

/** "3 of 5 done", or that nothing counts towards it yet. */
export function progressLine(milestone: MilestoneCounts, locale: Locale = 'en'): string {
  if (milestone.total === 0) return translate(locale, 'milestone.noIssues');
  return translatePlural(locale, 'milestone.doneOf', milestone.total, {
    done: milestone.done,
    total: milestone.total,
  });
}

/** Where a milestone stands against its day, said apart from its colour. */
export type DayStanding = 'reached' | 'overdue' | 'ahead' | 'none';

/**
 * Reached once everything in it is done; overdue when its day has passed
 * with work still open; ahead while its day is still to come (or today);
 * none with no day and work open, or nothing in it yet.
 */
export function dayStanding(milestone: MilestoneFacts, today: string): DayStanding {
  if (milestone.total > 0 && milestone.done === milestone.total) return 'reached';
  if (isOverdue(milestone, today)) return 'overdue';
  return milestone.targetOn ? 'ahead' : 'none';
}

/**
 * What its day says, in words: "Reached", "Overdue since Mon 4 Jan",
 * "by Fri 8 Jan", or "No day set". `sayDay` writes a calendar day in the
 * reader's language; given, so a test can pin it.
 */
export function dayWords(
  milestone: MilestoneFacts,
  today: string,
  locale: Locale = 'en',
  sayDay: (day: string) => string = dayLine,
): string {
  const standing = dayStanding(milestone, today);
  if (standing === 'reached') return translate(locale, 'milestone.reached');
  if (!milestone.targetOn) return translate(locale, 'milestone.noDay');
  const day = sayDay(milestone.targetOn);
  return standing === 'overdue'
    ? translate(locale, 'milestone.overdue', { day })
    : translate(locale, 'milestone.by', { day });
}

/**
 * How many of its issues are still open, to follow an overdue one's day
 * after a comma: "2 issues still open". Starts in lower case in every language.
 */
export function openLine(milestone: MilestoneCounts, locale: Locale = 'en'): string {
  const open = Math.max(milestone.total - milestone.done, 0);
  return translatePlural(locale, 'milestone.left', open);
}

/**
 * The milestone the closed line shows: the first in the board's order not
 * yet reached, or, when every one is, the last. None for a board without.
 */
export function nextMilestone<T extends MilestoneCounts>(milestones: readonly T[]): T | null {
  return milestones.find((m) => m.total === 0 || m.done < m.total) ?? milestones.at(-1) ?? null;
}

/**
 * The board's order with one milestone moved a place up or down, as a new
 * list; null when it cannot go that way (already first or last, or not
 * there at all).
 */
export function movedOrder(
  ids: readonly string[],
  id: string,
  direction: 'up' | 'down',
): string[] | null {
  const from = ids.indexOf(id);
  if (from === -1) return null;
  const to = direction === 'up' ? from - 1 : from + 1;
  if (to < 0 || to >= ids.length) return null;
  return ids.map((each, place) => {
    if (place === from) return ids[to]!;
    if (place === to) return ids[from]!;
    return each;
  });
}

/** A card's milestone by name, once the board's milestones are known; null for none. */
export function milestoneName(
  names: ReadonlyMap<string, string>,
  milestoneId: string | null | undefined,
): string | null {
  if (!milestoneId) return null;
  return names.get(milestoneId) ?? null;
}
