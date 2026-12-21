'use client';

import { can } from '@robis/shared';
import { type ReactNode, type Ref, useEffect, useRef } from 'react';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { ApiError } from '../../lib/api.ts';
import { channelHref } from '../../lib/links.ts';
import { isMarkAllReadKey, isNextUnreadKey } from '../../lib/workspace-keys.ts';
import { nextWaitingRoom, roomsWaiting } from '../chat/chat-place.ts';
import { ChatView } from '../chat/chat-view.tsx';
import { PinnedList } from '../chat/message-pins.tsx';
import { MuteRoom } from '../chat/mute-room.tsx';
import { PeopleStack } from '../chat/people-stack.tsx';
import { RoomBar } from '../chat/room-bar.tsx';
import { RoomInsights } from '../chat/room-insights.tsx';
import { RoomPicker } from '../chat/room-picker.tsx';
import type { ChannelSummary } from '../chat/types.ts';
import { useCreateChannel } from '../chat/use-chat.ts';
import { useMarkAllRead, useMutedRooms, useMuteRoom, useUnread } from '../chat/use-reads.ts';
import { StoriesStrip } from '../stories/stories-strip.tsx';
import type { FrameChat } from './frame-chat.tsx';

/**
 * Alt-Shift-Down, while the chat is on show, as Slack has it: on to the next
 * room with messages waiting, even from the message box.
 */
function useNextRoomKey(
  active: boolean,
  rooms: readonly ChannelSummary[],
  unread: ReadonlyMap<string, number>,
  openId: string | null,
  onSelect: (id: string) => void,
) {
  const latest = useRef({ rooms, unread, openId, onSelect });
  latest.current = { rooms, unread, openId, onSelect };
  useEffect(() => {
    if (!active) return;
    // The page's own key event, not React's: this listens on the window.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!isNextUnreadKey(event)) return;
      const now = latest.current;
      const next = nextWaitingRoom(now.rooms, now.unread, now.openId);
      if (!next) return;
      event.preventDefault();
      now.onSelect(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}

/**
 * Shift-Escape, while the chat is on show, as Slack has it: every other room
 * with messages waiting marked read at once (the open one reads itself).
 * Heard before anything else, so Escape's own uses (closing the chat over
 * the page) are not set off by it.
 */
function useMarkAllReadKey(
  active: boolean,
  rooms: readonly ChannelSummary[],
  unread: ReadonlyMap<string, number>,
  openId: string | null,
  markAll: (channelIds: string[]) => void,
) {
  const latest = useRef({ rooms, unread, openId, markAll });
  latest.current = { rooms, unread, openId, markAll };
  useEffect(() => {
    if (!active) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!isMarkAllReadKey(event)) return;
      event.preventDefault();
      const now = latest.current;
      const waiting = roomsWaiting(now.rooms, now.unread, now.openId);
      if (waiting.length > 0) now.markAll(waiting);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
}

/**
 * The chat itself, wherever it is shown: the open room (chosen at its top,
 * the one place rooms are listed) with its pins, mute and insights, the
 * people in the workspace, the stories, and the conversation. The panel
 * beside the board and the Chat screen on a phone both draw this; what is
 * around it (a close button, a resize edge) is theirs.
 */
export function ChatBody({
  workspaceId,
  rooms,
  channel,
  onSelect,
  role,
  currentUserId,
  avatars,
  members,
  onlineIds,
  draft,
  onDraftUsed,
  keysActive,
  headerEnd = null,
  messagesRef,
}: FrameChat & {
  /** Whether the room keys (Alt-Shift-Down, Shift-Escape) are heard. */
  keysActive: boolean;
  /** Placed at the end of the header, as the panel's close button. */
  headerEnd?: ReactNode;
  /** The box holding the conversation, so the message box can be focused. */
  messagesRef?: Ref<HTMLDivElement>;
}) {
  const createRoom = useCreateChannel(workspaceId);
  const unread = useUnread(workspaceId);
  const muted = useMutedRooms(workspaceId);
  const muteRoom = useMuteRoom(workspaceId);
  const markAllRead = useMarkAllRead(workspaceId);
  const openId = channel?.id ?? null;
  useNextRoomKey(keysActive, rooms, unread, openId, onSelect);
  useMarkAllReadKey(keysActive, rooms, unread, openId, (ids) => markAllRead.mutate(ids));

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-2">
        <RoomPicker
          rooms={rooms}
          unread={unread}
          muted={muted}
          active={channel}
          onSelect={onSelect}
          canCreate={can(role, 'channel:create')}
          creating={createRoom.isPending}
          createError={createRoom.error instanceof ApiError ? createRoom.error.message : null}
          onCreate={async (name) => {
            const made = await createRoom.mutateAsync(name);
            onSelect(made.channel.id);
          }}
          onMarkAllRead={(ids) => markAllRead.mutate(ids)}
          onMute={(channelId, mute) => muteRoom.mutate({ channelId, mute })}
          linkOf={(channelId) => channelHref(workspaceId, channelId)}
        />
        <OverflowBar label="room actions">
          <MuteRoom workspaceId={workspaceId} channelId={openId} />
          <PinnedList workspaceId={workspaceId} channelId={openId} />
          <RoomInsights workspaceId={workspaceId} channelId={openId} />
        </OverflowBar>
        <PeopleStack workspaceId={workspaceId} members={members} onlineIds={onlineIds} />
        {headerEnd}
      </header>

      <RoomBar rooms={rooms} unread={unread} muted={muted} openId={openId} onSelect={onSelect} />

      <StoriesStrip members={members} />

      <RoomTopic topic={channel?.topic} loading={rooms.length === 0} />

      <div ref={messagesRef} className="flex min-h-0 flex-1">
        <ChatView
          workspaceId={workspaceId}
          channel={channel}
          role={role}
          currentUserId={currentUserId}
          avatars={avatars}
          showHeader={false}
          draft={draft}
          onDraftUsed={onDraftUsed}
        />
      </div>
    </>
  );
}

/**
 * The open room's topic, under the stories. While the rooms load (every
 * workspace has #general) its room is kept, so the chat below does not jump.
 */
function RoomTopic({ topic, loading }: { topic: string | null | undefined; loading: boolean }) {
  if (topic) {
    return <p className="truncate border-b border-line px-4 py-1.5 text-xs text-faint">{topic}</p>;
  }
  if (loading) return <p aria-hidden="true" className="h-[29px] shrink-0 border-b border-line" />;
  return null;
}
