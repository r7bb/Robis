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

export function weekStepFor(event: KeyLike): WeekStep | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return null;
  return STEPS[event.key.toLowerCase()] ?? null;
}
