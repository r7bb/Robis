import { calendarFile, type FeedWhen, minutesOfTime, slugify } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * One shift you hold a place on as a calendar file (.ics), for someone who
 * does not subscribe to the calendar feed: made in the browser from the
 * sheet on screen. Its times are floating, as the feed writes a shift's,
 * so 09:00 shows at 09:00; a shift without times is all of its day. The
 * event's id is the shift's, so saving it again updates the same event.
 */

type IcsSheet = { title: string; heldOn: string; place: string | null };
type IcsShift = {
  id: string;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
  mine: { status: 'taken' | 'waiting' } | null;
};

/** Whether the reader may save the shift: they have a place on it, not a place in line. */
export function shiftIcsReady(shift: IcsShift): boolean {
  return shift.mine?.status === 'taken';
}

function whenOf(sheet: IcsSheet, shift: IcsShift): FeedWhen {
  const starts = shift.startsAt ? minutesOfTime(shift.startsAt) : null;
  const ends = shift.endsAt ? minutesOfTime(shift.endsAt) : null;
  return starts !== null && ends !== null
    ? { day: sheet.heldOn, startsMinute: starts, endsMinute: ends }
    : { day: sheet.heldOn };
}

export function shiftIcs(
  sheet: IcsSheet,
  shift: IcsShift,
  options: { link: string | null; now: Date; locale: Locale },
): string {
  const { link, now, locale } = options;
  const description = sheet.place
    ? translate(locale, 'signups.ics.descriptionAt', { place: sheet.place })
    : translate(locale, 'signups.ics.description');
  const title = `${shift.label}: ${sheet.title}`;
  return calendarFile(title, [
    {
      uid: `signup-shift-${shift.id}@robis`,
      when: whenOf(sheet, shift),
      title,
      description,
      url: link,
      canceled: false,
      updatedAt: now,
    },
  ]);
}

/** The file's name: "shift-food-bank-2026-12-30.ics", by the sheet's day. */
export function shiftIcsName(title: string, heldOn: string): string {
  return `shift-${slugify(title) || 'sheet'}-${heldOn}.ics`;
}
