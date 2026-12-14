/**
 * The plain parts of the activity river's interaction, kept apart from
 * React so they can be tested: the band under the pointer, stepping
 * through the days by keyboard, and which workspaces are shown.
 */
import type { Stacked } from './hero-scene.ts';

/** The least and most room above the busiest day, in pixels. */
const CREST_MIN = 12;
const CREST_MAX = 28;
const CREST_SHARE = 0.1;

/**
 * Room left above the busiest day, so its crest, its outline and the
 * marker on it stay clear of the top however tall the river is drawn.
 */
export function crestRoom(height: number): number {
  return Math.max(CREST_MIN, Math.min(CREST_MAX, Math.round(height * CREST_SHARE)));
}

/** The band whose stretch of that day holds the value; none above them all. */
export function bandAt(stacked: readonly Stacked[], day: number, value: number): string | null {
  const band = stacked.find(
    (s) => s.lower[day] !== undefined && value >= s.lower[day]! && value < s.upper[day]!,
  );
  return band?.id ?? null;
}

/**
 * The day an arrow, Home or End moves to, stopping at either end; from no
 * day yet, a step starts at today. Undefined for any other key.
 */
export function dayAfterKey(day: number | null, key: string, days: number): number | undefined {
  const last = days - 1;
  const from = day ?? last + (key === 'ArrowRight' ? -1 : 1);
  if (key === 'ArrowLeft') return Math.max(0, from - 1);
  if (key === 'ArrowRight') return Math.min(last, from + 1);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return undefined;
}

/**
 * A new set with the workspace hidden or shown again, the old one left as
 * it was. The last one showing stays, so the river is never empty.
 */
export function toggleShown(
  hidden: ReadonlySet<string>,
  id: string,
  total: number,
): ReadonlySet<string> {
  if (hidden.has(id)) return new Set([...hidden].filter((h) => h !== id));
  if (hidden.size >= total - 1) return hidden;
  return new Set([...hidden, id]);
}
