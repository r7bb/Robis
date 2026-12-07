/**
 * Quiet hours: a stretch of each day, in a person's own time zone, when
 * nothing pings their phone. Notifications still arrive in the inbox; only
 * the push waits for nobody. Times are minutes after midnight, so a
 * stretch can run past midnight (22:00 to 07:00).
 */

/** A clock time, `22:00`, as minutes after midnight; null if it is not one. */
export function minutesOf(clock: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Minutes after midnight as a clock time, `22:00`. */
export function clockOf(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** The minutes after midnight it is at `at`, on the clock in `zone`. */
function minutesIn(at: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const value = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return value('hour') * 60 + value('minute');
}

/**
 * Whether `at` falls in quiet hours running from `from` up to `until`
 * (minutes after midnight) on the clock in `zone`. A stretch that ends
 * before it starts runs past midnight; one that starts and ends at the same
 * minute is no stretch at all.
 */
export function inQuietHours(at: Date, from: number, until: number, zone: string): boolean {
  if (from === until) return false;
  const now = minutesIn(at, zone);
  return from < until ? now >= from && now < until : now >= from || now < until;
}

/**
 * Pausing pushes for now, as Slack's "pause notifications": a moment's
 * quiet beside the daily quiet hours. Kept as the time it ends, so it ends
 * by itself; past that time it is no pause at all.
 */
export type PauseFor = '1h' | '4h' | 'morning';

/** The furthest ahead a pause may run: longer is quiet hours, or turning pushes off. */
export const PUSH_PAUSE_MAX_DAYS = 7;

/** The hour "until tomorrow morning" ends at, on the device's clock. */
const MORNING_HOUR = 9;

export const PAUSE_CHOICES: readonly { value: PauseFor; label: string }[] = [
  { value: '1h', label: '1 hour' },
  { value: '4h', label: '4 hours' },
  { value: 'morning', label: 'Until morning' },
];

/** When a pause chosen at `now` ends: the next 09:00 for morning, on the local clock. */
export function pauseUntil(choice: PauseFor, now: Date): Date {
  if (choice === '1h') return new Date(now.getTime() + 60 * 60_000);
  if (choice === '4h') return new Date(now.getTime() + 4 * 60 * 60_000);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), MORNING_HOUR);
  return today.getTime() > now.getTime()
    ? today
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, MORNING_HOUR);
}

/** Whether pushes are paused at `now`. */
export function isPaused(pausedUntil: Date | null, now: Date): boolean {
  return pausedUntil !== null && pausedUntil.getTime() > now.getTime();
}
