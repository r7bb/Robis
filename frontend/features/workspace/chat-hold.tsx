'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { tabHref } from '../../lib/app-tabs.ts';
import { CHANNEL_PARAM } from '../../lib/links.ts';
import { roomsToSwitch } from '../../lib/room-switch.ts';
import { useUnread } from '../chat/use-reads.ts';
import { useFrameChat } from './frame-chat.tsx';
import { useTabHold } from './use-tab-hold.ts';

/**
 * The phone's Chat tab, held: a menu of the rooms above it, those with
 * messages waiting first, so going to the room that needs you is a hold
 * and a tap. The tab itself still opens the room you were last in.
 */
export function useChatHold(workspaceId: string) {
  const router = useRouter();
  const chat = useFrameChat();
  const unread = useUnread(workspaceId);
  const opener = useRef<HTMLAnchorElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const { handlers, swallowed } = useTabHold((point) => setAt(point));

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

  const menu = (
    <ActionMenu
      at={at && actions.length > 0 ? at : null}
      actions={actions}
      label="Go to a room"
      opener={opener}
      onClose={() => setAt(null)}
    />
  );
  return { opener, handlers, swallowed, menu };
}
