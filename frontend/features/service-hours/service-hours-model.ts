import {
  csvCell,
  hoursOfQuarters,
  QUARTERS_PER_HOUR,
  SERVICE_QUARTERS_MAX,
  SERVICE_QUARTERS_MIN,
  SERVICE_WHAT_MAX,
  type ServiceHoursStatus,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';
import { dayWords, localDayOf } from '../reimbursements/reimbursement-model.ts';

/**
 * The service hours record's sums and words without React (organization
 * mode): hours as typed into quarters, hours in words, what is wrong with
 * a new entry, a decision in words, the keeper's filter of decided
 * entries, and the CSV a keeper downloads. Days are calendar days,
 * YYYY-MM-DD, so a test can fix the clock.
 */

/** One person's line, as the keeper's table lists it. */
export type HoursLine = { id: string; name: string; username: string; approvedHours: number };

/** An entry's facts the words need. */
export type EntryFacts = {
  status: ServiceHoursStatus;
  decidedBy: { name: string | null } | null;
  decidedAt: string | null;
  declineReason: string | null;
  loggedByKeeper: boolean;
};

const NUMBER_TAGS: Record<Locale, string> = { en: 'en-GB', es: 'es-ES' };

/**
 * Hours as typed, into whole quarters of an hour: "2", "1.5", "1,25" or
 * ".75", spaces around ignored; null for anything else (empty, a sign, off
 * the quarter steps, under a quarter or over 24), for the field to say so.
 */
export function parseHours(typed: string): number | null {
  const text = typed.trim().replace(',', '.');
  if (!/^(\d{1,2}(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const quarters = Number(text) * QUARTERS_PER_HOUR;
  if (!Number.isInteger(quarters)) return null;
  return quarters >= SERVICE_QUARTERS_MIN && quarters <= SERVICE_QUARTERS_MAX ? quarters : null;
}

/** Hours as a number in the reader's language: "2.5" or "2,5". */
export function hoursNumber(hours: number, locale: Locale = 'en'): string {
  return new Intl.NumberFormat(NUMBER_TAGS[locale], { maximumFractionDigits: 2 }).format(hours);
}

/** Hours in words: "1 hour", "2.5 hours". */
export function hoursWords(hours: number, locale: Locale = 'en'): string {
  return translatePlural(locale, 'serviceHours.hours', hours, {
    hours: hoursNumber(hours, locale),
  });
}

/** A new entry as typed. */
export type EntryDraft = { servedOn: string; hours: string; what: string };

export type EntryProblems = Partial<Record<keyof EntryDraft, MessageKey>>;

/** What is wrong with a new entry, by field; empty when it may be sent. */
export function entryProblems(draft: EntryDraft, today: string): EntryProblems {
  const problems: EntryProblems = {};
  if (!draft.servedOn) problems.servedOn = 'serviceHours.form.dayMissing';
  else if (draft.servedOn > today) problems.servedOn = 'serviceHours.form.dayLater';
  if (parseHours(draft.hours) === null) problems.hours = 'serviceHours.form.hoursBad';
  const what = draft.what.trim();
  if (!what) problems.what = 'serviceHours.form.whatMissing';
  else if (what.length > SERVICE_WHAT_MAX) problems.what = 'serviceHours.form.whatLong';
  return problems;
}

/**
 * Where an entry stands, in words: "Waiting for an owner or admin",
 * "Logged by a keeper", "Approved by Ada, 3 October" or "Declined by Ada,
 * 3 October: Not a club event".
 */
export function decisionWords(entry: EntryFacts, today: string, locale: Locale = 'en'): string {
  if (entry.status === 'pending') return translate(locale, 'serviceHours.waiting');
  if (entry.loggedByKeeper) return translate(locale, 'serviceHours.loggedByKeeper');
  const name = entry.decidedBy?.name ?? translate(locale, 'serviceHours.formerMember');
  const day = entry.decidedAt ? dayWords(localDayOf(new Date(entry.decidedAt)), today, locale) : '';
  const vars = { name, day };
  if (entry.status === 'approved') return translate(locale, 'serviceHours.approvedBy', vars);
  const said = translate(locale, 'serviceHours.declinedBy', vars);
  return entry.declineReason ? `${said}: ${entry.declineReason}` : said;
}

/** Which decided entries the keeper's list shows. */
export type DecidedFilter = 'all' | ServiceHoursStatus;

/** The entries a filter shows, in the order given: a new list. */
export function filterEntries<E extends { status: ServiceHoursStatus }>(
  entries: readonly E[],
  filter: DecidedFilter,
): E[] {
  return filter === 'all' ? [...entries] : entries.filter((entry) => entry.status === filter);
}

/** Everyone's approved hours together, summed in quarters so nothing is lost to rounding. */
export function approvedTotal(lines: readonly HoursLine[]): number {
  const quarters = lines.reduce(
    (sum, line) => sum + Math.round(line.approvedHours * QUARTERS_PER_HOUR),
    0,
  );
  return hoursOfQuarters(quarters);
}

const HEADER: readonly MessageKey[] = [
  'serviceHours.csv.col.name',
  'serviceHours.csv.col.username',
  'serviceHours.csv.col.hours',
];

/**
 * The approved hours as CSV, for a chapter report or an award form: a row
 * a person, in the order given, with the hours as a plain number a
 * spreadsheet can sum (a point before any fraction, whatever the
 * language). Made in the browser from what is already on screen, so it
 * holds nothing the keeper cannot see. Headers are in the reader's
 * language; a cell a spreadsheet would read as a formula is kept as text
 * (`csvCell`).
 */
export function serviceHoursCsv(lines: readonly HoursLine[], locale: Locale): string {
  const rows = lines.map((line) => [line.name, line.username, String(line.approvedHours)]);
  const header = HEADER.map((key) => translate(locale, key));
  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The file's name: "service-hours-2026-09-01-to-2026-12-30.csv". */
export function serviceHoursCsvName({ from, to }: { from: string; to: string }): string {
  return `service-hours-${from}-to-${to}.csv`;
}
