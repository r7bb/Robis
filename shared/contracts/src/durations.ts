/**
 * Time logged on an issue, or estimated for one, as people type it and as
 * it is shown: "1h 30m", "1h30m", "90m", "1.5h", "1,5h" or a bare "45"
 * (minutes) in; "1h 30m" out. A day at most for one entry of logged time;
 * an estimate may run to 500 hours.
 */

export const TIME_ENTRY_MINUTES_MAX = 24 * 60;
/** The largest estimate Robis takes: beyond this, split the issue. */
export const ESTIMATE_MINUTES_MAX = 500 * 60;

/** Longer than anything a duration needs: a paste of something else. */
const TYPED_MAX = 32;
/** Hours then minutes, either or both: "1h 30m", "1h30m", "1.5h", "1,5 hours", "90 mins". */
const HOURS_MINUTES =
  /^(?:(\d*[.,]?\d+)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes))?$/;
/** A bare number: minutes. */
const BARE = /^\d+$/;

/**
 * Minutes from what someone typed, or null when it is not a duration Robis
 * reads or is longer than `max` (one entry of logged time, by default).
 */
export function parseDuration(typed: string, max = TIME_ENTRY_MINUTES_MAX): number | null {
  const text = typed.trim().toLowerCase();
  if (!text || text.length > TYPED_MAX) return null;
  let total: number;
  if (BARE.test(text)) {
    total = Number(text);
  } else {
    const match = HOURS_MINUTES.exec(text);
    if (!match || (match[1] === undefined && match[2] === undefined)) return null;
    // A comma between digits is a decimal point, as much of Europe writes it.
    const hours = match[1] ? Number(match[1].replace(',', '.')) : 0;
    total = hours * 60 + (match[2] ? Number(match[2]) : 0);
  }
  const minutes = Math.round(total);
  return minutes >= 1 && minutes <= max ? minutes : null;
}

/** "45m", "2h" or "1h 30m". */
export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
