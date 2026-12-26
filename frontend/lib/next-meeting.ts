/** The meeting worth a line in the top bar: one under way, or one starting within the hour. */

import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';
import { meetingState } from './today.ts';

const MINUTE = 60_000;
/** Further off than this, a meeting is not news yet. */
const SOON_MINUTES = 60;

type Meeting = {
  id: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
};

export type NextMeeting<M extends Meeting> =
  | { meeting: M; state: 'now'; minutesLeft: number }
  | { meeting: M; state: 'soon'; minutesAway: number };

/**
 * The meeting under way (the one that began last, if two overlap), else the
 * next to start within the hour; null when there is neither.
 */
export function nextMeeting<M extends Meeting>(
  meetings: readonly M[],
  now: Date,
): NextMeeting<M> | null {
  const at = now.getTime();
  const span = (m: M) => {
    const start = new Date(m.startsAt).getTime();
    return { m, start, end: start + m.durationMinutes * MINUTE };
  };
  const all = meetings.map(span);
  const under = all
    .filter(({ start, end }) => start <= at && at < end)
    .sort((a, b) => b.start - a.start)[0];
  if (under) {
    return { meeting: under.m, state: 'now', minutesLeft: Math.ceil((under.end - at) / MINUTE) };
  }
  const soon = all
    .filter(({ start }) => start > at && start - at <= SOON_MINUTES * MINUTE)
    .sort((a, b) => a.start - b.start)[0];
  if (!soon) return null;
  return { meeting: soon.m, state: 'soon', minutesAway: Math.ceil((soon.start - at) / MINUTE) };
}

/** How the top bar and the palette say when it is: "12 min left", "in 5 min". */
export function whenOf(next: NextMeeting<Meeting>, locale: Locale = 'en'): string {
  return next.state === 'now'
    ? translate(locale, 'meeting.minLeft', { count: next.minutesLeft })
    : translate(locale, 'meeting.inMin', { count: next.minutesAway });
}

/**
 * The meeting there is a Join for: the one next (as above), when it has a
 * link and is under way or about to start (today.ts's lead); null otherwise.
 */
export function joinableMeeting<M extends Meeting & { joinUrl?: string | null }>(
  meetings: readonly M[],
  now: Date,
  locale: Locale = 'en',
): { meeting: M & { joinUrl: string }; when: string } | null {
  const next = nextMeeting(meetings, now);
  if (!next) return null;
  const { meeting } = next;
  const { joinUrl } = meeting;
  if (!joinUrl) return null;
  if (meetingState(new Date(meeting.startsAt), meeting.durationMinutes, now) === 'later')
    return null;
  return { meeting: { ...meeting, joinUrl }, when: whenOf(next, locale) };
}
