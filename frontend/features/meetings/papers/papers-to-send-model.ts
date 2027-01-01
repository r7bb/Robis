import type { Locale } from '../../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../../lib/i18n/translate.ts';

/**
 * The organiser's papers nudge without React: where its link opens a
 * meeting's papers, and what its row says of them.
 */

/** The id a meeting's papers are found by, in a link that opens them: `papers-<meeting id>`. */
export const papersAnchor = (meetingId: string) => `papers-${meetingId}`;

/** Where a Your day row opens a meeting's papers: on its workspace's meetings page. */
export const papersHref = (meeting: { workspaceId: string; meetingId: string }) =>
  `/workspaces/${meeting.workspaceId}/meetings#${papersAnchor(meeting.meetingId)}`;

/** Whether the address's `#…` opens this meeting's papers. */
export function papersOpensAt(hash: string, meetingId: string): boolean {
  return hash === `#${papersAnchor(meetingId)}`;
}

/** What the row counts: papers the reader may open, items waiting, and how many of those are late. */
export type PapersToSendCounts = { papers: number; waiting: number; late: number };

/**
 * The row's line: "3 papers ready to send" when nothing waits, else the
 * papers (or none yet) with how many items are still due and how many late:
 * "3 papers, 1 still due, 1 late".
 */
export function papersToSendLine(counts: PapersToSendCounts, locale: Locale = 'en'): string {
  const { papers, waiting, late } = counts;
  if (waiting === 0) return translatePlural(locale, 'papersToSend.day.ready', papers);
  const stillDue = waiting - late;
  const parts = [
    papers === 0
      ? translate(locale, 'papersToSend.day.noPapers')
      : translatePlural(locale, 'papersToSend.day.papers', papers),
    ...(stillDue > 0 ? [translatePlural(locale, 'papersToSend.day.stillDue', stillDue)] : []),
    ...(late > 0 ? [translatePlural(locale, 'papersToSend.day.late', late)] : []),
  ];
  return parts.join(', ');
}
