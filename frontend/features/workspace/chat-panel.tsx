'use client';

import type { Avatar as AvatarRef, Role } from '@robis/shared';
import { can } from '@robis/shared';
import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useRef } from 'react';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { ApiError, type Member } from '../../lib/api.ts';
import { channelHref } from '../../lib/links.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useOverlay } from '../../lib/use-overlay.ts';
import { useSwipeAway } from '../../lib/use-swipe-away.ts';
import { isMarkAllReadKey, isNextUnreadKey } from '../../lib/workspace-keys.ts';
import { nextWaitingRoom, roomsWaiting } from '../chat/chat-place.ts';
import { ChatView } from '../chat/chat-view.tsx';
import { PinnedList } from '../chat/message-pins.tsx';
import { MuteRoom } from '../chat/mute-room.tsx';
import { PeopleStack } from '../chat/people-stack.tsx';
import { RoomInsights } from '../chat/room-insights.tsx';
import { RoomPicker } from '../chat/room-picker.tsx';
import type { ChannelSummary } from '../chat/types.ts';
import { useCreateChannel } from '../chat/use-chat.ts';
import { useMarkAllRead, useMutedRooms, useMuteRoom, useUnread } from '../chat/use-reads.ts';
import { StoriesStrip } from '../stories/stories-strip.tsx';
import type { ChatDraft } from './chat-controls.tsx';
import { CHAT_MIN_WIDTH, CHAT_STEP, isChatShortcut, type useChatPanel } from './use-chat-panel.ts';

type Panel = ReturnType<typeof useChatPanel>;

/** The top bar's way back in, once the chat is shut. */
const chatToggle = () => document.querySelector<HTMLElement>('[data-chat-toggle]');

/** Shut the chat and leave focus on the way back, not lost at the top of the page. */
function closeChat(panel: Panel) {
  panel.setOpen(false);
  requestAnimationFrame(() => chatToggle()?.focus());
}

/** Ctrl `: open with the cursor in the message box, or close through `shut`. */
function useChatShortcut(panel: Panel, body: RefObject<HTMLDivElement | null>, shut: () => void) {
  const latest = useRef({ panel, shut });
  latest.current = { panel, shut };
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (!isChatShortcut(event) || event.defaultPrevented) return;
      event.preventDefault();
      if (latest.current.panel.open) return latest.current.shut();
      latest.current.panel.setOpen(true);
      requestAnimationFrame(() => body.current?.querySelector('textarea')?.focus());
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [body]);
}

/** The left edge, dragged or moved with the arrow, Home and End keys, sets the width. */
function ResizeEdge({ panel }: { panel: Panel }) {
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const right = handle.parentElement?.getBoundingClientRect().right ?? window.innerWidth;
    const move = (moved: globalThis.PointerEvent) => panel.setWidth(right - moved.clientX);
    // Ended however it ends: let go, interrupted, or capture lost.
    const ends = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;
    const up = () => {
      handle.removeEventListener('pointermove', move);
      for (const end of ends) handle.removeEventListener(end, up);
    };
    handle.addEventListener('pointermove', move);
    for (const end of ends) handle.addEventListener(end, up);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const to: Record<string, number> = {
      ArrowLeft: panel.width + CHAT_STEP,
      ArrowRight: panel.width - CHAT_STEP,
      Home: CHAT_MIN_WIDTH,
      End: panel.maxWidth,
    };
    const next = to[event.key];
    if (next === undefined) return;
    event.preventDefault();
    panel.setWidth(next);
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a draggable splitter has no element of its own
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Chat width"
      aria-valuenow={panel.width}
      aria-valuemin={CHAT_MIN_WIDTH}
      aria-valuemax={panel.maxWidth}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none outline-none transition-colors hover:bg-accent/20 focus-visible:bg-accent/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
    />
  );
}

/**
 * Alt-Shift-Down, while the chat is open, as Slack has it: on to the next
 * room with messages waiting, even from the message box.
 */
function useNextRoomKey(
  open: boolean,
  rooms: readonly ChannelSummary[],
  unread: ReadonlyMap<string, number>,
  openId: string | null,
  onSelect: (id: string) => void,
) {
  const latest = useRef({ rooms, unread, openId, onSelect });
  latest.current = { rooms, unread, openId, onSelect };
  useEffect(() => {
    if (!open) return;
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
  }, [open]);
}

/**
 * Shift-Escape, while the chat is open, as Slack has it: every other room
 * with messages waiting marked read at once (the open one reads itself).
 * Heard before anything else, so Escape's own uses (closing the chat over
 * the page) are not set off by it.
 */
