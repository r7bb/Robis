import { addDays, instantOf, type Wall, wallOf } from '@robis/shared';
import type { Day } from './week-model.ts';

/**
 * Sharing free time from the week: the stretches picked, kept merged and
 * clear of your meetings and of time already gone, and the plain line that
 * is copied for someone else ("Tue 14:00 to 16:00, Wed 10:00 to 11:00
 * (Europe/London)"). Pure, and in an explicit zone, so it is tested across
 * midnight, a clock change and zones far apart. Nothing here is sent
 * anywhere: the picks live in the page until they are copied.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A free part shorter than this, left between meetings, is not worth offering. */
const SHORTEST_MINUTES = 15;

/** A stretch of time from `start` up to `end`, both in milliseconds since 1970. */
export type Slot = { readonly start: number; readonly end: number };

/** Time a meeting takes, as the week sends it. */
export type Busy = { readonly start: Date; readonly minutes: number };

/** What became of a pick: kept whole, cut down to its free parts, or not kept. */
export type PickOutcome = 'added' | 'trimmed' | 'taken' | 'past';

/** A meeting as the week lists it, with your answer (null when not invited). */
type Listed = {
  readonly startsAt: string;
  readonly durationMinutes: number;
  readonly myResponse: 'pending' | 'yes' | 'no' | 'maybe' | null;
};

/**
 * The meetings that take your time: those you are invited to and have not
 * said no to. A meeting you are not in, or turned down, leaves you free.
 */
export function busyTimes(meetings: readonly Listed[]): Busy[] {
  return meetings
    .filter((m) => m.myResponse !== null && m.myResponse !== 'no')
    .map((m) => ({ start: new Date(m.startsAt), minutes: m.durationMinutes }));
}

/** Slots in time order, with any that overlap or touch joined into one. */
export function mergeSlots(slots: readonly Slot[]): Slot[] {
  const ordered = slots.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  // A fresh list, built here and handed back: the slots given are untouched.
  const merged: Slot[] = [];
  for (const slot of ordered) {
    const last = merged.at(-1);
    if (last && slot.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, slot.end) };
    } else {
      merged.push(slot);
    }
  }
  return merged;
}

/**
 * What is left of `slot` once your meetings and everything before `now`
 * are cut out of it, leaving out slivers too short to offer.
 */
function freePartsOf(slot: Slot, busy: readonly Busy[], now: number): Slot[] {
  const taken = mergeSlots(
    busy.map((b) => ({ start: b.start.getTime(), end: b.start.getTime() + b.minutes * MINUTE_MS })),
  );
  // Walk the busy stretches in order, keeping the gaps before each.
  const parts: Slot[] = [];
  let cursor = Math.max(slot.start, now);
  for (const busyAt of taken) {
    if (busyAt.end <= cursor || busyAt.start >= slot.end) continue;
    if (busyAt.start > cursor) parts.push({ start: cursor, end: busyAt.start });
    cursor = Math.max(cursor, busyAt.end);
  }
  if (cursor < slot.end) parts.push({ start: cursor, end: slot.end });
  return parts.filter((part) => part.end - part.start >= SHORTEST_MINUTES * MINUTE_MS);
}

/**
 * The picks once `slot` is added: kept whole when it is all free, trimmed
 * to its free parts when a meeting or the past takes some of it, and
 * refused when nothing of it is left. The picks are never changed in place.
 */
export function addPick(
  picked: readonly Slot[],
  slot: Slot,
  busy: readonly Busy[],
  now: number,
): { slots: Slot[]; outcome: PickOutcome; kept: Slot[] } {
  if (slot.end <= now) return { slots: [...picked], outcome: 'past', kept: [] };
  const kept = freePartsOf(slot, busy, now);
  if (kept.length === 0) return { slots: [...picked], outcome: 'taken', kept };
  const whole = kept.length === 1 && kept[0]!.start === slot.start && kept[0]!.end === slot.end;
  return { slots: mergeSlots([...picked, ...kept]), outcome: whole ? 'added' : 'trimmed', kept };
}

/** The picks without the one at `index`. */
export function removePick(picked: readonly Slot[], index: number): Slot[] {
  return picked.filter((_, i) => i !== index);
}

