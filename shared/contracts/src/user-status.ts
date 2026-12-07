/**
 * A person's status, as Slack has it: an emoji and a few words ("🗓️ In a
 * meeting") that teammates see beside their name, gone by itself when the
 * time chosen for it passes. Expiry is read, not swept: a status past its
 * time is simply not shown, so nothing has to run to clear it.
 */

/** Words in a status, at most: a line beside a name, not a message. */
export const STATUS_TEXT_MAX = 80;

/** One emoji, which may be several code points (a flag, a skin tone, a family). */
export const STATUS_EMOJI_MAX = 16;

/** The furthest ahead a status may be set to clear: a long holiday. */
export const STATUS_UNTIL_MAX_DAYS = 60;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export type UserStatus = { emoji: string; text: string; until: string | null };

/** A status as stored, any part possibly missing. */
export type StoredStatus = {
  statusEmoji: string | null;
  statusText: string | null;
  statusUntil: Date | null;
};

/** The status to show at `now`, or null for none, a blank one, or one past its time. */
export function liveStatus(stored: StoredStatus, now: Date): UserStatus | null {
  const emoji = stored.statusEmoji ?? '';
  const text = stored.statusText ?? '';
  if (!emoji && !text) return null;
  if (stored.statusUntil && stored.statusUntil.getTime() <= now.getTime()) return null;
  return { emoji, text, until: stored.statusUntil?.toISOString() ?? null };
}

/** How long a status lasts, as offered when setting one. */
export type ClearAfter = '30m' | '1h' | '4h' | 'today' | 'week' | 'never';

export const CLEAR_AFTER: readonly { value: ClearAfter; label: string }[] = [
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '4h', label: '4 hours' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'never', label: 'Don’t clear' },
];

/**
 * When a status set at `now` clears, on the local clock of the device:
 * today is the coming midnight, this week the coming Monday's.
 */
export function clearAt(choice: ClearAfter, now: Date): Date | null {
  switch (choice) {
    case '30m':
      return new Date(now.getTime() + 30 * MINUTE_MS);
    case '1h':
      return new Date(now.getTime() + HOUR_MS);
    case '4h':
      return new Date(now.getTime() + 4 * HOUR_MS);
    case 'today':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    case 'week': {
      // Days until next Monday: Monday itself counts as a full week away.
      const toMonday = (8 - now.getDay()) % 7 || 7;
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + toMonday);
    }
    case 'never':
      return null;
  }
}

/** Ready-made statuses, each with how long it usually lasts. */
export const STATUS_PRESETS: readonly { emoji: string; text: string; clear: ClearAfter }[] = [
  { emoji: '🗓️', text: 'In a meeting', clear: '1h' },
  { emoji: '🎧', text: 'Focusing', clear: '4h' },
  { emoji: '🚌', text: 'Commuting', clear: '30m' },
  { emoji: '🤒', text: 'Off sick', clear: 'today' },
  { emoji: '🌴', text: 'On holiday', clear: 'never' },
];