function useMarkAllReadKey(
  open: boolean,
  rooms: readonly ChannelSummary[],
  unread: ReadonlyMap<string, number>,
  openId: string | null,
  markAll: (channelIds: string[]) => void,
) {
  const latest = useRef({ rooms, unread, openId, markAll });
  latest.current = { rooms, unread, openId, markAll };
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!isMarkAllReadKey(event)) return;
      event.preventDefault();
      const now = latest.current;
      const waiting = roomsWaiting(now.rooms, now.unread, now.openId);
      if (waiting.length > 0) now.markAll(waiting);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
}

/**
 * Chat, on the right: the open room (chosen at its top, the one place
 * rooms are listed), the people in the workspace, and the conversation.
 * Beside the board on a wide screen, over it on a narrow one, where it
 * slides back out to its edge as it closes and a finger can swipe it
 * there. Ctrl ` opens and closes it from anywhere.
 */
export function ChatPanel({
  workspaceId,
  panel,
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
}: {
  workspaceId: string;
  panel: Panel;
  rooms: ChannelSummary[];
  channel: ChannelSummary | null;
  onSelect: (id: string) => void;
  role: Role;
  currentUserId: string | null;
  avatars: ReadonlyMap<string, AvatarRef>;
  members: Member[];
  onlineIds: Set<string>;
  draft: ChatDraft | null;
  onDraftUsed: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const aside = useRef<HTMLElement>(null);
  const createRoom = useCreateChannel(workspaceId);
  const unread = useUnread(workspaceId);
  const muted = useMutedRooms(workspaceId);
  const muteRoom = useMuteRoom(workspaceId);
  const overlaid = panel.open && panel.overlay;
  const slideOut = useLeaving(aside, () => closeChat(panel), overlaid ? 'chat' : null);
  // Over the page it slides away; beside the board it simply goes.
  const shut = overlaid ? slideOut : () => closeChat(panel);
  useSwipeAway(aside, shut, overlaid ? 'chat' : null);
  useChatShortcut(panel, body, shut);
  const openId = channel?.id ?? null;
  useNextRoomKey(panel.open, rooms, unread, openId, onSelect);
  const markAllRead = useMarkAllRead(workspaceId);
  useMarkAllReadKey(panel.open, rooms, unread, openId, (ids) => markAllRead.mutate(ids));
  useOverlay({
    active: overlaid,
    onClose: shut,
    panel: aside,
    returnFocus: chatToggle,
  });

  // Until the saved state is read, a wide screen keeps the panel's room, so
  // the board does not jump sideways when it arrives.
  if (!panel.ready) {
    return (
      <div
        aria-hidden="true"
        style={{ width: panel.width }}
        className="hidden shrink-0 border-l border-line bg-raised lg:block"
      />
    );
  }
  if (!panel.open) return null;

  const content = (
    <aside
      ref={aside}
      aria-label="Chat"
      {...(panel.overlay ? { role: 'dialog', 'aria-modal': true } : {})}
      style={panel.overlay ? undefined : { width: panel.width }}
      className={`flex shrink-0 flex-col border-l border-line bg-raised ${
        panel.overlay
          ? 'sheet-panel fixed inset-y-0 right-0 z-30 w-full max-w-md overscroll-contain pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl shadow-black/30'
          : 'relative'
      }`}
    >
      {panel.overlay ? null : <ResizeEdge panel={panel} />}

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
        <button
          type="button"
          onClick={shut}
          title="Hide chat (Ctrl `)"
          className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {/* Named by hidden text, with the shortcut shown but not read (C9). */}
          <span className="sr-only">Hide chat</span>
          <span aria-hidden="true" className="hidden xl:inline-flex">
            <Kbd>Ctrl</Kbd>
            <Kbd>`</Kbd>
          </span>
          <span aria-hidden="true" className="px-0.5 text-sm leading-none">
            ×
          </span>
        </button>
      </header>

      <StoriesStrip members={members} />

      <RoomTopic topic={channel?.topic} loading={rooms.length === 0} />

      <div ref={body} className="flex min-h-0 flex-1">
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
    </aside>
  );

  if (!panel.overlay) return content;
  return (
    <>
      <button
        type="button"
        aria-label="Close chat"
        onClick={shut}
        className="sheet-backdrop fixed inset-0 z-20 bg-black/40"
        tabIndex={-1}
      />
      {content}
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
