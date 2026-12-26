import type { PresenceUser, ServerEvent } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The signed-in home's plain logic, kept apart from React so it can be
 * tested on its own (`tests/home.test.ts`).
 */

/** One line of the live feed. */
export type FeedItem = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  /** What happened, worded when shown so it follows the chosen language. */
  kind: ServerEvent['type'];
  actorName: string | null;
  href: string;
  /** When it arrived, as epoch milliseconds. */
  at: number;
};

/** What each kind of event says, after the actor's name. */
const VERBS: Partial<Record<ServerEvent['type'], MessageKey>> = {
  'issue.created': 'live.issue.created',
  'issue.updated': 'live.issue.updated',
  'issue.deleted': 'live.issue.deleted',
  'comment.created': 'live.comment.created',
  'project.created': 'live.project.created',
  'project.deleted': 'live.project.deleted',
  'document.created': 'live.document.created',
  'member.changed': 'live.member.changed',
  'meeting.changed': 'live.meeting.changed',
};

/**
 * The feed line for an event, or null for one the home does not show:
 * messages (a channel can be private, and the overview leaves them out for
 * the same reason) and changes too small to be news, like attachments.
 */
export function describeEvent(
  event: ServerEvent | Pick<ServerEvent, 'type'>,
  actorName: string | null,
  locale: Locale = 'en',
): string | null {
  const verb = VERBS[event.type];
  if (!verb) return null;
  return `${actorName ?? translate(locale, 'live.teammate')} ${translate(locale, verb)}`;
}

/** A feed line's words, in the chosen language. */
export function feedLineText(item: FeedItem, locale: Locale = 'en'): string {
  return describeEvent({ type: item.kind }, item.actorName, locale) ?? '';
}

let sequence = 0;

/** A feed line for an event, linked to where it happened. */
export function feedItemFrom(
  event: ServerEvent,
  context: { actorName: string | null; workspaceName: string; at: number },
): FeedItem | null {
  if (!VERBS[event.type]) return null;
  const issueId = 'issueId' in event ? event.issueId : null;
  return {
    id: `${context.at}-${++sequence}`,
    workspaceId: event.workspaceId,
    workspaceName: context.workspaceName,
    kind: event.type,
    actorName: context.actorName,
    href: issueId
      ? `/workspaces/${event.workspaceId}/issues/${issueId}`
      : `/workspaces/${event.workspaceId}`,
    at: context.at,
  };
}

/**
 * Everyone else connected right now, once each, across every workspace's
 * presence list. Presence comes from live sockets only, so nobody is shown
 * as here after they have gone.
 */
export function othersHere(
  myId: string,
  lists: readonly (readonly PresenceUser[])[],
): PresenceUser[] {
  const byId = new Map<string, PresenceUser>();
  for (const list of lists) {
    for (const user of list) {
      if (user.userId !== myId && !byId.has(user.userId)) byId.set(user.userId, user);
    }
  }
  return [...byId.values()];
}

/** Morning until noon, afternoon until six, evening otherwise. */
export function greetingFor(hour: number, locale: Locale = 'en'): string {
  if (hour >= 5 && hour < 12) return translate(locale, 'home.morning');
  if (hour >= 12 && hour < 18) return translate(locale, 'home.afternoon');
  return translate(locale, 'home.evening');
}

/** The latest live event, for the hero: `seq` goes up by one each time. */
export type SparkSignal = { workspaceId: string; actorId: string; seq: number };
