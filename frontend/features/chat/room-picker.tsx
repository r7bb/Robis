'use client';

import { UNREAD_SHOWN_MAX } from '@robis/shared';
import { CHANNEL_NAME_MAX_LENGTH } from '@robis/shared/limits';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { InlineError } from '../../components/ui/primitives.tsx';
import { chatDraftBox } from '../../lib/kept-draft.ts';
import { useKeptDraftBoxes } from '../../lib/use-kept-draft.ts';
import { roomsWaiting } from './chat-place.ts';
import { type RoomActs, roomChoices } from './room-choices.ts';
import type { ChannelSummary } from './types.ts';

/**
 * The one place rooms are chosen and made: the open room's name at the top
 * of the chat, which opens a short list of the others and a field for a
 * new one. Escape or a click elsewhere closes it, and focus goes back to
 * the name.
 */
export function RoomPicker({
  rooms,
  unread = NONE_WAITING,
  muted = NONE_MUTED,
  active,
  onSelect,
  canCreate,
  creating,
  createError,
  onCreate,
  onMarkAllRead,
  onMute,
  linkOf,
}: {
  rooms: ChannelSummary[];
  /** Messages waiting in each room, by id. */
  unread?: ReadonlyMap<string, number>;
  /** Rooms you muted: marked, and never counted as waiting. */
  muted?: ReadonlySet<string>;
  active: ChannelSummary | null;
  onSelect: (id: string) => void;
  canCreate: boolean;
  creating: boolean;
  createError: string | null;
  /** Resolves once made; a refusal keeps the list open with its reason. */
  onCreate: (name: string) => Promise<unknown>;
  /** Mark every other room with messages waiting as read. */
  onMarkAllRead?: (channelIds: string[]) => void;
  /** Mute or unmute a room, from its menu. */
  onMute?: (channelId: string, mute: boolean) => void;
  /** A room's own address, for Copy link in its menu. */
  linkOf?: (channelId: string) => string;
}) {
  const [open, setOpen] = useState(false);
  /** A room's menu, open at a point. */
  const [menu, setMenu] = useState<{ at: MenuPoint; id: string } | null>(null);
  const [name, setName] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const waiting = (room: ChannelSummary) =>
    room.id === active?.id ? 0 : (unread.get(room.id) ?? 0);
  // Waiting in another room: shown on the name, so it is seen with the list closed.
  const elsewhere = rooms.reduce((sum, room) => sum + waiting(room), 0);
  const menuFor = rooms.find((room) => room.id === menu?.id);
  const menuRoom = menuFor
    ? roomMenu(menuFor, {
        waiting: waiting(menuFor),
        muted: muted.has(menuFor.id),
        here: menuFor.id === active?.id,
        open: () => {
          onSelect(menuFor.id);
          setOpen(false);
        },
        onMarkAllRead,
        onMute,
        linkOf,
      })
    : null;
  // Rooms with a message started and not sent, said beside their names.
  const drafts = useKeptDraftBoxes(rooms.map((room) => chatDraftBox(room.id)));

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    }
    // Caught on the way down, so a panel this sits in does not close too.
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      // A room's menu open over the list lets go of itself first.
      if ((event.target as Element | null)?.closest?.('[role="menu"]')) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    try {
      await onCreate(trimmed);
      setName('');
      close();
    } catch {
      // The reason shows below the field; the list stays open to fix it.
    }
  }

  return (
    <div ref={box} className="relative min-w-[5.5rem] max-w-[60%] shrink">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Room: ${active?.name ?? 'none'}. Change room${elsewhere > 0 ? `, ${elsewhere} unread in others` : ''}`}
        onClick={() => setOpen((was) => !was)}
        className="flex w-full min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-md px-1.5 py-1 text-sm font-semibold text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span aria-hidden="true" className="shrink-0 text-faint">
          #
        </span>
        <span className="truncate">{active?.name ?? 'No room'}</span>
        <span aria-hidden="true" className="shrink-0 text-xs text-faint">
          ▾
        </span>
        {elsewhere > 0 ? (
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-soft" />
        ) : null}
      </button>

      {open && (
        <div
          id={listId}
          className="absolute left-0 top-full z-20 mt-1 w-72 rounded-lg border border-line bg-raised p-1.5 shadow-lg shadow-black/20"
        >
          {elsewhere > 0 && onMarkAllRead ? (
            <div className="flex justify-end px-1 pb-1">
              <button
                type="button"
                onClick={() => onMarkAllRead(roomsWaiting(rooms, unread, active?.id ?? null))}
                className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                Mark all read
              </button>
            </div>
          ) : null}
          <ul className="max-h-64 space-y-px overflow-y-auto overscroll-contain">
            {rooms.map((room) => (
              <li key={room.id}>
                <RoomRow
                  room={room}
                  here={room.id === active?.id}
                  drafted={room.id !== active?.id && drafts.has(chatDraftBox(room.id))}
                  muted={muted.has(room.id)}
                  waiting={waiting(room)}
                  onPick={() => {
                    onSelect(room.id);
                    close();
                  }}
                  onMenu={(at) => setMenu({ at, id: room.id })}
                />
              </li>
            ))}
          </ul>
          {rooms.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-faint">No rooms yet.</p>
          ) : null}

          {canCreate ? (
            <form onSubmit={submit} className="mt-1.5 border-t border-line pt-1.5">
              <label className="sr-only" htmlFor={`${listId}-new`}>
                New room name
              </label>
              <input
                id={`${listId}-new`}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={CHANNEL_NAME_MAX_LENGTH}
                name="room"
                autoComplete="off"
                placeholder="New room, then Enter…"
                className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
              />
            </form>
          ) : null}
          <div aria-live="polite">
            {createError ? <InlineError>{createError}</InlineError> : null}
          </div>
          <ActionMenu
            at={menu?.at ?? null}
            actions={menuRoom ? roomChoices(menuRoom.state, menuRoom.acts) : []}
            label="Room actions"
            onClose={() => setMenu(null)}
          />
        </div>
      )}
    </div>
  );
}

/** One room in the list: its name and topic, and whether a draft, a mute or messages wait there. */
function RoomRow({
  room,
  here,
  drafted,
  muted,
  waiting,
  onPick,
  onMenu,
}: {
  room: ChannelSummary;
  here: boolean;
  drafted: boolean;
  muted: boolean;
  waiting: number;
  onPick: () => void;
  /** Its menu, on a right click or Shift-F10. */
  onMenu: (at: MenuPoint) => void;
}) {
  return (
    <button
      type="button"
      aria-current={here ? 'true' : undefined}
      onClick={onPick}
      onContextMenu={(event) => {
        if (event.shiftKey) return;
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        onMenu({ x: box.left + 12, y: box.bottom });
      }}
      className={`flex w-full items-baseline gap-1 rounded-md px-2 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
        here ? 'bg-accent/15 text-content' : 'text-muted hover:bg-surface hover:text-content'
      }`}
    >
      <span aria-hidden="true" className="text-faint">
        #
      </span>
      <span className="max-w-[70%] shrink-0 truncate">{room.name}</span>
      {room.topic ? (
        <span className="ml-auto min-w-0 truncate pl-3 text-xs text-faint">{room.topic}</span>
      ) : null}
      {drafted ? <span className="ml-1 shrink-0 text-[10px] text-accent-soft">Draft</span> : null}
      {muted ? <span className="ml-1 shrink-0 text-[10px] text-faint">Muted</span> : null}
      <UnreadCount count={waiting} />
    </button>
  );
}

/** A room's state and what its menu can do, from what the picker was given. */
function roomMenu(
  room: ChannelSummary,
  given: {
    waiting: number;
    muted: boolean;
    here: boolean;
    open: () => void;
    onMarkAllRead: ((channelIds: string[]) => void) | undefined;
    onMute: ((channelId: string, mute: boolean) => void) | undefined;
    linkOf: ((channelId: string) => string) | undefined;
  },
): { state: { waiting: number; muted: boolean; here: boolean }; acts: RoomActs } {
  const { onMarkAllRead, onMute, linkOf } = given;
  return {
    state: { waiting: given.waiting, muted: given.muted, here: given.here },
    acts: {
      open: given.open,
      markRead: onMarkAllRead ? () => onMarkAllRead([room.id]) : null,
      mute: onMute ? (on) => onMute(room.id, on) : null,
      copyLink:
        linkOf && typeof navigator !== 'undefined' && navigator.clipboard
          ? () =>
              navigator.clipboard.writeText(new URL(linkOf(room.id), window.location.origin).href)
          : null,
    },
  };
}

const NONE_WAITING: ReadonlyMap<string, number> = new Map();
const NONE_MUTED: ReadonlySet<string> = new Set();

/** A room's waiting messages, "99+" past the most counted. */
function UnreadCount({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-auto shrink-0 self-center rounded-full bg-accent px-1.5 text-[10px] font-semibold leading-4 text-accent-contrast">
      {count >= UNREAD_SHOWN_MAX ? `${UNREAD_SHOWN_MAX}+` : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}
