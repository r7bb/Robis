'use client';

import { useRouter } from 'next/navigation';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { useHoldMenu } from './use-hold-menu.tsx';

/**
 * The phone's Feed and Inbox tabs, held: the places that sit beside each
 * in the menu, a hold and a tap away instead of a trip through the
 * drawer. The Feed leads to the team's other places to talk and look;
 * the Inbox to what is coming up and what has happened.
 */

const FEED_PLACES: readonly (readonly [string, MessageKey])[] = [
  ['spaces', 'nav.spaces'],
  ['people', 'nav.people'],
  ['saved', 'nav.saved'],
];

const INBOX_PLACES: readonly (readonly [string, MessageKey])[] = [
  ['meetings/calendar', 'nav.calendar'],
  ['plan', 'nav.plan'],
  ['meetings', 'nav.meetings'],
  ['insights/activity', 'nav.activity'],
];

function usePlacesHold(
  workspaceId: string,
  places: readonly (readonly [string, MessageKey])[],
  label: MessageKey,
) {
  const router = useRouter();
  const { t } = useT();
  const actions = places.map(([path, name]) => ({
    label: t(name),
    run: () => router.push(`/workspaces/${workspaceId}/${path}`),
  }));
  return useHoldMenu(actions, t(label));
}

export const useFeedHold = (workspaceId: string) =>
  usePlacesHold(workspaceId, FEED_PLACES, 'hold.feed');

export const useInboxHold = (workspaceId: string) =>
  usePlacesHold(workspaceId, INBOX_PLACES, 'hold.inbox');
