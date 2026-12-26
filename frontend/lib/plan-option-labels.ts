import { dateFormat } from './i18n/format.ts';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * How an issue's Cycle and Release lists name each choice: the days as a
 * person says them ("7 Dec to 20 Dec"), the year only when it is not this
 * one, and "to" between two days rather than a dash.
 */

type CycleChoice = { name: string; startsOn: string; endsOn: string };
type ReleaseChoice = { name: string; shippedAt: string | null; targetOn: string | null };

/** A calendar day, "2026-12-07", as "7 Dec", with the year when not this year's. */
function day(value: string, today: Date): string {
  const at = new Date(`${value}T12:00`);
  const sameYear = at.getFullYear() === today.getFullYear();
  return dateFormat(
    sameYear
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  ).format(at);
}

export function cycleOption(
  cycle: CycleChoice,
  today: Date = new Date(),
  locale: Locale = 'en',
): string {
  return translate(locale, 'cycle.span', {
    name: cycle.name,
    from: day(cycle.startsOn, today),
    to: day(cycle.endsOn, today),
  });
}

export function releaseOption(
  release: ReleaseChoice,
  today: Date = new Date(),
  locale: Locale = 'en',
): string {
  const name = release.name;
  if (release.shippedAt) return translate(locale, 'issue.releaseShipped', { name });
  if (release.targetOn) {
    return translate(locale, 'issue.releaseAimed', { name, day: day(release.targetOn, today) });
  }
  return name;
}
