import {
  hoursOfQuarters,
  minutesOfTime,
  SIGNUP_LABEL_MAX,
  SIGNUP_NOTE_MAX,
  SIGNUP_PLACE_MAX,
  SIGNUP_SHIFTS_MAX,
  SIGNUP_SPOTS_MAX,
  SIGNUP_SPOTS_MIN,
  SIGNUP_TITLE_MAX,
  shiftDay,
  shiftsOverlap,
} from '@robis/shared';
import { formatTimeOfDay } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';
import { parseHours } from '../service-hours/service-hours-model.ts';

/**
 * Sign-up sheets without React (organization mode): a shift's places and
 * times in words, the reader's place on a waitlist, which button a shift
 * shows, whether it crosses a shift the reader already took, what is
 * wrong with a sheet being written, the body sent for it, and which
 * sign-ups a credit names. Days are calendar days, YYYY-MM-DD, so a test
 * can fix the clock.
 */

/** A shift as the page reads it. */
export type ShiftFacts = {
  id: string;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
  spots: number;
  hours: number;
  taken: number;
  waiting: number;
  people: readonly {
    id: string;
    name: string;
    signupId: string | null;
    credited: boolean | null;
  }[];
  mine: { status: 'taken' | 'waiting'; place: number | null; credited: boolean } | null;
};

/** A sheet as the page reads it. */
export type SheetFacts = {
  id: string;
  title: string;
  heldOn: string;
  place: string | null;
  note: string | null;
  open: boolean;
  held: boolean;
  shifts: readonly ShiftFacts[];
};

/** "3 of 5 taken". */
export function takenWords(shift: { taken: number; spots: number }, locale: Locale = 'en'): string {
  return translate(locale, 'signups.taken', { taken: shift.taken, spots: shift.spots });
}

/** "9:00 AM to 12:00 PM" or "09:00 to 12:00", by the reader's clock; null for a shift without times. */
export function timeWords(
  shift: { startsAt: string | null; endsAt: string | null },
  locale: Locale = 'en',
): string | null {
  if (!shift.startsAt || !shift.endsAt) return null;
  return translate(locale, 'signups.time', {
    from: formatTimeOfDay(shift.startsAt),
    to: formatTimeOfDay(shift.endsAt),
  });
}

/**
 * How full a sheet is, in one line under its title: across two or more
 * shifts, the places taken of all places and how many wait; once the day
 * has passed, how many of those with a place were credited, for the
 * owners and admins who see credits. Null when there is nothing a shift's
 * own row does not already say.
 */
export function turnoutWords(
  sheet: {
    held: boolean;
    shifts: readonly {
      spots: number;
      taken: number;
      waiting: number;
      people: readonly { credited: boolean | null }[];
    }[];
  },
  locale: Locale = 'en',
): string | null {
  const sum = (pick: (shift: (typeof sheet.shifts)[number]) => number) =>
    sheet.shifts.reduce((total, shift) => total + pick(shift), 0);
  const parts: string[] = [];
  if (sheet.shifts.length > 1) {
    parts.push(
      translatePlural(
        locale,
        'signups.turnout.places',
        sum((shift) => shift.spots),
        {
          taken: sum((shift) => shift.taken),
        },
      ),
    );
    const waiting = sum((shift) => shift.waiting);
    if (waiting > 0) parts.push(translate(locale, 'signups.turnout.waiting', { count: waiting }));
  }
  const people = sheet.shifts.flatMap((shift) => shift.people);
  const seesCredits = people.some((person) => person.credited !== null);
  if (sheet.held && seesCredits) {
    parts.push(
      translate(locale, 'signups.turnout.credited', {
        credited: people.filter((person) => person.credited === true).length,
        taken: people.length,
      }),
    );
  }
  return parts.length > 0 ? parts.join(', ') : null;
}

/** The reader's place on a shift, in words: null when they have none there. */
export function mineWords(shift: ShiftFacts, locale: Locale = 'en'): string | null {
  if (!shift.mine) return null;
  if (shift.mine.status === 'taken') {
    return translate(locale, shift.mine.credited ? 'signups.youCredited' : 'signups.youHavePlace');
  }
  return translate(locale, 'signups.youWait', { place: shift.mine.place ?? 1 });
}

