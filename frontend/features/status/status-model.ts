/**
 * How the status page reads its figures: a day's shade from its uptime,
 * a percentage as people write one, and the line across the top.
 */

export type Health = 'good' | 'dipped' | 'poor' | 'none';

/** At or above this a day is shown as good. */
const GOOD = 0.995;
/** Below this a day is shown as poor. */
const POOR = 0.95;

export function healthOf(uptime: number | null): Health {
  if (uptime === null) return 'none';
  if (uptime >= GOOD) return 'good';
  return uptime >= POOR ? 'dipped' : 'poor';
}

/**
 * "99.95%": two places below 100, and never rounded up to 100 when a
 * minute was missed, because that is the one number that would lie.
 */
export function percent(uptime: number): string {
  if (uptime >= 1) return '100%';
  const shown = Math.floor(uptime * 10_000) / 100;
  return `${shown.toFixed(2).replace(/\.?0+$/, '')}%`;
}

/** "Tue 2 Dec", for a UTC day. */
export function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** The line across the top: all working, or which parts are not. */
export function verdict(parts: readonly { name: string; up: boolean }[]): {
  allUp: boolean;
  text: string;
} {
  const down = parts.filter((p) => !p.up).map((p) => p.name);
  if (down.length === 0) return { allUp: true, text: 'Everything is working' };
  if (down.length === parts.length) return { allUp: false, text: 'Robis is down' };
  const names = down.length === 1 ? down[0] : `${down.slice(0, -1).join(', ')} and ${down.at(-1)}`;
  return { allUp: false, text: `${names} ${down.length === 1 ? 'is' : 'are'} down` };
}
