'use client';

import {
  CalendarBlankIcon,
  ChatCircleDotsIcon,
  ChatsCircleIcon,
  type Icon,
  NewspaperIcon,
  SquaresFourIcon,
  UsersThreeIcon,
  VideoCameraIcon,
} from '@phosphor-icons/react';
import type { Role } from '@robis/shared';
import { usePathname } from 'next/navigation';
import { chatWaiting } from '../../lib/app-tabs.ts';
import { isMoreAt, MORE_LINK, mainLinkAt, mainLinksFor } from '../../lib/sidebar-nav.ts';
import { useFeedNews } from '../../lib/use-feed-news.ts';
import { useUnread } from '../chat/use-reads.ts';
import { waitingCount } from '../direct/direct-model.ts';
import { useConversations } from '../direct/use-direct.ts';
import { RailLink } from './rail-link.tsx';
import { useSidebarAllowed } from './use-sidebar-allowed.ts';

/** Each main page's mark; Feed and Chat as the phone's tabs draw them. */
const MARKS: Readonly<Record<string, Icon>> = {
  feed: NewspaperIcon,
  chat: ChatsCircleIcon,
  direct: ChatCircleDotsIcon,
  'meetings/calendar': CalendarBlankIcon,
  meetings: VideoCameraIcon,
  spaces: UsersThreeIcon,
};

/** What waits on each main page, from reads the frame already keeps: none where nothing does. */
function useWaiting(workspaceId: string, directOn: boolean): Readonly<Record<string, number>> {
  const rooms = useUnread(workspaceId);
  const conversations = useConversations(workspaceId, directOn);
  return {
    chat: chatWaiting(rooms),
    direct: directOn ? waitingCount(conversations.data?.conversations ?? []) : 0,
  };
}

/**
 * The top of the rail: the pages people open every day (Feed, Chat,
 * Direct messages where they are on, Calendar, Meetings and Spaces), each
 * with its mark, never folded and with no heading, so nobody has to open
 * anything to find them. What waits shows beside them: messages as a
 * count, new posts as a dot.
 */
export function SidebarMain({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const allowed = useSidebarAllowed(workspaceId, role);
  const waiting = useWaiting(workspaceId, allowed.direct);
  const feedNews = useFeedNews(workspaceId);
  const at = mainLinkAt(usePathname(), workspaceId);
  return (
    <ul className="space-y-px">
      {mainLinksFor(allowed).map((link) => (
        <RailLink
          key={link.path}
          workspaceId={workspaceId}
          link={link}
          mark={MARKS[link.path] ?? SquaresFourIcon}
          here={link.path === at}
          waiting={waiting[link.path] ?? 0}
          news={link.path === 'feed' && feedNews}
        />
      ))}
    </ul>
  );
}

/**
 * The rail's last row: More, the page that lists everything else (Plan
 * and Know). Marked while you are there or on any page it lists, so the
 * rail always says where you are.
 */
export function SidebarMore({ workspaceId }: { workspaceId: string }) {
  const here = isMoreAt(usePathname(), workspaceId);
  return (
    <ul>
      <RailLink workspaceId={workspaceId} link={MORE_LINK} mark={SquaresFourIcon} here={here} />
    </ul>
  );
}