/** The first few names on a shift and how many more: "Ada, Eli and 3 more". */
export function namesWords(
  people: readonly { name: string }[],
  locale: Locale = 'en',
  shown = 4,
): string {
  const named = people.slice(0, shown).map((person) => person.name);
  const more = people.length - named.length;
  if (more > 0) return translate(locale, 'signups.namesMore', { names: named.join(', '), more });
  if (named.length < 2) return named.join('');
  return translate(locale, 'signups.namesAnd', {
    names: named.slice(0, -1).join(', '),
    last: named.at(-1)!,
  });
}

const minutesOf = (shift: { startsAt: string | null; endsAt: string | null }) => ({
  startsMinute: shift.startsAt ? minutesOfTime(shift.startsAt) : null,
  endsMinute: shift.endsAt ? minutesOfTime(shift.endsAt) : null,
});

/**
 * Whether this shift crosses another on the sheet the reader signed up
 * for, a place or the waitlist: the server refuses a second one that
 * overlaps, so the page says so in place of the button.
 */
function crossesMine(sheet: SheetFacts, shift: ShiftFacts): boolean {
  return sheet.shifts.some(
    (other) =>
      other.id !== shift.id &&
      other.mine !== null &&
      shiftsOverlap(minutesOf(other), minutesOf(shift)),
  );
}

/** What a shift's button does for the reader, or why there is none. */
export type ShiftAction = 'signUp' | 'joinWaitlist' | 'leave' | 'leaveWaitlist' | 'crosses' | null;

/** The button a shift shows: none once the sheet is closed or its day has passed. */
export function shiftAction(sheet: SheetFacts, shift: ShiftFacts): ShiftAction {
  if (!sheet.open) return null;
  // A place whose hours are credited stays: the server refuses to free it.
  if (shift.mine?.credited) return null;
  if (shift.mine) return shift.mine.status === 'taken' ? 'leave' : 'leaveWaitlist';
  if (crossesMine(sheet, shift)) return 'crosses';
  return shift.taken >= shift.spots ? 'joinWaitlist' : 'signUp';
}

/** A shift being written: what was typed, and its id when it is kept from before. */
export type ShiftDraft = {
  key: string;
  id?: string;
  label: string;
  startsAt: string;
  endsAt: string;
  spots: string;
  hours: string;
};

export type SheetDraft = {
  title: string;
  heldOn: string;
  place: string;
  note: string;
  shifts: readonly ShiftDraft[];
};

type ShiftField = 'label' | 'endsAt' | 'spots' | 'hours';
type ShiftProblems = Partial<Record<ShiftField, MessageKey>>;
export type SheetProblems = {
  title?: MessageKey;
  heldOn?: MessageKey;
  place?: MessageKey;
  note?: MessageKey;
  /** By the shift's key. */
  shifts: Record<string, ShiftProblems>;
};

/** A new shift's row, empty but for one place and an hour. */
export function emptyShift(key: string): ShiftDraft {
  return { key, label: '', startsAt: '', endsAt: '', spots: '1', hours: '1' };
}

/** Places as typed: a whole number within the limits, or null. */
function parseSpots(typed: string): number | null {
  const text = typed.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const spots = Number(text);
  return spots >= SIGNUP_SPOTS_MIN && spots <= SIGNUP_SPOTS_MAX ? spots : null;
}

function shiftProblems(shift: ShiftDraft): ShiftProblems {
  const problems: ShiftProblems = {};
  const label = shift.label.trim();
  if (!label) problems.label = 'signups.form.labelMissing';
  else if (label.length > SIGNUP_LABEL_MAX) problems.label = 'signups.form.labelLong';
  const starts = shift.startsAt ? minutesOfTime(shift.startsAt) : null;
  const ends = shift.endsAt ? minutesOfTime(shift.endsAt) : null;
  if (Boolean(shift.startsAt) !== Boolean(shift.endsAt)) problems.endsAt = 'signups.form.timesBoth';
  else if (starts !== null && ends !== null && ends <= starts) {
    problems.endsAt = 'signups.form.endAfter';
  }
  if (parseSpots(shift.spots) === null) problems.spots = 'signups.form.spotsBad';
  if (parseHours(shift.hours) === null) problems.hours = 'serviceHours.form.hoursBad';
  return problems;
}

