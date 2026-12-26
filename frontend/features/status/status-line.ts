import type { UserStatus } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * How a status reads in words, for a tooltip or a screen reader: what it
 * says, and until when on the reader's own clock. `locale` is how the time
 * and date are written ("en-GB"); `lang` is the language of the words.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(at: Date): number {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
}

/** "until 15:30" today, "until tomorrow 09:00", or "until Mon 14 Dec". */
export function untilLine(until: string, now: Date, locale?: string, lang: Locale = 'en'): string {
  const at = new Date(until);
  const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS);
  const time = at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  // A status set to clear "today" ends at midnight: that reads as tonight, not tomorrow 00:00.
  const midnight = at.getHours() === 0 && at.getMinutes() === 0;
  if (days === 0 || (days === 1 && midnight)) {
    return midnight
      ? translate(lang, 'myStatus.untilTonight')
      : translate(lang, 'myStatus.untilTime', { time });
  }
  if (days === 1) return translate(lang, 'myStatus.untilTomorrow', { time });
  const day = at.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  return translate(lang, 'myStatus.untilDay', { day });
}

/** The whole status as words: "🗓️ In a meeting, until 15:30". */
export function statusLine(
  status: UserStatus,
  now: Date,
  locale?: string,
  lang: Locale = 'en',
): string {
  const said = [status.emoji, status.text].filter(Boolean).join(' ');
  return status.until ? `${said}, ${untilLine(status.until, now, locale, lang)}` : said;
}
