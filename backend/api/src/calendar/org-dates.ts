import type { FeedEvent } from '@robis/shared';
import type { MyOrgDateDay } from '../org-dates/store.ts';

/**
 * Organization dates (O7) in someone's calendar feed: this year's and next
 * year's day of each of their dates, so a subscription always shows the
 * next one, each an all-day event. The id is the date's and the year's, so
 * a calendar app updates the event when the date moves rather than adding
 * another. Nothing about who holds a seat: the title is the date's name,
 * and the description says which seat it is for, if any.
 */

/** Which years the feed carries: the year of `today` and the one after. */
export function feedYears(today: string): { firstDay: string; lastDay: string } {
  const year = Number(today.slice(0, 4));
  return { firstDay: `${year}-01-01`, lastDay: `${year + 1}-12-31` };
}

/** One day of an organization date as an all-day event. */
export function orgDateEvent(date: MyOrgDateDay, webOrigin: string): FeedEvent {
  const forWhom = date.seatName ? `For the ${date.seatName} seat.` : 'For everyone.';
  return {
    uid: `org-date-${date.id}-${date.on.slice(0, 4)}@robis`,
    when: { day: date.on },
    title: date.name,
    description: `${forWhom} In ${date.workspaceName}, on Robis.`,
    url: webOrigin ? `${webOrigin}/workspaces/${date.workspaceId}/seats/dates` : null,
    canceled: false,
    updatedAt: date.updatedAt,
  };
}
