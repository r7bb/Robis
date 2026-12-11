/**
 * The week's single keys, as Google Calendar has them: J or N for the next
 * week, K or P for the one before, T back to this week. Never with Command,
 * Ctrl or Alt held, and never a held key repeating.
 */

export type WeekStep = 'next' | 'previous' | 'today';

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
};

const STEPS: Readonly<Record<string, WeekStep>> = {
  j: 'next',
  n: 'next',
  k: 'previous',
  p: 'previous',
  t: 'today',
};

/** The week's keys as the ? list shows them. */
export const CALENDAR_SHORTCUTS: readonly { does: string; keys: readonly string[] }[] = [
  { does: 'The next week', keys: ['J'] },
  { does: 'The week before', keys: ['K'] },
  { does: 'Back to this week', keys: ['T'] },
];

/** The page's own keys for the ? list, by where you are: the calendar's, or none. */
export function pageShortcutsFor(
  pathname: string,
): { title: string; shortcuts: typeof CALENDAR_SHORTCUTS } | undefined {
  return pathname.endsWith('/calendar')
    ? { title: 'On the calendar', shortcuts: CALENDAR_SHORTCUTS }
    : undefined;
}

export function weekStepFor(event: KeyLike): WeekStep | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return null;
  return STEPS[event.key.toLowerCase()] ?? null;
}
