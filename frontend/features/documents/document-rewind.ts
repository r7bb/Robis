import type { ChangeDay, Span } from '../rewind/rewind-model.ts';

/**
 * Rewind on a document (R6), the parts with no screen: which kept version
 * a moment shows, and the timeline's ticks, stops and ends, from the
 * versions History kept. The board's timeline is reused as it is; only
 * what it is given differs.
 */

/** A version as History lists it. */
export type KeptVersion = { id: string; createdAt: string };

/** The shortest the timeline is, so a document with one new version still has a track to drag. */
const MIN_SPAN_MS = 3_600_000;

/** The version the document read as at `at`: the latest kept at or before it, or none. */
export function versionAt<V extends KeptVersion>(versions: readonly V[], at: number): V | null {
  let shown: V | null = null;
  for (const version of versions) {
    const kept = Date.parse(version.createdAt);
    if (kept > at) continue;
    if (!shown || kept > Date.parse(shown.createdAt)) shown = version;
  }
  return shown;
}

/** A tick per day (UTC, as the board counts) with versions kept, oldest first. */
export function versionDays(versions: readonly KeptVersion[]): ChangeDay[] {
  const counts = new Map<string, number>();
  for (const version of versions) {
    const day = new Date(version.createdAt).toISOString().slice(0, 10);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return [...counts]
    .map(([day, count]) => ({ day, count }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Where Previous change and Next change go: every version, exactly, oldest first. */
export function versionStops(versions: readonly KeptVersion[]): number[] {
  return [...new Set(versions.map((version) => Date.parse(version.createdAt)))].sort(
    (a, b) => a - b,
  );
}

/** From the first version to now, and at least an hour long. */
export function versionSpan(versions: readonly KeptVersion[], now: number): Span {
  const first = versionStops(versions)[0] ?? now;
  return { from: Math.min(first, now - MIN_SPAN_MS), to: now };
}
