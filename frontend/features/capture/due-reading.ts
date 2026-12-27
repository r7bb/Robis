import type { DueReading } from '@robis/shared';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';

/** Monday, where the browser cannot say which day a week starts. */
const WEEK_START_UNKNOWN = 1;
const SUNDAY_IN_WEEK_INFO = 7;

type WeekInfo = { firstDay: number };
type WithWeekInfo = Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo };

/** The day this person's weeks start, 0 Sunday to 6 Saturday, from how their dates are written. */
function weekStartOf(tag: string): number {
  try {
    const locale = new Intl.Locale(tag) as WithWeekInfo;
    const info = locale.getWeekInfo?.() ?? locale.weekInfo;
    return info ? info.firstDay % SUNDAY_IN_WEEK_INFO : WEEK_START_UNKNOWN;
  } catch {
    return WEEK_START_UNKNOWN;
  }
}

/** Whether this person writes the day before the month ("30/12"), as their dates are shown. */
function dayFirstIn(tag: string): boolean {
  // Any day whose day and month differ shows the order.
  const parts = new Intl.DateTimeFormat(tag).formatToParts(new Date(2026, 11, 30));
  const at = (type: string) => parts.findIndex((part) => part.type === type);
  return at('day') < at('month');
}

/** How dates typed in quick capture are read: in the person's language and regional form. */
export function dueReadingFor(locale: Locale, tag: string = formatTagInUse()): DueReading {
  return { spanish: locale === 'es', dayFirst: dayFirstIn(tag), weekStart: weekStartOf(tag) };
}
