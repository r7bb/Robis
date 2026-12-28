'use client';

import { can } from '@robis/shared';
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { channelHref } from '../../lib/links.ts';
import { usePinnedRooms } from '../../lib/pinned-rooms.ts';
import { useWide } from '../../lib/use-wide.ts';
import { isMarkAllReadKey, isNextUnreadKey, roomStepOf } from '../../lib/workspace-keys.ts';
import { nextWaitingRoom, roomsWaiting } from '../chat/chat-place.ts';
import { ChatView } from '../chat/chat-view.tsx';
import { PinnedList } from '../chat/message-pins.tsx';
import { MuteRoom } from '../chat/mute-room.tsx';
import { PeopleStack } from '../chat/people-stack.tsx';
import { RoomInsights } from '../chat/room-insights.tsx';
import { RoomRail } from '../chat/room-rail.tsx';
import { roomTabs, stepRoom, tabOrder } from '../chat/room-tabs.ts';
import { RoomTabs } from '../chat/room-tabs.tsx';
import type { ChannelSummary } from '../chat/types.ts';
import { useCreateChannel } from '../chat/use-chat.ts';
import { useMarkAllRead, useMutedRooms, useMuteRoom, useUnread } from '../chat/use-reads.ts';
import { HuddleButton } from '../huddles/huddle-bar.tsx';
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

/** Whether a key pressed here belongs to a field with words in it, which moves its caret with it. */
function inFieldWithWords(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return target.value.length > 0;
  }
  return target instanceof HTMLElement && target.isContentEditable && target.textContent !== '';
}

/** How long the tabs keep their order after the last Alt-Up or Alt-Down, so a room just read does not jump. */
const STEP_HOLD_MS = 1500;

/**
 * Alt-Up and Alt-Down, while the chat is on show, as Slack has it: the room
 * before or after the open one, along the tabs as they are shown. While
 * stepping, the order is held (a room opened is read and would otherwise
 * drop back among the quiet ones, so the next step would skip a room), and
 * let go a moment after the last step. In a box with words in it the keys
 * are left to it, as Option-Up and Option-Down move its caret on a Mac.
 * Gives the held order, for the tabs to show.
 */
