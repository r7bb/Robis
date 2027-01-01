import type { Locale } from '../../../lib/i18n/locales.ts';
import { translatePlural } from '../../../lib/i18n/translate.ts';

/**
 * The organiser's changed papers nudge without React: what its row says.
 * Its link opens the meeting's papers (`papersHref`), where Tell people it
 * changed is.
 */

/** The row's title: "2 papers changed since you sent the papers for Board, January". */
export function papersChangedTitle(
  meeting: { changed: number; meetingTitle: string },
  locale: Locale = 'en',
): string {
  return translatePlural(locale, 'papersChanged.day.title', meeting.changed, {
    meeting: meeting.meetingTitle,
  });
}
