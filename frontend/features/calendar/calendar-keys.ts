/**
 * The calendar's single keys, as Google Calendar has them: J or N for the
 * next week, K or P for the one before, T back to this week, and M for a
 * new meeting (Google's C is already New issue everywhere here). Never with
 * Command, Ctrl or Alt held, and never a held key repeating.
 */

import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { type KeyLine, keyLines } from '../../lib/key-lines.ts';
import { inboxShortcuts } from '../../lib/list-keys.ts';
import { issuePageShortcuts } from '../issues/issue-page-keys.ts';

export type CalendarAct = 'next' | 'previous' | 'today' | 'newMeeting';

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
};

const STEPS: Readonly<Record<string, CalendarAct>> = {
  j: 'next',
  n: 'next',
  k: 'previous',
  p: 'previous',
  t: 'today',
  m: 'newMeeting',
};

/** The week's keys as the ? list shows them, in each language. */
const calendarShortcuts = keyLines([
  { word: 'keys.calendar.next', keys: ['J'] },
  { word: 'keys.calendar.previous', keys: ['K'] },
  { word: 'keys.calendar.today', keys: ['T'] },
  { word: 'keys.calendar.newMeeting', keys: ['M'] },
  { word: 'keys.calendar.arrows', keys: ['↑', '↓', '←', '→'] },
]);

/** The same in English. */
export const CALENDAR_SHORTCUTS = calendarShortcuts();

/** A profile's key as the ? list shows it (use-edit-key.ts). */
const profileShortcuts = keyLines([{ word: 'keys.profileEdit', keys: ['E'] }]);

/**
 * The page's own keys for the ? list, by where you are: the calendar's, a
 * profile's, an issue's, the inbox's, or none; in the reader's language.
 */
export function pageShortcutsFor(
  pathname: string,
  locale: Locale = 'en',
): { title: string; shortcuts: readonly KeyLine[] } | undefined {
  const page = (
    title: 'calendar' | 'profile' | 'issue' | 'inbox',
    shortcuts: readonly KeyLine[],
  ) => ({
    title: translate(locale, `keys.page.${title}`),
    shortcuts,
  });
  if (pathname.endsWith('/calendar')) return page('calendar', calendarShortcuts(locale));
  if (/\/people\/[^/]+$/.test(pathname)) return page('profile', profileShortcuts(locale));
  if (/\/issues\/[^/]+$/.test(pathname)) return page('issue', issuePageShortcuts(locale));
  if (pathname.endsWith('/inbox')) return page('inbox', inboxShortcuts(locale));
  return undefined;
}

export function weekStepFor(event: KeyLike): CalendarAct | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return null;
  return STEPS[event.key.toLowerCase()] ?? null;
}
