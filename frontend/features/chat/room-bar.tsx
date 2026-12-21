'use client';

import { type KeyboardEvent, useEffect, useRef } from 'react';
import { useBumpOnRise } from '../../lib/use-bump-on-rise.ts';
import { ROOM_BAR_FROM, type RoomPill, roomPills, roomsWithNews } from './room-bar.ts';
import type { ChannelSummary } from './types.ts';

/**
 * Every room in a row under the chat's header, one tap from the next, each
 * with what is waiting in it. A badge bumps when a message lands in a room
 * you are not in. Left and Right move along the row, as in a tab strip.
 */
export function RoomBar({
  rooms,
  unread,
  muted,
  openId,
  onSelect,
}: {
  rooms: readonly ChannelSummary[];
  unread: ReadonlyMap<string, number>;
  muted: ReadonlySet<string>;
  openId: string | null;
  onSelect: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const pills = roomPills(rooms, unread, muted, openId);
  const news = roomsWithNews(pills);

  // The open room is kept in view when it changes, however long the row.
  useEffect(() => {
    if (!openId) return;
    const here = strip.current?.querySelector<HTMLElement>(`[data-room-pill="${openId}"]`);
    here?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openId]);

  if (rooms.length < ROOM_BAR_FROM) return null;

  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const buttons = [...(strip.current?.querySelectorAll<HTMLElement>('[data-room-pill]') ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
  }

  return (
    <nav
      aria-label={news > 0 ? `Rooms, ${news} with new messages` : 'Rooms'}
      className="shrink-0 border-b border-line"
    >
      <div
        ref={strip}
        className="room-bar flex gap-1 overflow-x-auto overscroll-x-contain px-2 py-1.5"
      >
        {pills.map((pill) => (
          <RoomPillButton key={pill.id} pill={pill} onSelect={onSelect} onKey={onKey} />
        ))}
      </div>
    </nav>
  );
}

function RoomPillButton({
  pill,
  onSelect,
  onKey,
}: {
  pill: RoomPill;
  onSelect: (id: string) => void;
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const bump = useBumpOnRise(pill.waiting);
  const tone = pill.here
    ? 'bg-accent/15 text-content'
    : pill.waiting > 0
      ? 'text-content hover:bg-raised'
      : 'text-muted hover:bg-raised hover:text-content';
  return (
    <button
      type="button"
      data-room-pill={pill.id}
      aria-current={pill.here ? 'true' : undefined}
      aria-label={pill.label}
      onClick={() => onSelect(pill.id)}
      onKeyDown={onKey}
      className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.98] ${tone} ${
        pill.muted ? 'opacity-60' : ''
      } ${pill.waiting > 0 ? 'font-semibold' : ''}`}
    >
      <span aria-hidden="true" className="text-faint">
        #
      </span>
      <span className="max-w-[9rem] truncate">{pill.name}</span>
      {pill.badge ? (
        <span
          aria-hidden="true"
          data-bump={bump.on || undefined}
          onAnimationEnd={bump.done}
          className="rounded-full bg-accent px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-accent-contrast"
        >
          {pill.badge}
        </span>
      ) : null}
    </button>
  );
}
