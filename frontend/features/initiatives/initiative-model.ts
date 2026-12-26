import {
  type HealthCounts,
  type InitiativeStatus,
  PROJECT_UPDATE_HEALTH,
  type ProjectUpdateHealth,
} from '@robis/shared';
import { dayLine } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Initiatives as the pages say them: how far along, how their boards are
 * going, when they are aimed at, and in what order, in the viewer's
 * language. Pure, so it is tested apart from the pages.
 */

/** Where an initiative stands, as a word. */
export const statusWord = (status: InitiativeStatus, locale: Locale = 'en') =>
  translate(locale, `initiative.status.${status}`);

/**
 * Closed out of all as a whole percent, rounded down so it never says 100
 * before the last issue is closed. Nothing to do is 0.
 */
export function progressShare(closed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.floor((Math.max(0, closed) / total) * 100));
}

/** "12 of 30 issues closed", "1 of 1 issue closed", or "No issues yet". */
export function progressWords(closed: number, total: number, locale: Locale = 'en'): string {
  if (total <= 0) return translate(locale, 'initiative.noIssues');
  return translatePlural(locale, 'initiative.closedOf', total, { closed });
}

/** The board healths in the order they are said, each with how many boards, leaving out none. */
export function healthParts(
  counts: HealthCounts,
): { health: ProjectUpdateHealth | 'none'; count: number }[] {
  return [...PROJECT_UPDATE_HEALTH, 'none' as const]
    .map((health) => ({ health, count: counts[health] }))
    .filter((part) => part.count > 0);
}

/** What each board health is called in a tally: "on track", "with no recent update". */
export function healthWords(locale: Locale = 'en'): Record<ProjectUpdateHealth | 'none', string> {
  const lower = (text: string) => text.toLocaleLowerCase(locale);
  return {
    on_track: lower(translate(locale, 'update.on_track')),
    at_risk: lower(translate(locale, 'update.at_risk')),
    off_track: lower(translate(locale, 'update.off_track')),
    none: translate(locale, 'initiative.noUpdate'),
  };
}

/**
 * "2 on track, 1 at risk, 1 with no recent update", in the words given for
 * each, or empty for an initiative with no boards.
 */
export function healthSummary(
  counts: HealthCounts,
  words: Record<ProjectUpdateHealth | 'none', string>,
): string {
  return healthParts(counts)
    .map((part) => `${part.count} ${words[part.health]}`)
    .join(', ');
}

/** Whether the day it is aimed at has gone while it is still to finish. */
export function isPastTarget(
  initiative: { targetOn: string | null; status: InitiativeStatus },
  today: string,
): boolean {
  const open = initiative.status === 'planned' || initiative.status === 'active';
  return open && initiative.targetOn !== null && initiative.targetOn < today;
}

/** "Aimed at Tue 15 Dec", "Aimed at Tue 15 Dec, now past", or "No day set". */
export function targetLine(
  initiative: { targetOn: string | null; status: InitiativeStatus },
  today: string,
  locale: Locale = 'en',
): string {
  if (!initiative.targetOn) return translate(locale, 'initiative.noDay');
  const key = isPastTarget(initiative, today) ? 'initiative.aimedPast' : 'initiative.aimedAt';
  return translate(locale, key, { day: dayLine(initiative.targetOn) });
}

/** Under way first, then to start, then reached, then let go. */
const STATUS_ORDER: Record<InitiativeStatus, number> = {
  active: 0,
  planned: 1,
  done: 2,
  dropped: 3,
};

/**
 * Initiatives in reading order: by where they stand, then the soonest day
 * first with those without one after, then by name. A new list.
 */
export function sortInitiatives<
  T extends { name: string; status: InitiativeStatus; targetOn: string | null },
>(initiatives: readonly T[]): T[] {
  return [...initiatives].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      byDay(a.targetOn, b.targetOn) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

function byDay(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

/** The boards that could still be added: not archived, not in it already, by name. */
export function boardsToAdd<T extends { id: string; name: string; archived: boolean }>(
  boards: readonly T[],
  inIt: readonly { id: string }[],
): T[] {
  const taken = new Set(inIt.map((board) => board.id));
  return boards
    .filter((board) => !board.archived && !taken.has(board.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
