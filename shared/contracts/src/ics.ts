/**
 * An iCalendar file (RFC 5545) for a calendar feed (B8), or for one shift
 * saved from the browser. Every occurrence
 * is its own event at a UTC instant, worked out in the meeting's own zone,
 * so a calendar app shows it at the right local time for whoever reads it
 * with no time-zone tables in the file and no repeat rules to misread.
 * An issue's due day is an all-day event on that date.
 */

const CRLF = '\r\n';
/** Lines are folded at 75 octets; a continuation starts with one space. */
const FOLD_OCTETS = 75;

/**
 * When an event happens: at an instant for a while; all of one day (a
 * date, YYYY-MM-DD, with no time and no zone, so it sits on that date
 * wherever it is read); or from one clock time to another on a day, with
 * no zone (floating, RFC 5545 3.3.5), so 09:00 shows at 09:00 wherever it
 * is read, as a sign-up shift's times are written.
 */
export type FeedWhen =
  | { start: Date; minutes: number }
  | { day: string }
  | { day: string; startsMinute: number; endsMinute: number };

export type FeedEvent = {
  uid: string;
  when: FeedWhen;
  title: string;
  description: string;
  url: string | null;
  canceled: boolean;
  updatedAt: Date;
};

/** A UTC instant as iCalendar writes it: 20261105T140000Z. */
export function utcStamp(instant: Date): string {
  return `${instant.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

/** Text with the characters iCalendar reserves escaped. */
export function escapeText(text: string): string {
  return (
    text
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      // Every kind of line break is a written \n: a bare CR, or a Unicode
      // separator, would otherwise start a new property for some readers.
      .replace(/\r\n|\r|\n|\u0085|\u2028|\u2029/g, '\\n')
      // Other control characters have no place in a calendar line.
      // biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
  );
}

/** One content line, folded so no physical line passes 75 octets. */
export function fold(line: string): string {
  const encoder = new TextEncoder();
  const pieces: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const octets = encoder.encode(char).length;
    // The first line has 75; each continuation 74, after its leading space.
    const limit = pieces.length === 0 ? FOLD_OCTETS : FOLD_OCTETS - 1;
    if (size + octets > limit) {
      pieces.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += octets;
  }
  pieces.push(current);
  return pieces.join(`${CRLF} `);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A date as iCalendar writes it: 20261224. */
export function dateStamp(day: string): string {
  return day.replace(/-/g, '');
}

/** A day and a minute after its midnight as a floating time: 20261231T090000, with no Z. */
export function floatingStamp(day: string, minute: number): string {
  const hours = String(Math.floor(minute / 60)).padStart(2, '0');
  const minutes = String(minute % 60).padStart(2, '0');
  return `${dateStamp(day)}T${hours}${minutes}00`;
}

/** DTSTART and DTEND for an event; an all-day one ends the next day, exclusive. */
function whenLines(when: FeedWhen): string[] {
  if ('startsMinute' in when) {
    return [
      `DTSTART:${floatingStamp(when.day, when.startsMinute)}`,
      `DTEND:${floatingStamp(when.day, when.endsMinute)}`,
    ];
  }
  if ('day' in when) {
    const next = new Date(Date.parse(`${when.day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
    return [`DTSTART;VALUE=DATE:${dateStamp(when.day)}`, `DTEND;VALUE=DATE:${dateStamp(next)}`];
  }
  const end = new Date(when.start.getTime() + when.minutes * 60_000);
  return [`DTSTART:${utcStamp(when.start)}`, `DTEND:${utcStamp(end)}`];
}

function eventLines(event: FeedEvent): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${utcStamp(event.updatedAt)}`,
    // Later edits win in the reader's calendar.
    `SEQUENCE:${Math.floor(event.updatedAt.getTime() / 1000)}`,
    ...whenLines(event.when),
    `SUMMARY:${escapeText(event.title)}`,
    ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
    ...(event.url ? [`URL:${event.url}`] : []),
    `STATUS:${event.canceled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
  ];
}

/** The whole feed, CRLF-separated and folded, ready to serve. */
export function calendarFile(name: string, events: readonly FeedEvent[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Robis//Calendar feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
    ...events.flatMap(eventLines),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join(CRLF) + CRLF;
}
