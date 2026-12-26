import { can, type contracts, type ResponseOf, type Role } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/** Direct messages as the API's contracts describe them (`shared/contracts/src/http/direct.ts`). */

export type Conversation = ResponseOf<(typeof contracts)['direct.list']>['conversations'][number];
export type DirectPage = ResponseOf<(typeof contracts)['direct.messages']>;
export type DirectMessage = DirectPage['messages'][number];

/** The query keys, in one place: `lib/realtime-events.ts` names them from far away. */
export const directKeys = {
  list: (workspaceId: string) => ['direct', workspaceId] as const,
  conversation: (workspaceId: string, id: string) => ['direct', workspaceId, id] as const,
  messages: (workspaceId: string, id: string) => ['direct-messages', workspaceId, id] as const,
};

/** What a conversation is called: its people, by first name past two, or who it was with. */
export function conversationName(
  conversation: Pick<Conversation, 'people'>,
  locale: Locale = 'en',
): string {
  const names = conversation.people.map((person) => person.name);
  if (names.length === 0) return translate(locale, 'directSafety.deletedAccount');
  if (names.length === 1) return names[0]!;
  if (names.length === 2) {
    return translate(locale, 'direct.nameTwo', { first: names[0]!, second: names[1]! });
  }
  const first = names.map((name) => name.split(/\s+/)[0] ?? name);
  return translate(locale, 'direct.nameMore', {
    names: first.slice(0, 2).join(', '),
    count: first.length - 2,
  });
}

/** Why a conversation takes no more words, said plainly; null while it does. */
export function closedBecause(
  conversation: Pick<Conversation, 'readOnly' | 'people'> & { isGroup?: boolean },
  locale: Locale = 'en',
): string | null {
  if (!conversation.readOnly) return null;
  if (conversation.isGroup) return translate(locale, 'direct.closedGroup');
  const gone = conversation.people.filter((person) => person.left);
  if (conversation.people.length === 0 || gone.length > 0) {
    return translate(locale, 'direct.closedGone');
  }
  return translate(locale, 'direct.closed');
}

/** Unread across conversations that are not muted, for the sidebar's count. */
export function waitingCount(conversations: readonly Pick<Conversation, 'unread' | 'muted'>[]) {
  return conversations.reduce((sum, item) => sum + (item.muted ? 0 : item.unread), 0);
}

/**
 * At most this many marked read by one Mark all read: well inside the
 * server's 120 read marks a minute, and more than anyone keeps open.
 */
export const MARK_ALL_MAX = 50;

/** What Mark all read marks: every conversation with something unread, muted ones too. */
export function unreadIds(conversations: readonly Pick<Conversation, 'id' | 'unread'>[]) {
  return conversations
    .filter((item) => item.unread > 0)
    .slice(0, MARK_ALL_MAX)
    .map((item) => item.id);
}

/** Oldest first, which is the order they are read in. */
export function flattenDirect(pages: readonly DirectPage[] | undefined): DirectMessage[] {
  if (!pages) return [];
  return pages.flatMap((page) => page.messages).reverse();
}

/** A retention period in days, as an owner reads it: whole years as years. */
export function periodLabel(days: number, locale: Locale = 'en'): string {
  if (days % 365 === 0) return translatePlural(locale, 'policy.years', days / 365);
  return translatePlural(locale, 'policy.days', days);
}

/**
 * Whether a profile offers Message: direct messages on in the workspace,
 * someone else's profile, a person rather than an agent, and a role that may
 * start one (a guest answers but does not start).
 */
export function mayMessage(about: {
  enabled: boolean;
  role: Role | undefined;
  mine: boolean;
  kind: 'human' | 'agent';
}): boolean {
  if (!about.enabled || about.mine || about.kind !== 'human') return false;
  return about.role !== undefined && can(about.role, 'direct:create');
}

/**
 * Who a Message link picks on New message: the person it names, only when
 * they are someone else here and a person, so a stale or edited link picks
 * nobody rather than sending an id the server would refuse.
 */
export function pickedFromLink(
  userId: string | null,
  people: readonly { userId: string; kind: 'human' | 'agent' }[],
  me: string | null,
): string[] {
  if (!userId || userId === me) return [];
  return people.some((person) => person.userId === userId && person.kind === 'human')
    ? [userId]
    : [];
}