/** What is wrong with a sheet being written, by field and by shift; `isReady` says when none is. */
export function sheetProblems(draft: SheetDraft, today: string, dayKept = false): SheetProblems {
  const problems: SheetProblems = { shifts: {} };
  const title = draft.title.trim();
  if (!title) problems.title = 'signups.form.titleMissing';
  else if (title.length > SIGNUP_TITLE_MAX) problems.title = 'signups.form.titleLong';
  if (!draft.heldOn) problems.heldOn = 'signups.form.dayMissing';
  else if (draft.heldOn < today && !dayKept) problems.heldOn = 'signups.form.dayPassed';
  if (draft.place.trim().length > SIGNUP_PLACE_MAX) problems.place = 'signups.form.placeLong';
  if (draft.note.trim().length > SIGNUP_NOTE_MAX) problems.note = 'signups.form.noteLong';
  for (const shift of draft.shifts.slice(0, SIGNUP_SHIFTS_MAX)) {
    const found = shiftProblems(shift);
    if (Object.keys(found).length > 0) problems.shifts[shift.key] = found;
  }
  return problems;
}

/** Whether a sheet with these problems may be sent. */
export function isReady(problems: SheetProblems): boolean {
  const { shifts, ...fields } = problems;
  return Object.keys(fields).length === 0 && Object.keys(shifts).length === 0;
}

/** The body sent for a sheet that is ready: trimmed, places and hours as numbers. */
export function sheetBody(draft: SheetDraft) {
  return {
    title: draft.title.trim(),
    heldOn: draft.heldOn,
    place: draft.place.trim() || null,
    note: draft.note.trim() || null,
    shifts: draft.shifts.map((shift) => ({
      ...(shift.id ? { id: shift.id } : {}),
      label: shift.label.trim(),
      startsAt: shift.startsAt || null,
      endsAt: shift.endsAt || null,
      spots: parseSpots(shift.spots) ?? SIGNUP_SPOTS_MIN,
      hours: hoursOfQuarters(parseHours(shift.hours) ?? 1),
    })),
  };
}

/** A sheet as its edit form opens: each shift kept by its id. */
export function draftOf(sheet: SheetFacts, locale: Locale = 'en'): SheetDraft {
  return {
    title: sheet.title,
    heldOn: sheet.heldOn,
    place: sheet.place ?? '',
    note: sheet.note ?? '',
    shifts: sheet.shifts.map((shift) => ({
      key: shift.id,
      id: shift.id,
      label: shift.label,
      startsAt: shift.startsAt ?? '',
      endsAt: shift.endsAt ?? '',
      spots: String(shift.spots),
      hours: new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
        maximumFractionDigits: 2,
        useGrouping: false,
      }).format(shift.hours),
    })),
  };
}

/** Days between one week's sheet and the next. */
const WEEK_DAYS = 7;

/** The first day a week or more after `heldOn` that is not before `today`: same weekday. */
export function nextWeekOn(heldOn: string, today: string): string {
  let day = shiftDay(heldOn, WEEK_DAYS);
  while (day < today) day = shiftDay(day, WEEK_DAYS);
  return day;
}

/**
 * A sheet copied for its next time, as the new-sheet form opens: the same
 * title, place, note and shifts, a week on (or the first same weekday from
 * today), every shift new so nobody's place comes with it.
 */
export function copyDraft(sheet: SheetFacts, today: string, locale: Locale = 'en'): SheetDraft {
  const kept = draftOf(sheet, locale);
  return {
    ...kept,
    heldOn: nextWeekOn(sheet.heldOn, today),
    shifts: kept.shifts.map(({ id: _id, ...shift }, index) => ({ ...shift, key: `copy-${index}` })),
  };
}

/** Someone with a place, as the credit panel lists them. */
export type CreditLine = {
  signupId: string;
  name: string;
  shift: string;
  hours: number;
  credited: boolean;
};

/** Everyone with a place on the sheet, shift by shift: the waitlist is never credited. */
export function creditLines(sheet: SheetFacts): CreditLine[] {
  return sheet.shifts.flatMap((shift) =>
    shift.people.flatMap((person) =>
      person.signupId === null
        ? []
        : [
            {
              signupId: person.signupId,
              name: person.name,
              shift: shift.label,
              hours: shift.hours,
              credited: person.credited === true,
            },
          ],
    ),
  );
}

/** The sign-ups a credit names: those marked as showed up and not yet credited. */
export function creditIds(lines: readonly CreditLine[], showed: ReadonlySet<string>): string[] {
  return lines
    .filter((line) => !line.credited && showed.has(line.signupId))
    .map((line) => line.signupId);
}

/** What a credit did: how many it credited, and how many it passed over (they left the shift, or were credited meanwhile). */
export type CreditOutcome = { credited: number; passedOver: number };

/** A credit's outcome, from how many it named and how many the server credited. */
export function creditOutcome(named: number, credited: number): CreditOutcome {
  return { credited, passedOver: Math.max(0, named - credited) };
}
