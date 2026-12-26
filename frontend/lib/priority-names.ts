import type { IssuePriority } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * Each priority by the name its badge says, in the chosen language: the
 * one source for the board, the table, the menus, the bulk bar and triage.
 * The untriaged one is "None" in a list of choices and "No priority" as a
 * heading over the work that has none.
 */
export function priorityLabel(priority: IssuePriority, locale: Locale = 'en'): string {
  return translate(locale, `priority.${priority}`);
}

/** The heading over work with no priority, where "None" alone would not say what is missing. */
export function noPriorityLabel(locale: Locale = 'en'): string {
  return translate(locale, 'priority.noPriority');
}
