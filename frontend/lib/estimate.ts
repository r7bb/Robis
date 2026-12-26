import { durationText } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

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

/** How much of the estimate is logged, 0 to 100, capped; null with no estimate. */
export function estimateShare(estimate: number | null | undefined, logged: number): number | null {
  if (!estimate) return null;
  return Math.min(100, Math.round((logged / estimate) * 100));
}