/** A span drawn on a day's column, as a slot. */
export function slotOfSpan(span: { start: Date; minutes: number }): Slot {
  const start = span.start.getTime();
  return { start, end: start + span.minutes * MINUTE_MS };
}

const CLOCK = /^(\d{2}):(\d{2})$/;

function minutesOf(clock: string): number | null {
  const found = CLOCK.exec(clock);
  if (!found) return null;
  const hour = Number(found[1]);
  const minute = Number(found[2]);
  if (hour > 24 || minute > 59 || (hour === 24 && minute > 0)) return null;
  return hour * 60 + minute;
}

/**
 * The slot a day and two times of day ("09:00", "17:30") make, for picking
 * by keyboard. An end of 00:00 (or 24:00) is that night's midnight. Null
 * when a time cannot be read or the end does not come after the start.
 */
export function slotOfTimes(day: Day, from: string, to: string, zone: string): Slot | null {
  const start = minutesOf(from);
  const endRaw = minutesOf(to);
  if (start === null || endRaw === null || start >= 24 * 60) return null;
  const end = endRaw === 0 ? 24 * 60 : endRaw;
  if (end <= start) return null;
  const at = (minutes: number) =>
    minutes === 24 * 60
      ? instantOf(addDays(day, 1), zone).getTime()
      : instantOf({ ...day, hour: Math.floor(minutes / 60), minute: minutes % 60 }, zone).getTime();
  return { start: at(start), end: at(end) };
}

/** How a day and the joining "to" are written: English unless the page says otherwise. */
type Words = {
  /** "Tue", or "Tue 22 Dec" when the picks cover more than a week. */
  day: (day: Day, withDate: boolean) => string;
  span: (start: string, end: string) => string;
};

const english = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });
const WEEKDAY = english({ weekday: 'short' });
const WEEKDAY_DATE = english({ weekday: 'short', day: 'numeric', month: 'short' });

const ENGLISH: Words = {
  day: (day, withDate) =>
    (withDate ? WEEKDAY_DATE : WEEKDAY)
      .format(new Date(Date.UTC(day.year, day.month - 1, day.day)))
      .replace(',', ''),
  span: (start, end) => `${start} to ${end}`,
};

const pad = (n: number) => String(n).padStart(2, '0');
const clockOf = (wall: Wall) => `${pad(wall.hour)}:${pad(wall.minute)}`;
const dateOf = (wall: Wall): Day => ({ ...wall, hour: 0, minute: 0 });
const dayNumber = (wall: Wall) => Date.UTC(wall.year, wall.month - 1, wall.day) / DAY_MS;

/**
 * One slot in words, in `zone` on a 24 hour clock: "Tue 14:00 to 16:00";
 * across midnight "Tue 23:00 to Wed 01:00"; ending at midnight "Tue 22:00
 * to 24:00", so the end is never read as that morning.
 */
export function slotText(
  slot: Slot,
  zone: string,
  withDate = false,
  words: Words = ENGLISH,
): string {
  const from = wallOf(new Date(slot.start), zone);
  const to = wallOf(new Date(slot.end), zone);
  const days = dayNumber(to) - dayNumber(from);
  const start = `${words.day(dateOf(from), withDate)} ${clockOf(from)}`;
  if (days === 0) return words.span(start, clockOf(to));
  if (days === 1 && to.hour === 0 && to.minute === 0) return words.span(start, '24:00');
  return words.span(start, `${words.day(dateOf(to), withDate)} ${clockOf(to)}`);
}

/** A zone as people read it: "America/New York". */
export const zoneName = (zone: string) => zone.replace(/_/g, ' ');

/**
 * The picks as one line to paste to someone, in your zone, named at the
 * end. Days carry their date when the picks cover more than one week, so
 * two Tuesdays are never confused. Empty when nothing is picked.
 */
export function freeTimeText(slots: readonly Slot[], zone: string, words: Words = ENGLISH): string {
  const merged = mergeSlots(slots);
  if (merged.length === 0) return '';
  const first = wallOf(new Date(merged[0]!.start), zone);
  const last = wallOf(new Date(merged.at(-1)!.start), zone);
  const withDate = dayNumber(last) - dayNumber(first) >= 7;
  const list = merged.map((slot) => slotText(slot, zone, withDate, words)).join(', ');
  return `${list} (${zoneName(zone)})`;
}
