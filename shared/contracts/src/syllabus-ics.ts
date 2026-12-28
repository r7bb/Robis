import { canonicalZone } from './calendar.ts';
import { dayIn } from './meeting-soon.ts';
import { cleanSyllabusText, SYLLABUS_ITEMS_MAX } from './syllabus.ts';

/**
 * A course calendar file (.ics) turned into schedule lines to check and
 * publish: each event's first day (DTSTART) and its title (SUMMARY), one
 * line each in date order, in the same plain text a schedule is pasted in.
 * Read in the browser, on a file the instructor chose, before anything is
 * sent; what is left out, and why, is named by the file's own line.
 *
 * Only those two properties are read. A repeating event gives its first
 * day only, and says so, rather than guessing at its rule. Kept small and
 * bounded: the file's length, the events read and each line are capped,
 * and nothing here backtracks on long input.
 */

/** The longest calendar file read, in characters. */
export const SYLLABUS_ICS_MAX = 2_000_000;

export const SYLLABUS_ICS_NOTES = [
  'too_long',
  'not_a_calendar',
  'no_start',
  'cancelled',
  'repeats',
  'too_many_events',
] as const;
export type SyllabusIcsNote = { line: number; note: (typeof SYLLABUS_ICS_NOTES)[number] };

/** A property, unfolded, with the file line it starts on. */
type Property = { line: number; name: string; value: string };

/** Folded lines joined (a line starting with a space or tab goes on the one before). */
function unfold(text: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  for (const [index, raw] of text.split(/\r\n|\r|\n/).entries()) {
    const last = out[out.length - 1];
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && last) {
      out[out.length - 1] = { line: last.line, text: last.text + raw.slice(1) };
    } else if (raw.length > 0) {
      out.push({ line: index + 1, text: raw });
    }
  }
  return out;
}

/** NAME;PARAM=VALUE:value, the colon inside a quoted parameter kept. */
function property(line: number, text: string): Property | null {
  let quoted = false;
  let colon = -1;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '"') quoted = !quoted;
    else if (text[at] === ':' && !quoted) {
      colon = at;
      break;
    }
  }
  if (colon <= 0) return null;
  const [name] = text.slice(0, colon).split(';');
  return { line, name: name!.toUpperCase(), value: text.slice(colon + 1) };
}

/** Text with iCalendar's escapes undone, on one line. */
function unescaped(value: string): string {
  return value.replace(/\\([nN;,\\])/g, (_, char: string) =>
    char === 'n' || char === 'N' ? ' ' : char,
  );
}

const STAMP = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/;

/** An event's first day: as written, or on `timeZone`'s clock for a time given in UTC. */
function startDay(prop: Property, timeZone: string): string | null {
  const match = STAMP.exec(prop.value.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi, s, utc] = match;
  const day = `${y}-${mo}-${d}`;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  if (!utc || h === undefined) return day;
  const at = new Date(`${day}T${h}:${mi}:${s}Z`);
  return Number.isNaN(at.getTime()) ? null : dayIn(at, canonicalZone(timeZone) ?? 'UTC');
}

type Event = { line: number; props: Property[] };

/** Reading state: the events so far, the one being read, and how deep in its own parts. */
type Reading = { events: Event[]; current: Event | null; depth: number };

/**
 * One property's effect on the reading. Only an event's own lines, at
 * depth 0, are its. The arrays are this reader's own and are added to in
 * place, so a long hostile file costs time in step with its length.
 */
function step(state: Reading, prop: Property): Reading {
  const { current, depth } = state;
  if (!current) {
    const opens = prop.name === 'BEGIN' && prop.value.toUpperCase() === 'VEVENT';
    return opens ? { ...state, current: { line: prop.line, props: [] } } : state;
  }
  if (prop.name === 'BEGIN') return { ...state, depth: depth + 1 };
  if (prop.name === 'END' && depth > 0) return { ...state, depth: depth - 1 };
  if (prop.name === 'END') {
    state.events.push(current);
    return { ...state, current: null, depth: 0 };
  }
  if (depth === 0) current.props.push(prop);
  return state;
}

/** The file's events, each with the line it begins on. */
function eventsOf(lines: { line: number; text: string }[]): Event[] {
  let state: Reading = { events: [], current: null, depth: 0 };
  for (const { line, text } of lines) {
    const prop = property(line, text);
    if (prop) state = step(state, prop);
  }
  return state.events;
}

type Dated = { on: string; title: string };

/** One event as a schedule line's parts, or the note on why it is left out. */
function datedOf(event: Event, timeZone: string, notes: SyllabusIcsNote[]): Dated | null {
  const get = (name: string) => event.props.find((prop) => prop.name === name);
  if (get('STATUS')?.value.trim().toUpperCase() === 'CANCELLED') {
    notes.push({ line: event.line, note: 'cancelled' });
    return null;
  }
  const start = get('DTSTART');
  const on = start ? startDay(start, timeZone) : null;
  if (!on) {
    notes.push({ line: start?.line ?? event.line, note: 'no_start' });
    return null;
  }
  if (get('RRULE') || get('RDATE')) notes.push({ line: event.line, note: 'repeats' });
  const summary = get('SUMMARY');
  return { on, title: summary ? cleanSyllabusText(unescaped(summary.value)) : '' };
}

/**
 * A calendar file as schedule text, one event a line in date order, and
 * notes on what was left out. `timeZone` places times given in UTC on a
 * day. An event with no title keeps its date alone, so the schedule reader
 * names the line for a title to be written.
 */
export function syllabusFromIcs(
  ics: string,
  timeZone: string,
): { text: string; notes: SyllabusIcsNote[] } {
  if (ics.length > SYLLABUS_ICS_MAX) return { text: '', notes: [{ line: 1, note: 'too_long' }] };
  if (!/^\s*BEGIN:VCALENDAR/i.test(ics)) {
    return { text: '', notes: [{ line: 1, note: 'not_a_calendar' }] };
  }
  const events = eventsOf(unfold(ics));
  const notes: SyllabusIcsNote[] = [];
  const dated: Dated[] = [];
  // Events past the cap are not read at all, so the notes stay as few.
  for (const event of events.slice(0, SYLLABUS_ITEMS_MAX)) {
    const one = datedOf(event, timeZone, notes);
    if (one) dated.push(one);
  }
  const over = events[SYLLABUS_ITEMS_MAX];
  if (over) notes.push({ line: over.line, note: 'too_many_events' });
  const lines = dated
    .sort((a, b) => a.on.localeCompare(b.on))
    .map((item) => `${item.on} ${item.title}`.trimEnd());
  return { text: lines.join('\n'), notes };
}
