import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * A teammate's local time, from the zone they chose to share: "09:14 for
 * them", or "… tomorrow" / "… yesterday" when their day is not the viewer's.
 */
const dayIn = (zone: string, at: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);

export function localTimeLine(
  zone: string,
  now: Date,
  viewerZone?: string,
  locale: Locale = 'en',
): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  const mine = dayIn(viewerZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, now);
  const theirs = dayIn(zone, now);
  const key =
    theirs > mine
      ? 'people.localTimeTomorrow'
      : theirs < mine
        ? 'people.localTimeYesterday'
        : 'people.localTime';
  return translate(locale, key, { time });
}
