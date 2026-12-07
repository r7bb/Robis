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
