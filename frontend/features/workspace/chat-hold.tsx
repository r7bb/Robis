'use client';

import { useRouter } from 'next/navigation';
import { tabHref } from '../../lib/app-tabs.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { CHANNEL_PARAM } from '../../lib/links.ts';
import { roomsToSwitch } from '../../lib/room-switch.ts';
import { useUnread } from '../chat/use-reads.ts';
import { useFrameChat } from './frame-chat.tsx';
import { useHoldMenu } from './use-hold-menu.tsx';

/**
 * The phone's Chat tab, held: a menu of the rooms above it, those with
 * messages waiting first, so going to the room that needs you is a hold
 * and a tap. The tab itself still opens the room you were last in.
 */
export function useChatHold(workspaceId: string) {
  const { t } = useT();
  const router = useRouter();
  const chat = useFrameChat();
  const unread = useUnread(workspaceId);

  const actions = roomsToSwitch(chat?.rooms ?? [], unread, chat?.channel?.id ?? null).map(
    (room) => ({
      label: room.label,
      group: room.group,
      pressed: room.current,
      // Through the address, as a room link is: the frame opens it on the Chat screen.
      run: () =>
        router.push(
          `${tabHref('chat', workspaceId)}?${CHANNEL_PARAM}=${encodeURIComponent(room.id)}`,
        ),
    }),
  );
  return useHoldMenu(actions, t('hold.room'));
}
