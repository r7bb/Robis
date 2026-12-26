import {
  durationText,
  ESTIMATE_POINTS,
  ESTIMATE_SIZES,
  type EstimatePoints,
  type EstimateScale,
  type Estimates,
  estimateTotal,
  isEstimatePoints,
  pointsOfSize,
  sizeOfPoints,
} from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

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
  locale: Locale = 'en',
): EstimateLine | null {
  const spent = logged ?? 0;
  if (!estimate && spent === 0) return null;
  if (!estimate) {
    const time = durationText(spent);
    return { text: time, title: translate(locale, 'estimate.logged', { time }), over: false };
  }
  if (spent === 0) {
    const time = durationText(estimate);
    return {
      text: `~${time}`,
      title: translate(locale, 'estimate.noneLogged', { time }),
      over: false,
    };
  }
  const over = spent > estimate;
  const words = { spent: durationText(spent), estimate: durationText(estimate) };
  return {
    text: `${words.spent} / ${words.estimate}`,
    title: over
      ? translate(locale, 'estimate.over', { ...words, over: durationText(spent - estimate) })
      : translate(locale, 'estimate.of', words),
    over,
  };
}

/**
 * Points as a board estimating in them shows them: "3 pts" on a points
 * board, the size ("M") on a sizes board, with the words for each; null
 * without points.
 */
export function pointsLine(
  scale: Exclude<EstimateScale, 'time'>,
  points: number | null | undefined,
  locale: Locale = 'en',
): { text: string; title: string } | null {
  if (!points) return null;
  const size = scale === 'sizes' ? sizeOfPoints(points) : null;
  if (size) return { text: size, title: translate(locale, 'estimate.sized', { size }) };
  return {
    text: translatePlural(locale, 'estimate.pts', points),
    title: translatePlural(locale, 'estimate.points', points),
  };
}

/**
 * The estimate a card shows on a board estimating in `scale`: logged
 * against estimated on a time board; the points or size elsewhere, or the
 * time logged when it has no points. Null with nothing to show.
 */
export function cardEstimate(
  scale: EstimateScale,
  issue: Estimates & { loggedMinutes?: number | null },
  locale: Locale = 'en',
): EstimateLine | null {
  if (scale === 'time') return estimateLine(issue.estimateMinutes, issue.loggedMinutes, locale);
  const points = pointsLine(scale, issue.estimatePoints, locale);
  return points ? { ...points, over: false } : estimateLine(null, issue.loggedMinutes, locale);
}

/** "~6h", or "13 pts" on a points or sizes board, for rows that carry estimates; null when none do. */
export function estimateSum(
  rows: readonly Estimates[],
  scale: EstimateScale,
  locale: Locale = 'en',
): { text: string; title: string } | null {
  const total = estimateTotal(rows, scale);
  if (total <= 0) return null;
  if (scale !== 'time') {
    return {
      text: translatePlural(locale, 'estimate.pts', total),
      title: translatePlural(locale, 'estimate.pointsInAll', total),
    };
  }
  const time = durationText(total);
  return { text: `~${time}`, title: translate(locale, 'estimate.inAll', { time }) };
}

/** " · 6h of 20h estimated done" for a cycle whose issues carry estimates; nothing otherwise. */
export function cycleHoursLine(
  cycle: {
    estimatedMinutes?: number;
    estimatedDoneMinutes?: number;
  },
  locale: Locale = 'en',
): string {
  const planned = cycle.estimatedMinutes ?? 0;
  if (planned === 0) return '';
  const done = cycle.estimatedDoneMinutes ?? 0;
  return translate(locale, 'cycle.hours', {
    done: done === 0 ? '0h' : durationText(done),
    planned: durationText(planned),
  });
}

/** " · 5 of 13 points done" for a cycle whose issues carry points; nothing otherwise. */
export function cyclePointsLine(
  cycle: { estimatedPoints?: number; estimatedDonePoints?: number },
  locale: Locale = 'en',
): string {
  const planned = cycle.estimatedPoints ?? 0;
  if (planned === 0) return '';
  return translatePlural(locale, 'cycle.points', planned, {
    done: cycle.estimatedDonePoints ?? 0,
    planned,
  });
}

/** How much of the estimate is logged, 0 to 100, capped; null with no estimate. */
export function estimateShare(estimate: number | null | undefined, logged: number): number | null {
  if (!estimate) return null;
  return Math.min(100, Math.round((logged / estimate) * 100));
}

/** The choices of a points or sizes board's picker, each with the points it keeps. */
export function pointsChoices(
  scale: Exclude<EstimateScale, 'time'>,
  locale: Locale = 'en',
): { points: EstimatePoints; label: string }[] {
  if (scale === 'sizes') {
    return ESTIMATE_SIZES.map(({ size, points }) => ({
      points,
      label: translate(locale, `estimate.size.${size}`),
    }));
  }
  return ESTIMATE_POINTS.map((points) => ({
    points,
    label: translatePlural(locale, 'estimate.pointsOption', points),
  }));
}

/**
 * The picker's choice for an issue's points: the points themselves, or on
 * a sizes board the points of the size they show as (13 shows as XL, 8).
 * Null for none.
 */
export function pointsChoice(
  scale: Exclude<EstimateScale, 'time'>,
  points: number | null | undefined,
): EstimatePoints | null {
  if (scale === 'points') return isEstimatePoints(points) ? points : null;
  const size = sizeOfPoints(points);
  return size ? pointsOfSize(size) : null;
}
