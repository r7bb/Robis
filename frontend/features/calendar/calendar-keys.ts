/**
 * The calendar's single keys, as Google Calendar has them: J or N for the
 * next week, K or P for the one before, T back to this week, and M for a
 * new meeting (Google's C is already New issue everywhere here). Never with
 * Command, Ctrl or Alt held, and never a held key repeating.
 */

import { INBOX_SHORTCUTS } from '../../lib/list-keys.ts';
import { ISSUE_PAGE_SHORTCUTS } from '../issues/issue-page-keys.ts';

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

/** The week's keys as the ? list shows them. */
export const CALENDAR_SHORTCUTS: readonly { does: string; keys: readonly string[] }[] = [
  { does: 'The next week', keys: ['J'] },
  { does: 'The week before', keys: ['K'] },
  { does: 'Back to this week', keys: ['T'] },
  { does: 'New meeting, if you may schedule', keys: ['M'] },
  { does: 'From a meeting, the one above, below or on the day beside', keys: ['↑', '↓', '←', '→'] },
];

/** A profile's key as the ? list shows it (use-edit-key.ts). */
const PROFILE_SHORTCUTS: typeof CALENDAR_SHORTCUTS = [
  { does: 'Edit your profile, on your own', keys: ['E'] },
];

/** The page's own keys for the ? list, by where you are: the calendar's, a profile's, an issue's, the inbox's, or none. */
export function pageShortcutsFor(
  pathname: string,
): { title: string; shortcuts: typeof CALENDAR_SHORTCUTS } | undefined {
  if (pathname.endsWith('/calendar'))
    return { title: 'On the calendar', shortcuts: CALENDAR_SHORTCUTS };
  if (/\/people\/[^/]+$/.test(pathname))
    return { title: 'On a profile', shortcuts: PROFILE_SHORTCUTS };
  if (/\/issues\/[^/]+$/.test(pathname))
    return { title: 'On this issue', shortcuts: ISSUE_PAGE_SHORTCUTS };
  if (pathname.endsWith('/inbox')) return { title: 'In the inbox', shortcuts: INBOX_SHORTCUTS };
  return undefined;
}

export function weekStepFor(event: KeyLike): CalendarAct | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return null;
  return STEPS[event.key.toLowerCase()] ?? null;
}
