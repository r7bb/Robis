import type { IssueStatus } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/** Each status by the name its column heading says, for screens and sentences alike. */
export const STATUS_NAMES: Record<IssueStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELED: 'Cancelled',
};

/** A status's column name in the chosen language; English is STATUS_NAMES. */
export function statusLabel(status: IssueStatus, locale: Locale = 'en'): string {
  return translate(locale, `status.${status}`);
}

/** A status stored as text, by its column name; an unknown value as it was stored. */
export function statusName(value: string): string {
  return Object.hasOwn(STATUS_NAMES, value) ? STATUS_NAMES[value as IssueStatus] : value;
}
