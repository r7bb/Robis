import { durationText } from '@robis/shared';

/**
 * An issue's estimate set against the time logged on it: the words a card
 * shows, and how far through the estimate the logged time is.
 */

export type EstimateLine = {
  /** "1h 30m / 3h", "~3h" (estimated, none logged) or "1h 30m" (logged, no estimate). */
  text: string;
  /** Read aloud and shown on hover, in words. */
  title: string;
  /** More logged than estimated. */
  over: boolean;
};

export function estimateLine(
  estimate: number | null | undefined,
  logged: number | null | undefined,
): EstimateLine | null {
  const spent = logged ?? 0;
  if (!estimate && spent === 0) return null;
  if (!estimate) {
    return { text: durationText(spent), title: `${durationText(spent)} logged`, over: false };
  }
  if (spent === 0) {
    return {
      text: `~${durationText(estimate)}`,
      title: `Estimated at ${durationText(estimate)}, none logged yet`,
      over: false,
    };
  }
  const over = spent > estimate;
  return {
    text: `${durationText(spent)} / ${durationText(estimate)}`,
    title: over
      ? `${durationText(spent)} logged, ${durationText(spent - estimate)} over the ${durationText(estimate)} estimate`
      : `${durationText(spent)} logged of ${durationText(estimate)} estimated`,
    over,
  };
}

/** " · 6h of 20h estimated done" for a cycle whose issues carry estimates; nothing otherwise. */
export function cycleHoursLine(cycle: {
  estimatedMinutes?: number;
  estimatedDoneMinutes?: number;
}): string {
  const planned = cycle.estimatedMinutes ?? 0;
  if (planned === 0) return '';
  const done = cycle.estimatedDoneMinutes ?? 0;
  return ` · ${done === 0 ? '0h' : durationText(done)} of ${durationText(planned)} estimated done`;
}

/** How much of the estimate is logged, 0 to 100, capped; null with no estimate. */
export function estimateShare(estimate: number | null | undefined, logged: number): number | null {
  if (!estimate) return null;
  return Math.min(100, Math.round((logged / estimate) * 100));
}