function useRoomStepKey(
  active: boolean,
  order: readonly string[],
  openId: string | null,
  onSelect: (id: string) => void,
): readonly string[] | null {
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const latest = useRef({ order, held, openId, onSelect });
  latest.current = { order, held, openId, onSelect };
  useEffect(() => {
    if (!active) return;
    let letGo: ReturnType<typeof setTimeout> | undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const by = roomStepOf(event);
      if (by === null || inFieldWithWords(event.target)) return;
      const now = latest.current;
      const along = now.held ?? now.order;
      const to = stepRoom(along, now.openId, by);
      if (!to) return;
      event.preventDefault();
      setHeld(along);
      clearTimeout(letGo);
      letGo = setTimeout(() => setHeld(null), STEP_HOLD_MS);
      now.onSelect(to);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(letGo);
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);
  return held;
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
 * The chat itself, wherever it is shown: the rooms as tabs along its top
 * (the one place rooms are named), the open room's pins, mute and insights, the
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
  rail = false,
}: FrameChat & {
  /** Whether the room keys (Alt-Shift-Down, Shift-Escape) are heard. */
  keysActive: boolean;
  /** Placed at the end of the header, as the panel's close button. */
  headerEnd?: ReactNode;
  /** The box holding the conversation, so the message box can be focused. */
  messagesRef?: Ref<HTMLDivElement>;
  /**
   * On a wide screen, every room listed down the left and the open one
   * named over the conversation, in place of the tabs (the Chat page).
   */
  rail?: boolean;
}) {
  const { t } = useT();
  const createRoom = useCreateChannel(workspaceId);
  const unread = useUnread(workspaceId);
  const muted = useMutedRooms(workspaceId);
  const muteRoom = useMuteRoom(workspaceId);
  const markAllRead = useMarkAllRead(workspaceId);
  const openId = channel?.id ?? null;
  const { pinned } = usePinnedRooms(workspaceId);
  const order = tabOrder(roomTabs(rooms, unread, muted, openId, pinned), pinned).map(
    (tab) => tab.id,
  );
  useNextRoomKey(keysActive, rooms, unread, openId, onSelect);
  const heldByKeys = useRoomStepKey(keysActive, order, openId, onSelect);
  useMarkAllReadKey(keysActive, rooms, unread, openId, (ids) => markAllRead.mutate(ids));

  const canCreate = can(role, 'channel:create');
  const createError = createRoom.error instanceof ApiError ? createRoom.error.message : null;
  const onCreate = async (name: string) => {
    const made = await createRoom.mutateAsync(name);
    onSelect(made.channel.id);
  };
  const onMarkRead = (ids: string[]) => markAllRead.mutate(ids);
  const onMute = (channelId: string, mute: boolean) => muteRoom.mutate({ channelId, mute });
  const linkOf = (channelId: string) => channelHref(workspaceId, channelId);
  const roomActions = (
    <OverflowBar label={t('chat.roomActionsBar')} moreLabel={t('chat.moreRoomActions')}>
      <HuddleButton
        place={openId ? { kind: 'room', id: openId } : null}
        label={channel ? `#${channel.name}` : ''}
      />
      <MuteRoom workspaceId={workspaceId} channelId={openId} />
      <PinnedList workspaceId={workspaceId} channelId={openId} />
      <RoomInsights workspaceId={workspaceId} channelId={openId} />
    </OverflowBar>
  );
  const people = <PeopleStack workspaceId={workspaceId} members={members} onlineIds={onlineIds} />;
  // With the list of rooms beside it, the tabs and the topic line give way on a wide screen.
  // CSS shows the right pair at first; once the width is known, the other pair is left out.
  const tabsGiveWay = rail ? 'lg:hidden' : '';
  const wide = useWide();
  const showRail = rail && wide !== false;
  const showTabs = !rail || wide !== true;

  return (
    <div className="flex min-h-0 flex-1">
      {showRail ? (
        <RoomRail
          workspaceId={workspaceId}
          rooms={rooms}
          unread={unread}
          muted={muted}
          openId={openId}
          onSelect={onSelect}
          canCreate={canCreate}
          creating={createRoom.isPending}
          createError={createError}
          onCreate={onCreate}
          onMarkRead={onMarkRead}
          onMute={onMute}
          linkOf={linkOf}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-line">
          {showRail ? (
            <RoomTitle
              name={channel?.name ?? null}
              topic={channel?.topic}
              end={
                <>
                  {roomActions}
                  {people}
                </>
              }
            />
          ) : null}
          {showTabs ? (
            <TabsRows
              tabsGiveWay={tabsGiveWay}
              topic={channel?.topic}
              actions={roomActions}
              end={
                <>
                  {people}
                  {headerEnd}
                </>
              }
            >
              <RoomTabs
                workspaceId={workspaceId}
                rooms={rooms}
                unread={unread}
                muted={muted}
                openId={openId}
                onSelect={onSelect}
                canCreate={canCreate}
                creating={createRoom.isPending}
                createError={createError}
                onCreate={onCreate}
                onMarkRead={onMarkRead}
                onMute={onMute}
                linkOf={linkOf}
                heldByKeys={heldByKeys}
              />
            </TabsRows>
          ) : null}
        </header>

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
  );
}

/**
 * The open room named over the conversation, its topic under it and its
 * actions and people on the right, as a chat app's room header: on a wide
 * screen beside the list of rooms, where the tabs are not.
 */
function RoomTitle({
  name,
  topic,
  end,
}: {
  name: string | null;
  topic: string | null | undefined;
  end: ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="hidden h-14 items-center gap-3 border-b border-line pl-5 pr-3 lg:flex">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-content/[0.06] text-base font-semibold text-faint"
      >
        #
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[0.9375rem] font-semibold text-content">
          {name ? `#${name}` : t('nav.chat')}
        </h1>
        {topic ? <p className="truncate text-xs text-faint">{topic}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">{end}</div>
    </div>
  );
}

/** The tabs with the people and what ends the header, and under them the topic and the room's actions. */
function TabsRows({
  tabsGiveWay,
  topic,
  actions,
  end,
  children,
}: {
  tabsGiveWay: string;
  topic: string | null | undefined;
  actions: ReactNode;
  end: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div
        className={`flex h-11 items-stretch gap-1 border-b border-line pl-1.5 pr-2 ${tabsGiveWay}`}
      >
        {children}
        <div className="flex shrink-0 items-center gap-1">{end}</div>
      </div>
      <div className={`flex h-9 items-center gap-3 pl-4 pr-2 ${tabsGiveWay}`}>
        <RoomTopic topic={topic} />
        {actions}
      </div>
    </>
  );
}

/**
 * The open room's topic, on the line under the tabs beside the room's
 * actions; the actions fold into More before the topic is cut short.
 */
function RoomTopic({ topic }: { topic: string | null | undefined }) {
  return <p className="min-w-0 max-w-[65%] truncate text-xs text-faint">{topic ?? ''}</p>;
}
