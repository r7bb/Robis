'use client';

import { can } from '@robis/shared';
import { type ReactNode, type Ref, useEffect, useRef } from 'react';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { ApiError } from '../../lib/api.ts';
import { channelHref } from '../../lib/links.ts';
import { useBoxSize } from '../../lib/use-box-size.ts';
import { isMarkAllReadKey, isNextUnreadKey } from '../../lib/workspace-keys.ts';
import { nextWaitingRoom, roomsWaiting } from '../chat/chat-place.ts';
import { ChatView } from '../chat/chat-view.tsx';
import { PinnedList } from '../chat/message-pins.tsx';
import { MuteRoom } from '../chat/mute-room.tsx';
import { PeopleStack } from '../chat/people-stack.tsx';
import { RoomInsights } from '../chat/room-insights.tsx';
import { type RailMode, railMode } from '../chat/room-rail.ts';
import { RoomRail } from '../chat/room-rail.tsx';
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
 * The chat itself, wherever it is shown: the rail of rooms down its side
 * (the one place rooms are listed), the open room with its pins, mute and insights, the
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

  const [body, size] = useBoxSize<HTMLDivElement>();
  const mode = railMode(size?.width ?? null);

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <RoomHeading mode={mode} channel={channel} loading={rooms.length === 0} />
        <OverflowBar label="room actions">
          <MuteRoom workspaceId={workspaceId} channelId={openId} />
          <PinnedList workspaceId={workspaceId} channelId={openId} />
          <RoomInsights workspaceId={workspaceId} channelId={openId} />
        </OverflowBar>
        <PeopleStack workspaceId={workspaceId} members={members} onlineIds={onlineIds} />
        {headerEnd}
      </header>

      <div ref={body} className="flex min-h-0 flex-1">
        <RoomRail
          workspaceId={workspaceId}
          mode={mode}
          rooms={rooms}
          unread={unread}
          muted={muted}
          openId={openId}
          onSelect={onSelect}
          canCreate={can(role, 'channel:create')}
          creating={createRoom.isPending}
          createError={createRoom.error instanceof ApiError ? createRoom.error.message : null}
          onCreate={async (name) => {
            const made = await createRoom.mutateAsync(name);
            onSelect(made.channel.id);
          }}
          onMarkRead={(ids) => markAllRead.mutate(ids)}
          onMute={(channelId, mute) => muteRoom.mutate({ channelId, mute })}
          linkOf={(channelId) => channelHref(workspaceId, channelId)}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <StoriesStrip members={members} />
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
        </div>
      </div>
    </>
  );
}

/**
 * The header's left: on a narrow panel, where the rail shows only letters,
 * the open room's name and topic; on a wide one, whose rail names every
 * room, the topic alone, so no name is said twice.
 */
function RoomHeading({
  mode,
  channel,
  loading,
}: {
  mode: RailMode;
  channel: ChannelSummary | null;
  loading: boolean;
}) {
  if (loading || !channel) return <span className="min-w-0 flex-1" />;
  return (
    <h2 className="flex min-w-0 flex-1 items-baseline gap-2">
      {mode === 'letters' ? (
        <span className="shrink-0 text-sm font-semibold text-content">
          <span aria-hidden="true" className="mr-0.5 text-faint">
            #
          </span>
          {channel.name}
        </span>
      ) : (
        <span className="sr-only">#{channel.name}</span>
      )}
      {channel.topic ? (
        <span className="min-w-0 truncate text-xs text-faint">{channel.topic}</span>
      ) : null}
    </h2>
  );
}
