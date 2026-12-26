import type { contracts, ResponseOf } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Celebrations as the Feed words them (Phase 2c): pure, so what a card
 * says, and the well done it starts, are tested without a browser. No
 * pronouns: the card says the name.
 */

export type Celebration = ResponseOf<
  (typeof contracts)['feed.celebrations']
>['celebrations'][number];

export const celebrationsKey = (workspaceId: string) => ['feed-celebrations', workspaceId] as const;

/** Celebrations shown at once: a few, not a wall of them. */
export const CELEBRATIONS_SHOWN = 5;

/** A first name to address someone by; the whole name if there is no space. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The card's line, given the person's name (or "Someone" if unknown). */
export function lineOf(celebration: Celebration, name: string, locale: Locale = 'en'): string {
  const count = celebration.count ?? 0;
  switch (celebration.kind) {
    case 'issues_done':
      return translate(locale, 'celebrate.issuesDone', { name, count });
    case 'anniversary':
      return translatePlural(locale, 'celebrate.anniversary', celebration.count ?? 1, { name });
    case 'joined':
      return translate(locale, 'celebrate.joined', { name });
    case 'project_finished':
      return translate(locale, 'celebrate.projectDone', {
        project: celebration.projectName ?? translate(locale, 'celebrate.aProject'),
      });
    case 'cycle_cleared':
      return translate(locale, 'celebrate.cycleCleared', {
        board: celebration.projectName ?? translate(locale, 'celebrate.aBoard'),
        cycle: celebration.cycleName ?? translate(locale, 'celebrate.itsCycle'),
        count,
      });
  }
}

/** The words a well done starts with, in the composer, to change or send. */
export function wellDoneOf(celebration: Celebration, name: string, locale: Locale = 'en'): string {
  const first = firstName(name);
  switch (celebration.kind) {
    case 'issues_done':
      return translate(locale, 'well.issuesDone', { first, count: celebration.count ?? 0 });
    case 'anniversary':
      return translatePlural(locale, 'well.anniversary', celebration.count ?? 1, { first });
    case 'joined':
      return translate(locale, 'well.joined', { first });
    case 'project_finished':
      return translate(locale, 'well.projectDone', {
        project: celebration.projectName ?? translate(locale, 'well.theProject'),
      });
    case 'cycle_cleared':
      return translate(locale, 'well.cycleCleared', {
        cycle: celebration.cycleName ?? translate(locale, 'well.theCycle'),
      });
  }
}

/** What this person has put away, kept in their browser only. */
const PUT_AWAY_KEY = 'robis.celebrations.away';

export function readPutAway(userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${PUT_AWAY_KEY}.${userId}`);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Saved pruned to what is still showing, so it never outgrows a week. */
export function writePutAway(
  userId: string,
  ids: ReadonlySet<string>,
  live: readonly Celebration[],
) {
  const kept = live.map((c) => c.id).filter((id) => ids.has(id));
  try {
    localStorage.setItem(`${PUT_AWAY_KEY}.${userId}`, JSON.stringify(kept));
  } catch {
    // Private mode or full storage: it comes back next visit, nothing worse.
  }
}
