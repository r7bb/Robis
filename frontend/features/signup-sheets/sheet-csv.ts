import { csvCell, slugify } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * Who came to a sign-up sheet as CSV, for the owners and admins who credit
 * hours and report them, for example to a funder or a volunteering partner: a row
 * a person a shift, in the sheet's order, with the hours as a plain number
 * and whether they were credited. Made in the browser from the sheet on
 * screen, so it holds nothing its reader cannot already see; the waitlist
 * is left out. Times are as the sheet gives them, 09:00, for a spreadsheet.
 */

type CsvSheet = {
  heldOn: string;
  shifts: readonly {
    label: string;
    startsAt: string | null;
    endsAt: string | null;
    hours: number;
    people: readonly { name: string; username: string; credited: boolean | null }[];
  }[];
};

const HEADER: readonly MessageKey[] = [
  'signups.csv.col.name',
  'signups.csv.col.username',
  'signups.csv.col.shift',
  'signups.csv.col.day',
  'signups.csv.col.starts',
  'signups.csv.col.ends',
  'signups.csv.col.hours',
  'signups.csv.col.credited',
];

/** Whether the reader sees credits, and so may take the list: an owner or admin. */
export function sheetCsvReady(sheet: CsvSheet): boolean {
  const people = sheet.shifts.flatMap((shift) => shift.people);
  return people.length > 0 && people.every((person) => person.credited !== null);
}

export function sheetCsv(sheet: CsvSheet, locale: Locale): string {
  const rows = sheet.shifts.flatMap((shift) =>
    shift.people.map((person) => [
      person.name,
      person.username,
      shift.label,
      sheet.heldOn,
      shift.startsAt ?? '',
      shift.endsAt ?? '',
      String(shift.hours),
      translate(locale, person.credited ? 'signups.csv.yes' : 'signups.csv.no'),
    ]),
  );
  const header = HEADER.map((key) => translate(locale, key));
  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The file's name: "signups-food-bank-morning-2026-12-30.csv", by the sheet's day. */
export function sheetCsvName(title: string, heldOn: string): string {
  return `signups-${slugify(title) || 'sheet'}-${heldOn}.csv`;
}
