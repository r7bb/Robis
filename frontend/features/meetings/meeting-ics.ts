import { calendarFile, type FeedEvent, occurrences, slugify } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * A meeting as a calendar file (.ics), for someone who does not subscribe
 * to the calendar feed: made in the browser from the meeting on screen.
 * A weekly repeat gives each occurrence still to come as its own event,
 * at its own instant, as the feed does, with the feed's ids: a calendar
 * that has both shows each once, and saving it again updates it.
 */

type IcsMeeting = {
  id: string;
  title: string;
  agenda: string | null;
  joinUrl: string | null;
  startsAt: string;
  durationMinutes: number;
  timeZone: string;
  repeatCount: number | null;
  canceledAt: string | null;
};

const MINUTE_MS = 60_000;

/** Each occurrence not yet over at `now`, with its week from 0. */
function toCome(meeting: IcsMeeting, now: Date): { week: number; start: Date }[] {
  const all = occurrences({
    startsAt: new Date(meeting.startsAt),
    durationMinutes: meeting.durationMinutes,
    timeZone: meeting.timeZone,
    repeatCount: meeting.repeatCount,
  });
  const length = meeting.durationMinutes * MINUTE_MS;
  return all
    .map((start, week) => ({ week, start }))
    .filter(({ start }) => start.getTime() + length > now.getTime());
}

/** Whether there is anything to save: not called off, and not all over. */
export function meetingIcsReady(meeting: IcsMeeting, now: Date): boolean {
  return meeting.canceledAt === null && toCome(meeting, now).length > 0;
}

export function meetingIcs(
  meeting: IcsMeeting,
  options: { link: string | null; now: Date; locale: Locale },
): string {
  const { link, now, locale } = options;
  const description = [
    meeting.agenda,
    meeting.joinUrl ? translate(locale, 'meeting.ics.join', { url: meeting.joinUrl }) : null,
    translate(locale, 'meeting.ics.onRobis'),
  ]
    .filter((line) => line)
    .join('\n\n');
  const events: FeedEvent[] = toCome(meeting, now).map(({ week, start }) => ({
    uid: `${meeting.id}-${week}@robis`,
    when: { start, minutes: meeting.durationMinutes },
    title: meeting.title,
    description,
    url: link,
    canceled: false,
    updatedAt: now,
  }));
  return calendarFile(meeting.title, events);
}

/** The file's name: "meeting-weekly-sync.ics". */
export function meetingIcsName(title: string): string {
  return `meeting-${slugify(title) || 'robis'}.ics`;
}
