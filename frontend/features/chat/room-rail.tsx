'use client';

import { PlusIcon, PushPinSimpleIcon } from '@phosphor-icons/react';
import { CHANNEL_NAME_MAX_LENGTH } from '@robis/shared/limits';
import {
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { InlineError } from '../../components/ui/primitives.tsx';
import { chatDraftBox } from '../../lib/kept-draft.ts';
import { usePinnedRooms } from '../../lib/pinned-rooms.ts';
import { useBumpOnRise } from '../../lib/use-bump-on-rise.ts';
import { useKeptDraftBoxes } from '../../lib/use-kept-draft.ts';
import { roomChoices } from './room-choices.ts';
import {
  HOME_ROOM,
  heldOrder,
  type RailMode,
  type RoomTile,
  railOrder,
  roomTiles,
} from './room-rail.ts';
import type { ChannelSummary } from './types.ts';

type Tip = { label: string; top: number; left: number };

/**
 * Every room once, down the side of the chat, as Discord lists channels:
 * the room's letters on a narrow panel, its name on a wide one. A pill on
 * the left marks a room with news, a badge counts it, and the open room is
 * lit. Up and Down move along it; a right click or Shift-F10 opens a
 * room's menu (open, mark read, mute, pin, copy link); + makes a room.
 */
export function RoomRail({
  workspaceId,
  mode,
  rooms,
  unread,
  muted,
  openId,
  onSelect,
  canCreate,
  creating,
  createError,
  onCreate,
  onMarkRead,
  onMute,
  linkOf,
}: {
  workspaceId: string;
  mode: RailMode;
  rooms: readonly ChannelSummary[];
  unread: ReadonlyMap<string, number>;
  muted: ReadonlySet<string>;
  openId: string | null;
  onSelect: (id: string) => void;
  canCreate: boolean;
  creating: boolean;
  createError: string | null;
  onCreate: (name: string) => Promise<unknown>;
  onMarkRead: (channelIds: string[]) => void;
  onMute: (channelId: string, mute: boolean) => void;
  linkOf: (channelId: string) => string;
}) {
  const { pinned, toggle } = usePinnedRooms(workspaceId);
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const [menu, setMenu] = useState<{ at: MenuPoint; id: string } | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [making, setMaking] = useState(false);
  const drafts = useKeptDraftBoxes(rooms.map((room) => chatDraftBox(room.id)));

  const ordered = railOrder(roomTiles(rooms, unread, muted, openId, pinned), pinned);
  const tiles = heldOrder(ordered, held);
  const hold = () => setHeld((was) => was ?? ordered.map((tile) => tile.id));
  const letGo = (event: { currentTarget: HTMLElement; relatedTarget: EventTarget | null }) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    if (event.currentTarget.matches(':hover')) return;
    setHeld(null);
  };

  // The open room kept in view, scrolling the rail alone.
  useEffect(() => {
    const box = list.current;
    if (!box || !openId) return;
    const here = box.querySelector<HTMLElement>('[aria-current="true"]');
    if (!here) return;
    if (here.offsetTop < box.scrollTop) box.scrollTop = here.offsetTop;
    else if (here.offsetTop + here.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = here.offsetTop + here.offsetHeight - box.clientHeight;
    }
  }, [openId]);

  const menuTile = tiles.find((tile) => tile.id === menu?.id);
  const choices = menuTile
    ? roomChoices(menuTile, {
        open: () => onSelect(menuTile.id),
        markRead: () => onMarkRead([menuTile.id]),
        mute: (on) => onMute(menuTile.id, on),
        pin: menuTile.name === HOME_ROOM ? null : () => toggle(menuTile.id),
        copyLink:
          typeof navigator !== 'undefined' && navigator.clipboard
            ? () =>
                navigator.clipboard.writeText(
                  new URL(linkOf(menuTile.id), window.location.origin).href,
                )
            : null,
      })
    : [];

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, tile: RoomTile) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      setMenu({ at: { x: box.right, y: box.top }, id: tile.id });
      return;
    }
    const buttons = [...(list.current?.querySelectorAll<HTMLElement>('[data-room-tile]') ?? [])];
    const at = buttons.indexOf(event.currentTarget);
    const to = stepTo(event.key, at, buttons.length);
    if (to === null) return;
    event.preventDefault();
    buttons[to]?.focus();
  };

  const showTip = (event: { currentTarget: HTMLElement }, label: string) => {
    if (mode !== 'letters') return;
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ label, top: box.top + box.height / 2, left: box.right + 12 });
  };

  return (
    <nav
      aria-label="Rooms"
      onPointerEnter={hold}
      onPointerLeave={letGo}
      onFocus={hold}
      onBlur={letGo}
      className={`relative flex shrink-0 flex-col border-r border-line bg-surface/40 ${
        mode === 'letters' ? 'w-[3.75rem]' : 'w-44'
      }`}
    >
      <ul
        ref={list}
        onScroll={() => setTip(null)}
        className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${
          mode === 'letters'
            ? 'room-rail flex flex-col items-center gap-2 py-2'
            : 'space-y-px p-1.5'
        }`}
      >
        {tiles.map((tile) => {
          const drafted = !tile.here && drafts.has(chatDraftBox(tile.id));
          const label = drafted ? `${tile.label}, draft` : tile.label;
          const shared = {
            tile,
            label,
            drafted,
            onPick: () => onSelect(tile.id),
            onMenu: (event: MouseEvent<HTMLButtonElement>) => {
              if (event.shiftKey) return;
              event.preventDefault();
              setMenu({ at: { x: event.clientX, y: event.clientY }, id: tile.id });
            },
            onKey: (event: KeyboardEvent<HTMLButtonElement>) => onKey(event, tile),
            onTip: (event: { currentTarget: HTMLElement }) => showTip(event, label),
            onTipOff: () => setTip(null),
          };
          return (
            <li key={tile.id} className={mode === 'letters' ? 'relative w-full' : undefined}>
              {mode === 'letters' ? <LetterTile {...shared} /> : <NameRow {...shared} />}
            </li>
          );
        })}
      </ul>
      {canCreate ? (
        <NewRoom
          mode={mode}
          open={making}
          onOpen={setMaking}
          creating={creating}
          createError={createError}
          onCreate={onCreate}
        />
      ) : null}
      {tip ? (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md border border-line bg-raised px-2 py-1 text-xs font-medium text-content shadow-pop"
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.label.split(', ')[0]}
        </span>
      ) : null}
      <ActionMenu
        at={menu?.at ?? null}
        actions={choices}
        label="Room actions"
        onClose={() => setMenu(null)}
      />
    </nav>
  );
}

/** Where Up, Down, Home and End move the focus along the rail; null for other keys. */
function stepTo(key: string, at: number, count: number): number | null {
  if (count === 0 || at < 0) return null;
  if (key === 'ArrowDown') return Math.min(at + 1, count - 1);
  if (key === 'ArrowUp') return Math.max(at - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

type TileProps = {
  tile: RoomTile;
  label: string;
  drafted: boolean;
  onPick: () => void;
  onMenu: (event: MouseEvent<HTMLButtonElement>) => void;
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onTip: (event: { currentTarget: HTMLElement }) => void;
  onTipOff: () => void;
};

/** The pill on the rail's left edge: tall for the open room, a dot for news. */
function NewsPill({ tile }: { tile: RoomTile }) {
  const height = tile.here ? 'h-8' : tile.waiting > 0 ? 'h-2' : 'h-0 group-hover:h-4';
  return (
    <span
      aria-hidden="true"
      className={`absolute left-0 top-1/2 w-1 -translate-y-1/2 rounded-r-full bg-content transition-[height] ${height}`}
    />
  );
}

function Badge({ tile, className }: { tile: RoomTile; className: string }) {
  const bump = useBumpOnRise(tile.waiting);
  if (!tile.badge) return null;
  return (
    <span
      aria-hidden="true"
      data-bump={bump.on ? 'true' : undefined}
      onAnimationEnd={bump.done}
      className={`count-bump rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-accent-contrast ${className}`}
    >
      {tile.badge}
    </span>
  );
}

function LetterTile({ tile, label, drafted, onPick, onMenu, onKey, onTip, onTipOff }: TileProps) {
  const lit = tile.here
    ? 'rounded-xl bg-accent text-accent-contrast'
    : tile.waiting > 0
      ? 'rounded-2xl bg-content/10 text-content hover:rounded-xl'
      : 'rounded-2xl bg-content/[0.06] text-muted hover:rounded-xl hover:bg-content/10 hover:text-content';
  return (
    <div className="group relative flex justify-center">
      <NewsPill tile={tile} />
      <button
        type="button"
        data-room-tile
        aria-label={label}
        aria-current={tile.here ? 'true' : undefined}
        onClick={onPick}
        onContextMenu={onMenu}
        onKeyDown={onKey}
        onPointerEnter={onTip}
        onPointerLeave={onTipOff}
        onFocus={onTip}
        onBlur={onTipOff}
        className={`relative grid h-10 w-10 place-items-center text-[13px] font-semibold transition-[border-radius,background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${lit} ${tile.muted ? 'opacity-50' : ''}`}
      >
        {tile.letters}
        {drafted ? (
          <span
            aria-hidden="true"
            className="absolute -left-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent-soft ring-2 ring-surface"
          />
        ) : null}
        <Badge
          tile={tile}
          className="absolute -bottom-1 -right-1.5 min-w-[1.125rem] ring-2 ring-surface"
        />
      </button>
    </div>
  );
}

function NameRow({ tile, label, drafted, onPick, onMenu, onKey }: TileProps) {
  const ink = tile.here
    ? 'bg-content/10 text-content'
    : tile.muted
      ? 'text-faint hover:bg-content/5'
      : tile.waiting > 0
        ? 'font-semibold text-content hover:bg-content/5'
        : 'text-muted hover:bg-content/5 hover:text-content';
  return (
    <div className="group relative">
      <NewsPill tile={tile} />
      <button
        type="button"
        data-room-tile
        aria-label={label}
        aria-current={tile.here ? 'true' : undefined}
        onClick={onPick}
        onContextMenu={onMenu}
        onKeyDown={onKey}
        className={`ml-1.5 flex w-[calc(100%-0.375rem)] items-center gap-1 rounded-md px-2 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${ink}`}
      >
        <span aria-hidden="true" className="text-faint">
          #
        </span>
        <span className="min-w-0 flex-1 truncate">{tile.name}</span>
        {drafted ? <span className="shrink-0 text-[10px] text-accent-soft">Draft</span> : null}
        {tile.pinned ? (
          <PushPinSimpleIcon aria-hidden="true" size={12} className="shrink-0 text-faint" />
        ) : null}
        <Badge tile={tile} className="min-w-[1.125rem] shrink-0" />
      </button>
    </div>
  );
}

/** + at the foot of the rail: a name, then Enter, makes the room and opens it. */
function NewRoom({
  mode,
  open,
  onOpen,
  creating,
  createError,
  onCreate,
}: {
  mode: RailMode;
  open: boolean;
  onOpen: (open: boolean) => void;
  creating: boolean;
  createError: string | null;
  onCreate: (name: string) => Promise<unknown>;
}) {
  const [name, setName] = useState('');
  const fieldId = useId();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open, onOpen]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    try {
      await onCreate(trimmed);
      setName('');
      onOpen(false);
    } catch {
      // The reason shows below the field; it stays open to fix it.
    }
  }

  return (
    <div ref={box} className={mode === 'letters' ? 'flex justify-center pb-2 pt-1' : 'p-1.5 pt-0'}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label="New room"
        title="New room"
        onClick={() => onOpen(!open)}
        className={
          mode === 'letters'
            ? 'grid h-10 w-10 place-items-center rounded-2xl border border-dashed border-line text-muted transition-[border-radius,color] hover:rounded-xl hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft'
            : 'flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft'
        }
      >
        <PlusIcon aria-hidden="true" size={16} weight="bold" />
        {mode === 'names' ? 'New room' : null}
      </button>
      {open ? (
        <form
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            onOpen(false);
            trigger.current?.focus();
          }}
          className="pop-in absolute bottom-2 left-full z-30 ml-2 w-60 rounded-lg border border-line bg-raised p-2 shadow-pop"
        >
          <label htmlFor={fieldId} className="mb-1 block text-xs font-medium text-muted">
            New room
          </label>
          <input
            id={fieldId}
            // biome-ignore lint/a11y/noAutofocus: opened by asking for it, so the name is typed at once
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={CHANNEL_NAME_MAX_LENGTH}
            name="room"
            autoComplete="off"
            placeholder="A name, then Enter…"
            className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
          />
          <div aria-live="polite">
            {createError ? <InlineError>{createError}</InlineError> : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
